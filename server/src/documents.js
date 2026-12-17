import { extraValues } from '../../shared/resume.js';
import {
  templates,
  extract,
  readOwned,
  renderPdf,
  fromProfile,
  imageBytes,
  exportDocument,
} from './resume.js';
import { randomUUID, createHash } from 'node:crypto';
import { fileTypeFromBuffer } from 'file-type';
import { z } from 'zod';
import multer from 'multer';
import { transaction } from './db.js';
import { limiter, verified, demo } from './identity.js';
import { fail, parse, validId, cvObject } from './domain.js';
import { openCase } from './governance.js';
import { spawn } from 'node:child_process';
export async function scan(req, res, next) {
  if (!req.file) fail(422, 'FILE_REQUIRED', 'Choose a file');
  if (!process.env.CLAMSCAN && demo) return next();
  if (!process.env.CLAMSCAN) fail(503, 'SCAN_UNAVAILABLE', 'Scanner unavailable');
  const result = await new Promise((resolve) => {
    const proc = spawn(process.env.CLAMSCAN, ['--no-summary', '-'], {
      windowsHide: true,
      timeout: 15000,
      stdio: ['pipe', 'ignore', 'ignore'],
    });
    proc.once('error', () => resolve(2));
    proc.once('close', resolve);
    proc.stdin.on('error', () => {});
    proc.stdin.end(req.file.buffer);
  });
  if (result !== 0) fail(422, 'SCAN_FAILED', 'File rejected or scanner unavailable');
  next();
}
export function profileRevision(p, user) {
  return createHash('sha256')
    .update(
      JSON.stringify([
        user.name,
        user.email,
        p.phone,
        p.bio,
        p.education,
        p.experience,
        p.skills,
        p.history,
        extraValues(p),
        p.resume_template,
        p.portrait_version,
      ]),
    )
    .digest('hex');
}
export async function generate(db, user, template) {
  const p = (await db.query('SELECT * FROM candidate_profiles WHERE user_id=$1', [user.id]))
    .rows[0];
  if (!p?.phone.trim() || !p.skills.length)
    fail(422, 'PROFILE_INCOMPLETE', 'Add phone and skills first');
  const source = fromProfile(p, user, template ?? p.resume_template);
  const key = createHash('sha256').update(JSON.stringify(source)).digest('hex');
  const old = await db.query(
    'UPDATE cvs SET archived=false WHERE user_id=$1 AND fingerprint=$2 RETURNING *',
    [user.id, key],
  );
  if (old.rowCount) return old.rows[0];
  const bytes = await renderPdf(source);
  const quota = (
    await db.query('SELECT count(*) n,coalesce(sum(size),0) bytes FROM cvs WHERE user_id=$1', [
      user.id,
    ])
  ).rows[0];
  if (+quota.n >= 20 || +quota.bytes + bytes.length > 104857600)
    fail(409, 'CV_QUOTA_EXCEEDED', 'Quota exceeded');
  return (
    await db.query(
      'INSERT INTO cvs(user_id,original_name,stored_name,size,generated,content,fingerprint) VALUES($1,$2,$3,$4,true,$5,$6) RETURNING *',
      [
        user.id,
        'JobRadius-' + source.template + '.pdf',
        randomUUID() + '.pdf',
        bytes.length,
        bytes,
        key,
      ],
    )
  ).rows[0];
}
const upload = multer({
  limits: { fileSize: 5242880, files: 1, fields: 6, fieldSize: 1000 },
}).single('file');
export function documentRoutes(
  api,
  { pool, mustRole, uploadLimit, success, lockActor, cvDirectory },
) {
  const candidate = mustRole('candidate');
  const employer = mustRole('employer');
  function imageKind(req, res, next) {
    req.kind = parse(z.enum(['logo', 'cover', 'recruiter']), req.params.kind);
    next();
  }
  async function saveImage(req, res) {
    const content = req.file
      ? await imageBytes(req.file.buffer, req.kind === 'recruiter' ? 'portrait' : req.kind)
      : null;
    const version = content ? randomUUID() : null;
    await transaction(pool, async (db) => {
      await lockActor(db, req.user);
      const company = (
        await db.query('SELECT id FROM companies WHERE owner_id=$1 FOR UPDATE', [req.user.id])
      ).rows[0];
      if (!company) fail(404, 'NOT_FOUND', 'Create your company first');
      if (content)
        await db.query(
          `INSERT INTO company_images(company_id,kind,version,content) VALUES($1,$2,$3,$4)
        ON CONFLICT(company_id,kind) DO UPDATE SET version=excluded.version,content=excluded.content`,
          [company.id, req.kind, version, content],
        );
      else
        await db.query('DELETE FROM company_images WHERE company_id=$1 AND kind=$2', [
          company.id,
          req.kind,
        ]);
    });
    success(res, { version });
  }
  api.put(
    '/employer/company/images/:kind',
    employer,
    verified,
    imageKind,
    uploadLimit,
    upload,
    scan,
    saveImage,
  );
  api.delete('/employer/company/images/:kind', employer, verified, imageKind, saveImage);
  api.get('/company-images/:version', async (req, res) => {
    const image = (
      await pool.query(
        `SELECT i.content FROM company_images i
      JOIN companies c ON c.id=i.company_id JOIN users u ON u.id=c.owner_id
      WHERE i.version=$1 AND u.status='active'`,
        [validId(req.params.version)],
      )
    ).rows[0];
    if (!image) fail(404, 'NOT_FOUND', 'Image unavailable');
    res.set('Cache-Control', 'private, no-cache').type('image/jpeg').send(image.content);
  });
  api.post(
    '/me/profile/import',
    candidate,
    verified,
    uploadLimit,
    upload,
    scan,
    async (req, res) => {
      if ((await fileTypeFromBuffer(req.file.buffer))?.mime !== 'application/pdf')
        fail(422, 'INVALID_PDF', 'PDF required');
      const { fields, preview } = await extract(req.file.buffer);
      success(res, { fields, preview });
    },
  );
  const exportLimit = limiter(40, 15 * 60 * 1000);
  api.get('/me/cvs/:id/fields', candidate, verified, exportLimit, async (req, res) => {
    const result = await readOwned(pool, cvDirectory, req.user, validId(req.params.id));
    success(res, { cvId: req.params.id, ...result });
  });
  api.put('/me/profile/source', candidate, verified, async (req, res) => {
    const id = parse(z.uuid().nullable(), req.body?.cvId);
    await transaction(pool, async (db) => {
      await lockActor(db, req.user);
      if (
        id &&
        !(
          await db.query('SELECT id FROM cvs WHERE id=$1 AND user_id=$2 AND NOT archived', [
            id,
            req.user.id,
          ])
        ).rowCount
      )
        fail(404, 'NOT_FOUND', 'CV unavailable');
      await db.query(
        'INSERT INTO candidate_profiles(user_id,active_cv_id) VALUES($1,$2) ON CONFLICT(user_id) DO UPDATE SET active_cv_id=excluded.active_cv_id',
        [req.user.id, id],
      );
    });
    success(res, { activeCvId: id });
  });
  api.get('/me/profile/photo', candidate, async (req, res) => {
    const row = (
      await pool.query('SELECT portrait FROM candidate_profiles WHERE user_id=$1', [req.user.id])
    ).rows[0];
    if (!row?.portrait) fail(404, 'NOT_FOUND', 'No photo');
    res.type('image/jpeg').send(row.portrait);
  });
  async function photo(req, res) {
    const bytes = req.file ? await imageBytes(req.file.buffer, 'portrait') : null;
    const version = bytes ? randomUUID() : null;
    await transaction(pool, async (db) => {
      await lockActor(db, req.user);
      await db.query(
        'INSERT INTO candidate_profiles(user_id,portrait,portrait_version) VALUES($1,$2,$3) ON CONFLICT(user_id) DO UPDATE SET portrait=excluded.portrait,portrait_version=excluded.portrait_version',
        [req.user.id, bytes, version],
      );
    });
    success(res, { photoVersion: version });
  }
  api.put('/me/profile/photo', candidate, verified, uploadLimit, upload, scan, photo);
  api.delete('/me/profile/photo', candidate, verified, photo);
  api.get('/me/resume/download', candidate, verified, exportLimit, (req, res) =>
    exportDocument(req, res, pool, cvDirectory),
  );
  api.post('/me/profile/export', candidate, verified, uploadLimit, async (req, res) => {
    const template = parse(templates.optional(), req.body?.template);
    success(
      res,
      cvObject(
        await transaction(pool, async (db) =>
          generate(db, await lockActor(db, req.user), template),
        ),
      ),
    );
  });
  api.get('/me/certificates', candidate, async (req, res) =>
    success(
      res,
      (
        await pool.query(
          'SELECT id,name,issuer,issued,expires,serial,status FROM certificates WHERE user_id=$1 ORDER BY created_at DESC',
          [req.user.id],
        )
      ).rows,
    ),
  );
  api.post('/me/certificates', candidate, verified, uploadLimit, upload, scan, async (req, res) => {
    const b = parse(
      z.object({
        name: z.string().trim().min(2).max(160),
        issuer: z.string().max(160).optional(),
        cityId: z.uuid().optional(),
        serial: z.string().max(80).optional(),
        issued: z.iso.date().optional(),
        expires: z.iso.date().optional(),
      }),
      req.body,
    );
    const mime = (await fileTypeFromBuffer(req.file.buffer))?.mime;
    if (!['application/pdf', 'image/jpeg', 'image/png'].includes(mime))
      fail(422, 'INVALID_UPLOAD', 'PDF, JPEG or PNG required');
    success(
      res,
      await transaction(pool, async (db) => {
        await lockActor(db, req.user);
        if (
          (await db.query('SELECT id FROM certificates WHERE user_id=$1', [req.user.id]))
            .rowCount >= 20
        )
          fail(409, 'CV_QUOTA_EXCEEDED', 'Quota exceeded');
        const saved = (
          await db.query(
            'INSERT INTO certificates(user_id,name,issuer,issued,expires,serial,mime,content) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id,status',
            [req.user.id, b.name, b.issuer, b.issued, b.expires, b.serial, mime, req.file.buffer],
          )
        ).rows[0];
        if (b.cityId) {
          await openCase(
            db,
            req.user.id,
            'certificate',
            saved.id,
            b.cityId,
            'Verification requested',
          );
          await db.query("UPDATE certificates SET status='pending' WHERE id=$1", [saved.id]);
          saved.status = 'pending';
        }
        return saved;
      }),
      undefined,
      201,
    );
  });
  api.get(
    '/employer/applications/:id/certificates/:certificateId',
    mustRole('employer'),
    verified,
    async (req, res) => {
      const row = (
        await pool.query(
          `SELECT d.content,d.mime FROM applications a JOIN jobs j ON j.id=a.job_id JOIN companies c ON j.company_id=c.id JOIN certificates d ON d.user_id=a.candidate_id AND d.id=ANY(a.certificate_ids)
 WHERE c.owner_id=$1 AND c.verification='verified' AND a.id=$2 AND d.id=$3 AND a.status NOT IN ('withdrawn','rejected')`,
          [req.user.id, validId(req.params.id), validId(req.params.certificateId)],
        )
      ).rows[0];
      if (!row) fail(404, 'NOT_FOUND', 'Unavailable');
      res.set('Content-Disposition', 'attachment').type(row.mime).send(row.content);
    },
  );
}
