import express from 'express';
import session from 'express-session';
import pgSession from 'connect-pg-simple';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import argon2 from 'argon2';
import multer from 'multer';
import { fileTypeFromBuffer } from 'file-type';
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdir, writeFile, unlink, access } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { config } from './config.js';
import { pool as defaultPool, transaction } from './db.js';
import {
  ApiError,
  fail,
  schemas,
  parse,
  validate,
  validId,
  jobSchema,
  jobColumns,
  validateJob,
  companyComplete,
  publicUser,
  cvObject,
  companyObject,
  jobObject,
  applicationObject,
  jobSelect,
  jobJoin,
  pagination,
  pageMeta,
  checkTransition,
  isoDate,
} from './domain.js';
import { searchInput, buildSearch, escapeLike } from './search.js';

const hashOptions = { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 };
const token = () => randomBytes(32).toString('hex');
const regenerate = (req) =>
  new Promise((resolve, reject) => req.session.regenerate((e) => (e ? reject(e) : resolve())));
const destroy = (req) =>
  new Promise((resolve, reject) => req.session.destroy((e) => (e ? reject(e) : resolve())));
const save = (req) =>
  new Promise((resolve, reject) => req.session.save((e) => (e ? reject(e) : resolve())));
const success = (res, data, meta, status = 200) =>
  res.status(status).json(meta ? { data, meta } : { data });
const limitResponse = (req, res) =>
  res
    .status(429)
    .json({ error: { code: 'RATE_LIMITED', message: 'Too many requests; try again later' } });
const mustRole = (role) => (req, res, next) => {
  if (!req.user) return next(new ApiError(401, 'AUTH_REQUIRED', 'Please sign in'));
  if (req.user.role !== role)
    return next(new ApiError(403, 'FORBIDDEN', 'This action requires a different role'));
  next();
};
const mustAuth = (req, res, next) =>
  req.user ? next() : next(new ApiError(401, 'AUTH_REQUIRED', 'Please sign in'));
const jobBlank = {
  title: '',
  description: '',
  requirements: '',
  benefits: '',
  category_id: null,
  city_id: null,
  employment_type: null,
  work_mode: null,
  required_experience: 0,
  salary_min: null,
  salary_max: null,
  address: '',
  lat: null,
  lng: null,
  deadline: null,
  status: 'draft',
};
const applicationSelect = `a.*,j.title job_title,c.name company_name,to_jsonb(cv) cv,COALESCE((SELECT jsonb_agg(jsonb_build_object('id',e.id,'from_status',e.from_status,'to_status',e.to_status,'note',e.note,'created_at',e.created_at,'actor_role',actor.role) ORDER BY e.created_at,e.id) FROM application_events e JOIN users actor ON actor.id=e.actor_id WHERE e.application_id=a.id),'[]'::jsonb) events`;
const applicationJoin = `FROM applications a JOIN jobs j ON j.id=a.job_id JOIN companies c ON c.id=j.company_id JOIN cvs cv ON cv.id=a.cv_id`;

export function createApp({ pool = defaultPool, cvDirectory = config.cvDirectory } = {}) {
  async function lockActor(db, user) {
    const current = (await db.query('SELECT * FROM users WHERE id=$1 FOR UPDATE', [user.id]))
      .rows[0];
    if (!current || current.status !== 'active' || current.auth_version !== user.auth_version)
      fail(401, 'AUTH_REQUIRED', 'Your session expired; please sign in');
    return current;
  }
  const app = express();
  app.disable('x-powered-by');
  if (process.env.TRUST_PROXY === 'true') app.set('trust proxy', 1);
  app.use(
    helmet({
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: [
            "'self'",
            'data:',
            'blob:',
            'https://tile.openstreetmap.org',
            'https://*.tile.openstreetmap.org',
          ],
          connectSrc: [
            "'self'",
            'https://tile.openstreetmap.org',
            'https://*.tile.openstreetmap.org',
          ],
          fontSrc: ["'self'", 'data:'],
          objectSrc: ["'none'"],
          workerSrc: ["'self'"],
          frameAncestors: ["'none'"],
          upgradeInsecureRequests: config.secureCookie ? [] : null,
        },
      },
    }),
  );
  app.use(express.json({ limit: '128kb' }));
  const Store = pgSession(session);
  app.use(
    session({
      name: 'vieclam.sid',
      secret: config.sessionSecret,
      resave: false,
      saveUninitialized: false,
      rolling: false,
      store: new Store({
        pool,
        tableName: 'sessions',
        createTableIfMissing: false,
        pruneSessionInterval: 900,
      }),
      cookie: {
        httpOnly: true,
        sameSite: 'lax',
        secure: config.secureCookie,
        maxAge: 8 * 60 * 60 * 1000,
      },
    }),
  );
  const api = express.Router();
  app.use('/api/v1', api);
  api.use(async (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (req.session.userId) {
      const { rows } = await pool.query(
        'SELECT id,name,email,role,status,auth_version FROM users WHERE id=$1',
        [req.session.userId],
      );
      const user = rows[0];
      if (
        !user ||
        user.status !== 'active' ||
        user.auth_version !== req.session.authVersion ||
        !req.session.authenticatedAt ||
        Date.now() - req.session.authenticatedAt >= 8 * 60 * 60 * 1000
      ) {
        // regenerate destroys the old store entry and creates an anonymous session.
        await regenerate(req);
        req.user = null;
        req.authenticationInvalid = true;
      } else req.user = user;
    }
    next();
  });
  api.use((req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    if (req.authenticationInvalid)
      return next(new ApiError(401, 'AUTH_REQUIRED', 'Your session expired; please sign in'));
    const origin = req.get('origin');
    const expected = `${req.protocol}://${req.get('host')}`;
    if (
      req.get('sec-fetch-site') === 'cross-site' ||
      (origin && origin !== expected && origin !== config.origin)
    )
      return next(new ApiError(403, 'CSRF_INVALID', 'Request origin is not allowed'));
    const supplied = req.get('x-csrf-token') || '';
    const stored = req.session?.csrf || '';
    if (
      !stored ||
      !/^[a-f0-9]{64}$/.test(supplied) ||
      supplied.length !== stored.length ||
      !timingSafeEqual(Buffer.from(supplied), Buffer.from(stored))
    )
      return next(
        new ApiError(403, 'CSRF_INVALID', 'Request verification failed; refresh and try again'),
      );
    next();
  });
  const loginIp = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 40,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: limitResponse,
  });
  const loginAccount = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    keyGenerator: (req) => req.input.email,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: limitResponse,
  });
  const registrationLimit = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 20,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: limitResponse,
  });
  const uploadLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    keyGenerator: (req) => req.user.id,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: limitResponse,
  });
  const authenticate = async (req, user) => {
    await regenerate(req);
    req.session.userId = user.id;
    req.session.authVersion = user.auth_version;
    req.session.authenticatedAt = Date.now();
    req.session.csrf = token();
    await save(req);
  };
  api.get('/auth/csrf', async (req, res) => {
    if (!req.session.csrf) req.session.csrf = token();
    await save(req);
    success(res, { token: req.session.csrf });
  });
  api.get('/auth/me', (req, res) => success(res, req.user ? publicUser(req.user) : null));
  api.post('/auth/register', registrationLimit, validate(schemas.register), async (req, res) => {
    const { name, email, password, role } = req.input;
    const hash = await argon2.hash(password, hashOptions);
    const user = await transaction(pool, async (db) => {
      const { rows } = await db.query(
        'INSERT INTO users(name,email,password_hash,role) VALUES($1,$2,$3,$4) RETURNING *',
        [name, email, hash, role],
      );
      if (role === 'candidate')
        await db.query('INSERT INTO candidate_profiles(user_id) VALUES($1)', [rows[0].id]);
      return rows[0];
    });
    await authenticate(req, user);
    success(res, publicUser(user), undefined, 201);
  });
  api.post('/auth/login', loginIp, validate(schemas.login), loginAccount, async (req, res) => {
    const { rows } = await pool.query('SELECT * FROM users WHERE email=$1', [req.input.email]);
    const user = rows[0];
    // Do equivalent work for an unknown account without exposing account existence.
    const valid = user
      ? await argon2.verify(user.password_hash, req.input.password)
      : await argon2.hash(req.input.password, hashOptions).then(() => false);
    if (!valid || user.status !== 'active')
      fail(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect');
    await authenticate(req, user);
    success(res, publicUser(user));
  });
  api.post('/auth/logout', async (req, res) => {
    await destroy(req);
    res.clearCookie('vieclam.sid', {
      httpOnly: true,
      sameSite: 'lax',
      secure: config.secureCookie,
    });
    success(res, null);
  });
  api.patch('/me/password', mustAuth, validate(schemas.password), async (req, res) => {
    await transaction(pool, async (db) => {
      const current = await lockActor(db, req.user);
      if (!(await argon2.verify(current.password_hash, req.input.currentPassword)))
        fail(422, 'INVALID_PASSWORD', 'Current password is incorrect', {
          currentPassword: 'PASSWORD_INCORRECT',
        });
      const hash = await argon2.hash(req.input.newPassword, hashOptions);
      return (
        await db.query(
          'UPDATE users SET password_hash=$2,auth_version=auth_version+1,updated_at=now() WHERE id=$1 RETURNING *',
          [current.id, hash],
        )
      ).rows[0];
    });
    await destroy(req);
    res.clearCookie('vieclam.sid', {
      httpOnly: true,
      sameSite: 'lax',
      secure: config.secureCookie,
    });
    success(res, null);
  });
  api.get('/catalogs', async (req, res) => {
    const [cities, categories] = await Promise.all([
      pool.query('SELECT id,code,name_vi "nameVi",name_en "nameEn" FROM cities ORDER BY code'),
      pool.query(
        'SELECT id,code,name_vi "nameVi",name_en "nameEn" FROM job_categories ORDER BY code',
      ),
    ]);
    success(res, {
      cities: cities.rows,
      categories: categories.rows,
      employmentTypes: ['full_time', 'part_time', 'internship'],
      workModes: ['onsite', 'hybrid', 'remote'],
    });
  });
  async function publicSearch(req, res, map = false) {
    const filters = searchInput(req.query),
      search = buildSearch(filters);
    const condition = `${search.where}${map ? ' AND j.lat IS NOT NULL AND j.lng IS NOT NULL' : ''}`;
    const base = `SELECT ${jobSelect},${search.distance} distance_km ${jobJoin} WHERE ${condition}`;
    const count = await pool.query(
      `SELECT count(*) total ${jobJoin} WHERE ${condition}`,
      search.values,
    );
    const total = Number(count.rows[0].total);
    const values = [...search.values, map ? 200 : filters.pageSize];
    let paging = `LIMIT $${values.length}`;
    if (!map) {
      values.push((filters.page - 1) * filters.pageSize);
      paging += ` OFFSET $${values.length}`;
    }
    const { rows } = await pool.query(
      `SELECT * FROM (${base}) result ORDER BY ${search.order} ${paging}`,
      values,
    );
    success(
      res,
      rows.map((j) => jobObject(j)),
      map
        ? { totalMappable: total, truncated: total > 200, limit: 200 }
        : pageMeta(total, { page: filters.page, pageSize: filters.pageSize }),
    );
  }
  api.get('/jobs', (req, res) => publicSearch(req, res));
  api.get('/jobs/map', (req, res) => publicSearch(req, res, true));
  async function getJob(db, id, ownerId) {
    const { rows } = await db.query(
      `SELECT ${jobSelect} ${jobJoin} WHERE j.id=$1${ownerId ? ' AND c.owner_id=$2' : " AND j.status IN ('published','closed') AND j.hidden=false AND u.status='active'"}`,
      [validId(id), ...(ownerId ? [ownerId] : [])],
    );
    if (!rows[0]) fail(404, 'NOT_FOUND', 'Job was not found');
    return rows[0];
  }
  api.get('/jobs/:id', async (req, res) =>
    success(res, jobObject(await getJob(pool, req.params.id))),
  );
  api.get('/companies/:id', async (req, res) => {
    const { rows } = await pool.query(
      "SELECT c.* FROM companies c JOIN users u ON u.id=c.owner_id WHERE c.id=$1 AND u.status='active'",
      [validId(req.params.id)],
    );
    if (!rows[0]) fail(404, 'NOT_FOUND', 'Company was not found');
    const jobs = await pool.query(
      `SELECT ${jobSelect} ${jobJoin} WHERE c.id=$1 AND j.status='published' AND j.hidden=false AND j.due_at>now() ORDER BY j.published_at DESC,j.id`,
      [rows[0].id],
    );
    success(res, { ...companyObject(rows[0]), jobs: jobs.rows.map((j) => jobObject(j)) });
  });
  api.get('/me/profile', mustRole('candidate'), async (req, res) => {
    const { rows } = await pool.query('SELECT * FROM candidate_profiles WHERE user_id=$1', [
      req.user.id,
    ]);
    const p = rows[0] || {};
    success(res, {
      name: req.user.name,
      phone: p.phone || '',
      bio: p.bio || '',
      education: p.education || '',
      experience: p.experience || '',
      skills: p.skills || [],
    });
  });
  api.patch('/me/profile', mustRole('candidate'), validate(schemas.profile), async (req, res) => {
    const profile = await transaction(pool, async (db) => {
      await lockActor(db, req.user);
      if (req.input.name)
        await db.query('UPDATE users SET name=$2,updated_at=now() WHERE id=$1', [
          req.user.id,
          req.input.name,
        ]);
      await db.query('INSERT INTO candidate_profiles(user_id) VALUES($1) ON CONFLICT DO NOTHING', [
        req.user.id,
      ]);
      const allowed = ['phone', 'bio', 'education', 'experience', 'skills'];
      const keys = allowed.filter((k) => req.input[k] !== undefined);
      if (keys.length)
        await db.query(
          `UPDATE candidate_profiles SET ${keys.map((k, i) => `${k}=$${i + 2}`).join(',')},updated_at=now() WHERE user_id=$1`,
          [req.user.id, ...keys.map((k) => req.input[k])],
        );
      return (
        await db.query(
          'SELECT p.*,u.name FROM candidate_profiles p JOIN users u ON u.id=p.user_id WHERE p.user_id=$1',
          [req.user.id],
        )
      ).rows[0];
    });
    success(res, {
      name: profile.name,
      phone: profile.phone,
      bio: profile.bio,
      education: profile.education,
      experience: profile.experience,
      skills: profile.skills || [],
    });
  });
  api.get('/employer/company', mustRole('employer'), async (req, res) => {
    const { rows } = await pool.query('SELECT * FROM companies WHERE owner_id=$1', [req.user.id]);
    if (!rows[0]) fail(404, 'NOT_FOUND', 'Create your company first');
    success(res, companyObject(rows[0]));
  });
  api.post(
    '/employer/company',
    mustRole('employer'),
    validate(schemas.company),
    async (req, res) => {
      const b = req.input;
      const { rows } = await transaction(pool, async (db) => {
        await lockActor(db, req.user);
        return db.query(
          'INSERT INTO companies(owner_id,name,description,website,contact_email,phone) VALUES($1,$2,$3,$4,$5,$6) RETURNING *',
          [req.user.id, b.name, b.description, b.website, b.contactEmail, b.phone],
        );
      });
      success(res, companyObject(rows[0]), undefined, 201);
    },
  );
  api.patch(
    '/employer/company',
    mustRole('employer'),
    validate(schemas.company.partial()),
    async (req, res) => {
      const b = req.input,
        columns = {
          name: 'name',
          description: 'description',
          website: 'website',
          contactEmail: 'contact_email',
          phone: 'phone',
        };
      const keys = Object.keys(b);
      const values = [req.user.id, ...keys.map((k) => b[k])];
      const { rows } = await transaction(pool, async (db) => {
        await lockActor(db, req.user);
        return db.query(
          `UPDATE companies SET ${keys.length ? keys.map((k, i) => `${columns[k]}=$${i + 2}`).join(',') + ',' : ''}updated_at=now() WHERE owner_id=$1 RETURNING *`,
          values,
        );
      });
      if (!rows[0]) fail(404, 'NOT_FOUND', 'Company was not found');
      success(res, companyObject(rows[0]));
    },
  );
  api.get('/employer/jobs', mustRole('employer'), async (req, res) => {
    const p = pagination(req.query);
    const values = [req.user.id];
    let extra = '';
    if (req.query.status) {
      const status = parse(z.enum(['draft', 'published', 'closed']), req.query.status);
      values.push(status);
      extra = ' AND j.status=$2';
    }
    const count = await pool.query(
      `SELECT count(*) total ${jobJoin} WHERE c.owner_id=$1${extra}`,
      values,
    );
    values.push(p.pageSize, (p.page - 1) * p.pageSize);
    const { rows } = await pool.query(
      `SELECT ${jobSelect},(SELECT count(*)::integer FROM applications a WHERE a.job_id=j.id) application_count ${jobJoin} WHERE c.owner_id=$1${extra} ORDER BY j.created_at DESC,j.id LIMIT $${values.length - 1} OFFSET $${values.length}`,
      values,
    );
    success(
      res,
      rows.map((j) => ({ ...jobObject(j, true), applicationCount: j.application_count })),
      pageMeta(count.rows[0].total, p),
    );
  });
  api.get('/employer/jobs/:id', mustRole('employer'), async (req, res) =>
    success(res, jobObject(await getJob(pool, req.params.id, req.user.id), true)),
  );
  async function writeJob(req, operation) {
    return transaction(pool, async (db) => {
      await lockActor(db, req.user);
      const company = (await db.query('SELECT * FROM companies WHERE owner_id=$1', [req.user.id]))
        .rows[0];
      if (!company) {
        if (operation !== 'create') fail(404, 'NOT_FOUND', 'Job was not found');
        fail(422, 'COMPANY_REQUIRED', 'Create your company before creating a job');
      }
      let current = { ...jobBlank, company_id: company.id };
      if (operation !== 'create') {
        current = (
          await db.query('SELECT * FROM jobs WHERE id=$1 AND company_id=$2 FOR UPDATE', [
            validId(req.params.id),
            company.id,
          ])
        ).rows[0];
        if (!current) fail(404, 'NOT_FOUND', 'Job was not found');
      }
      current.deadline = isoDate(current.deadline);
      const input = req.input;
      if (operation === 'status') {
        if (input.expectedStatus && current.status !== input.expectedStatus)
          fail(409, 'STATUS_CONFLICT', 'Job status changed');
        if (!(
          (current.status === 'draft' && input.status === 'published') ||
          (current.status === 'published' && input.status === 'closed')
        ))
          fail(409, 'INVALID_TRANSITION', 'Job status transition is not allowed');
      } else if (
        input.status !== undefined &&
        input.status !== current.status &&
        !(current.status === 'draft' && input.status === 'published')
      )
        fail(409, 'INVALID_TRANSITION', 'Use the job status endpoint to close a published job');
      if (current.status === 'closed' && operation === 'edit')
        fail(409, 'JOB_CLOSED', 'Closed jobs cannot be edited');
      for (const [api, column] of Object.entries(jobColumns))
        if (input[api] !== undefined) current[column] = input[api];
      validateJob(current);
      if (current.status === 'published' && !companyComplete(company))
        fail(422, 'COMPANY_INCOMPLETE', 'Complete company contact information before publishing');
      const keys = Object.values(jobColumns),
        values = keys.map((k) => current[k]);
      const deadlineIndex = keys.indexOf('deadline');
      const deadlineParam = `$${deadlineIndex + (operation === 'create' ? 1 : 2)}::date`;
      const due = `CASE WHEN ${deadlineParam} IS NULL THEN NULL ELSE (${deadlineParam}+1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh' END`;
      let id = current.id;
      if (operation === 'create') {
        id = (
          await db.query(
            `INSERT INTO jobs(${keys.join(',')},company_id,due_at,published_at) VALUES(${values.map((_, i) => `$${i + 1}`).join(',')},$${values.length + 1},${due},CASE WHEN $${keys.indexOf('status') + 1}='published' THEN now() ELSE NULL END) RETURNING id`,
            [...values, company.id],
          )
        ).rows[0].id;
      } else
        await db.query(
          `UPDATE jobs SET ${keys.map((k, i) => `${k}=$${i + 2}`).join(',')},due_at=${due},published_at=CASE WHEN $${keys.indexOf('status') + 2}='published' AND published_at IS NULL THEN now() ELSE published_at END,updated_at=now() WHERE id=$1`,
          [id, ...values],
        );
      return getJob(db, id, req.user.id);
    });
  }
  api.post('/employer/jobs', mustRole('employer'), validate(jobSchema), async (req, res) =>
    success(res, jobObject(await writeJob(req, 'create'), true), undefined, 201),
  );
  api.patch(
    '/employer/jobs/:id',
    mustRole('employer'),
    validate(jobSchema.omit({ status: true })),
    async (req, res) => success(res, jobObject(await writeJob(req, 'edit'), true)),
  );
  api.patch(
    '/employer/jobs/:id/status',
    mustRole('employer'),
    validate(schemas.jobStatus),
    async (req, res) => success(res, jobObject(await writeJob(req, 'status'), true)),
  );

  api.get('/me/cvs', mustRole('candidate'), async (req, res) => {
    const { rows } = await pool.query(
      'SELECT * FROM cvs WHERE user_id=$1 ORDER BY created_at DESC,id',
      [req.user.id],
    );
    success(res, rows.map(cvObject));
  });
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 0, parts: 1 },
    fileFilter: (req, file, callback) => {
      if (!/\.pdf$/i.test(file.originalname) || file.mimetype !== 'application/pdf')
        return callback(new ApiError(422, 'INVALID_PDF', 'Only PDF files are allowed'));
      callback(null, true);
    },
  }).single('file');
  api.post('/me/cvs', mustRole('candidate'), uploadLimit, upload, async (req, res) => {
    if (!req.file) fail(422, 'FILE_REQUIRED', 'Choose a PDF file', { file: 'FIELD_REQUIRED' });
    const type = await fileTypeFromBuffer(req.file.buffer).catch(() => null);
    if (type?.mime !== 'application/pdf' || req.file.buffer.subarray(0, 5).toString() !== '%PDF-')
      fail(422, 'INVALID_PDF', 'The file is not a PDF');
    const storedName = `${randomUUID()}.pdf`;
    let written = false;
    try {
      const cv = await transaction(pool, async (db) => {
        await lockActor(db, req.user);
        const quota = (
          await db.query(
            'SELECT count(*) count,COALESCE(sum(size),0) size FROM cvs WHERE user_id=$1',
            [req.user.id],
          )
        ).rows[0];
        if (Number(quota.count) >= 20 || Number(quota.size) + req.file.size > 100 * 1024 * 1024)
          fail(
            409,
            'CV_QUOTA_EXCEEDED',
            'CV quota exceeded (20 files or 100 MiB, including archived files)',
          );
        await mkdir(cvDirectory, { recursive: true });
        await writeFile(path.join(cvDirectory, storedName), req.file.buffer, { flag: 'wx' });
        written = true;
        return (
          await db.query(
            'INSERT INTO cvs(user_id,original_name,stored_name,size) VALUES($1,$2,$3,$4) RETURNING *',
            [
              req.user.id,
              path
                .basename(req.file.originalname.replaceAll('\\', '/'))
                .replace(/[\x00-\x1f\x7f]/g, '')
                .slice(0, 255) || 'CV.pdf',
              storedName,
              req.file.size,
            ],
          )
        ).rows[0];
      });
      success(res, cvObject(cv), undefined, 201);
    } catch (error) {
      if (written) await unlink(path.join(cvDirectory, storedName)).catch(() => {});
      throw error;
    }
  });
  api.patch(
    '/me/cvs/:id/archive',
    mustRole('candidate'),
    validate(schemas.archive),
    async (req, res) => {
      const cv = await transaction(pool, async (db) => {
        await lockActor(db, req.user);
        const { rows } = await db.query(
          'UPDATE cvs SET archived=$3 WHERE id=$1 AND user_id=$2 RETURNING *',
          [validId(req.params.id), req.user.id, req.input.archived],
        );
        if (!rows[0]) fail(404, 'NOT_FOUND', 'CV was not found');
        return rows[0];
      });
      success(res, cvObject(cv));
    },
  );
  async function sendCv(res, cv) {
    if (!cv || !/^[0-9a-f-]{36}\.pdf$/.test(cv.stored_name))
      fail(404, 'NOT_FOUND', 'CV was not found');
    const file = path.join(cvDirectory, cv.stored_name);
    try {
      await access(file);
    } catch {
      fail(404, 'FILE_UNAVAILABLE', 'CV file is unavailable');
    }
    res.set({
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Type': 'application/pdf',
    });
    await new Promise((resolve, reject) =>
      res.download(
        file,
        cv.original_name,
        { dotfiles: 'allow', headers: { 'Cache-Control': 'private, no-store' } },
        (e) => (e ? reject(e) : resolve()),
      ),
    );
  }
  api.get('/me/cvs/:id/download', mustRole('candidate'), async (req, res) => {
    const { rows } = await pool.query('SELECT * FROM cvs WHERE id=$1 AND user_id=$2', [
      validId(req.params.id),
      req.user.id,
    ]);
    await sendCv(res, rows[0]);
  });
  api.get('/me/saved-jobs', mustRole('candidate'), async (req, res) => {
    const p = pagination(req.query);
    const count = await pool.query('SELECT count(*) total FROM saved_jobs WHERE user_id=$1', [
      req.user.id,
    ]);
    const { rows } = await pool.query(
      `SELECT ${jobSelect},s.created_at saved_at ${jobJoin} JOIN saved_jobs s ON s.job_id=j.id WHERE s.user_id=$1 ORDER BY s.created_at DESC,j.id LIMIT $2 OFFSET $3`,
      [req.user.id, p.pageSize, (p.page - 1) * p.pageSize],
    );
    success(
      res,
      rows.map((j) =>
        j.hidden || j.owner_status !== 'active'
          ? { id: j.id, unavailable: true, status: j.status, canApply: false, savedAt: j.saved_at }
          : { ...jobObject(j), savedAt: j.saved_at },
      ),
      pageMeta(count.rows[0].total, p),
    );
  });
  api.put('/me/saved-jobs/:jobId', mustRole('candidate'), async (req, res) => {
    const job = await getJob(pool, req.params.jobId);
    await pool.query(
      'INSERT INTO saved_jobs(user_id,job_id) VALUES($1,$2) ON CONFLICT DO NOTHING',
      [req.user.id, job.id],
    );
    success(res, { jobId: job.id, saved: true });
  });
  api.delete('/me/saved-jobs/:jobId', mustRole('candidate'), async (req, res) => {
    const id = validId(req.params.jobId);
    await pool.query('DELETE FROM saved_jobs WHERE user_id=$1 AND job_id=$2', [req.user.id, id]);
    success(res, { jobId: id, saved: false });
  });

  async function getApplication(db, id, user, employer = false) {
    const { rows } = await db.query(
      `SELECT ${applicationSelect} ${applicationJoin} WHERE a.id=$1 AND ${employer ? 'c.owner_id' : 'a.candidate_id'}=$2`,
      [validId(id), user.id],
    );
    if (!rows[0]) fail(404, 'NOT_FOUND', 'Application was not found');
    return rows[0];
  }
  api.post(
    '/jobs/:id/applications',
    mustRole('candidate'),
    validate(schemas.application),
    async (req, res) => {
      const id = validId(req.params.id);
      const application = await transaction(pool, async (db) => {
        const owner = (
          await db.query(
            'SELECT c.owner_id FROM jobs j JOIN companies c ON c.id=j.company_id WHERE j.id=$1',
            [id],
          )
        ).rows[0];
        if (!owner) fail(404, 'NOT_FOUND', 'Job was not found');
        // All user locks precede the job and CV locks; multiple users use UUID order.
        const participants = (
          await db.query('SELECT * FROM users WHERE id=ANY($1::uuid[]) ORDER BY id FOR UPDATE', [
            [owner.owner_id, req.user.id],
          ])
        ).rows;
        const employer = participants.find((u) => u.id === owner.owner_id),
          candidate = participants.find((u) => u.id === req.user.id);
        const locked = (await db.query('SELECT * FROM jobs WHERE id=$1 FOR UPDATE', [id])).rows[0];
        if (employer.status !== 'active' || locked.hidden)
          fail(404, 'NOT_FOUND', 'Job was not found');
        if (locked.status !== 'published' || new Date(locked.due_at) <= new Date())
          fail(409, 'JOB_NOT_ACTIVE', 'This job no longer accepts applications');
        if (candidate.status !== 'active' || candidate.auth_version !== req.user.auth_version)
          fail(401, 'AUTH_REQUIRED', 'Please sign in');
        const cv = (
          await db.query('SELECT * FROM cvs WHERE id=$1 AND user_id=$2 FOR UPDATE', [
            req.input.cvId,
            req.user.id,
          ])
        ).rows[0];
        if (!cv) fail(404, 'NOT_FOUND', 'CV was not found');
        if (cv.archived) fail(409, 'CV_ARCHIVED', 'Choose an active CV');
        const profile =
          (
            await db.query(
              'SELECT phone,bio,education,experience,skills FROM candidate_profiles WHERE user_id=$1',
              [req.user.id],
            )
          ).rows[0] || {};
        const job = await getJob(db, id);
        const candidateSnapshot = {
          ...publicUser(candidate),
          ...profile,
          skills: profile.skills || [],
        };
        const jobSnapshot = jobObject(job);
        const { rows } = await db.query(
          'INSERT INTO applications(job_id,candidate_id,cv_id,cover_letter,candidate_snapshot,job_snapshot) VALUES($1,$2,$3,$4,$5,$6) RETURNING *',
          [id, req.user.id, cv.id, req.input.coverLetter, candidateSnapshot, jobSnapshot],
        );
        await db.query(
          "INSERT INTO application_events(application_id,actor_id,to_status) VALUES($1,$2,'submitted')",
          [rows[0].id, req.user.id],
        );
        return getApplication(db, rows[0].id, req.user);
      });
      success(res, applicationObject(application), undefined, 201);
    },
  );
  async function listApplications(req, res, employer = false) {
    const p = pagination(req.query);
    const values = [req.user.id];
    const where = [`${employer ? 'c.owner_id' : 'a.candidate_id'}=$1`];
    if (req.query.jobId) {
      values.push(validId(req.query.jobId));
      where.push(`a.job_id=$${values.length}`);
    }
    if (req.query.status) {
      values.push(
        parse(
          z.enum([
            'submitted',
            'reviewing',
            'interview_invited',
            'accepted',
            'rejected',
            'withdrawn',
          ]),
          req.query.status,
        ),
      );
      where.push(`a.status=$${values.length}`);
    }
    const keyword = employer ? parse(z.string().trim().max(120).optional(), req.query.q) : '';
    if (keyword) {
      values.push(`%${escapeLike(keyword)}%`);
      const pattern = `unaccent(lower($${values.length}))`;
      where.push(`a.status <> 'withdrawn' AND (
        unaccent(lower(a.candidate_snapshot->>'name')) LIKE ${pattern}
        OR EXISTS (
          SELECT 1 FROM jsonb_array_elements_text(
            CASE WHEN jsonb_typeof(a.candidate_snapshot->'skills') = 'array'
              THEN a.candidate_snapshot->'skills' ELSE '[]'::jsonb END
          ) AS candidate_skill(value)
          WHERE unaccent(lower(candidate_skill.value)) LIKE ${pattern}
        )
      )`);
    }
    const condition = where.join(' AND ');
    const count = await pool.query(
      `SELECT count(*) total ${applicationJoin} WHERE ${condition}`,
      values,
    );
    values.push(p.pageSize, (p.page - 1) * p.pageSize);
    const { rows } = await pool.query(
      `SELECT ${applicationSelect} ${applicationJoin} WHERE ${condition} ORDER BY a.created_at DESC,a.id LIMIT $${values.length - 1} OFFSET $${values.length}`,
      values,
    );
    success(
      res,
      rows.map((a) => applicationObject(a, employer)),
      pageMeta(count.rows[0].total, p),
    );
  }
  api.get('/me/applications', mustRole('candidate'), (req, res) => listApplications(req, res));
  api.get('/me/applications/:id', mustRole('candidate'), async (req, res) =>
    success(res, applicationObject(await getApplication(pool, req.params.id, req.user))),
  );
  api.get('/employer/applications', mustRole('employer'), (req, res) =>
    listApplications(req, res, true),
  );
  api.get('/employer/applications/:id', mustRole('employer'), async (req, res) =>
    success(
      res,
      applicationObject(await getApplication(pool, req.params.id, req.user, true), true),
    ),
  );
  api.get('/employer/applications/:id/cv', mustRole('employer'), async (req, res) => {
    // Hold a row lock through the response so withdrawal and download have a clear serial order.
    await transaction(pool, async (db) => {
      const check = await db.query(
        "SELECT a.id FROM applications a JOIN jobs j ON j.id=a.job_id JOIN companies c ON c.id=j.company_id WHERE a.id=$1 AND c.owner_id=$2 AND a.status<>'withdrawn' FOR UPDATE OF a",
        [validId(req.params.id), req.user.id],
      );
      if (!check.rowCount) fail(404, 'NOT_FOUND', 'CV was not found');
      const a = await getApplication(db, req.params.id, req.user, true);
      await sendCv(res, a.cv);
    });
  });
  async function changeApplication(req, res, withdraw = false) {
    const result = await transaction(pool, async (db) => {
      await lockActor(db, req.user);
      const { rows } = await db.query(
        `SELECT a.* FROM applications a JOIN jobs j ON j.id=a.job_id JOIN companies c ON c.id=j.company_id WHERE a.id=$1 AND ${withdraw ? 'a.candidate_id' : 'c.owner_id'}=$2 FOR UPDATE OF a`,
        [validId(req.params.id), req.user.id],
      );
      const current = rows[0];
      if (!current) fail(404, 'NOT_FOUND', 'Application was not found');
      const next = withdraw ? 'withdrawn' : req.input.status;
      checkTransition(current.status, next, req.input.expectedStatus);
      if (next === 'interview_invited' && !req.input.note?.trim())
        fail(422, 'VALIDATION_ERROR', 'Add a message for the candidate', {
          note: 'FIELD_REQUIRED',
        });
      await db.query('UPDATE applications SET status=$2,updated_at=now() WHERE id=$1', [
        current.id,
        next,
      ]);
      await db.query(
        'INSERT INTO application_events(application_id,actor_id,from_status,to_status,note) VALUES($1,$2,$3,$4,$5)',
        [current.id, req.user.id, current.status, next, withdraw ? '' : req.input.note],
      );
      return getApplication(db, current.id, req.user, !withdraw);
    });
    success(res, applicationObject(result, !withdraw));
  }
  api.patch(
    '/me/applications/:id/withdraw',
    mustRole('candidate'),
    validate(schemas.withdraw),
    (req, res) => changeApplication(req, res, true),
  );
  api.patch(
    '/employer/applications/:id/status',
    mustRole('employer'),
    validate(schemas.applicationStatus),
    (req, res) => changeApplication(req, res),
  );
  api.post(
    '/jobs/:id/reports',
    mustRole('candidate'),
    validate(schemas.report),
    async (req, res) => {
      const job = await getJob(pool, req.params.id);
      const { rows } = await pool.query(
        'INSERT INTO job_reports(reporter_id,job_id,reason,description) VALUES($1,$2,$3,$4) RETURNING id,status,created_at "createdAt"',
        [req.user.id, job.id, req.input.reason, req.input.description],
      );
      success(res, rows[0], undefined, 201);
    },
  );

  async function audit(db, user, action, type, id, details) {
    await db.query(
      'INSERT INTO audit_logs(actor_id,action,target_type,target_id,details) VALUES($1,$2,$3,$4,$5)',
      [user.id, action, type, id, details],
    );
  }
  async function lockJobForAdmin(db, id) {
    const owner = (
      await db.query(
        'SELECT c.owner_id FROM jobs j JOIN companies c ON c.id=j.company_id WHERE j.id=$1',
        [id],
      )
    ).rows[0];
    if (!owner) fail(404, 'NOT_FOUND', 'Job was not found');
    await db.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [owner.owner_id]);
    return (await db.query('SELECT * FROM jobs WHERE id=$1 FOR UPDATE', [id])).rows[0];
  }
  api.get('/admin/stats', mustRole('admin'), async (req, res) => {
    const { rows } = await pool.query(
      `SELECT (SELECT count(*)::integer FROM users) users,(SELECT count(*)::integer FROM users WHERE role='candidate') candidates,(SELECT count(*)::integer FROM users WHERE role='employer') employers,(SELECT count(*)::integer FROM jobs) jobs,(SELECT count(*)::integer ${jobJoin} WHERE j.status='published' AND j.hidden=false AND u.status='active' AND j.due_at>now()) "activeJobs",(SELECT count(*)::integer FROM applications) applications,(SELECT count(*)::integer FROM job_reports WHERE status='pending') "pendingReports"`,
    );
    success(res, rows[0]);
  });
  api.get('/admin/jobs', mustRole('admin'), async (req, res) => {
    const p = pagination(req.query);
    const values = [];
    const where = [];
    if (req.query.status) {
      values.push(parse(z.enum(['draft', 'published', 'closed']), req.query.status));
      where.push(`j.status=$${values.length}`);
    }
    if (req.query.hidden !== undefined) {
      values.push(parse(z.enum(['true', 'false']), req.query.hidden) === 'true');
      where.push(`j.hidden=$${values.length}`);
    }
    const clause = where.length ? ' WHERE ' + where.join(' AND ') : '';
    const count = await pool.query(`SELECT count(*) total ${jobJoin}${clause}`, values);
    values.push(p.pageSize, (p.page - 1) * p.pageSize);
    const { rows } = await pool.query(
      `SELECT ${jobSelect},c.owner_id ${jobJoin}${clause} ORDER BY j.created_at DESC,j.id LIMIT $${values.length - 1} OFFSET $${values.length}`,
      values,
    );
    success(
      res,
      rows.map((j) => ({ ...jobObject(j, true), ownerId: j.owner_id })),
      pageMeta(count.rows[0].total, p),
    );
  });
  api.patch(
    '/admin/jobs/:id/moderation',
    mustRole('admin'),
    validate(schemas.moderation),
    async (req, res) => {
      const id = validId(req.params.id);
      if (req.input.hidden && !req.input.reason)
        fail(422, 'VALIDATION_ERROR', 'Provide the reason for hiding this job', {
          reason: 'FIELD_REQUIRED',
        });
      const job = await transaction(pool, async (db) => {
        await lockJobForAdmin(db, id);
        await db.query('UPDATE jobs SET hidden=$2,hidden_reason=$3,updated_at=now() WHERE id=$1', [
          id,
          req.input.hidden,
          req.input.hidden ? req.input.reason : '',
        ]);
        await audit(
          db,
          req.user,
          req.input.hidden ? 'job.hide' : 'job.restore',
          'job',
          id,
          req.input,
        );
        return (await db.query(`SELECT ${jobSelect} ${jobJoin} WHERE j.id=$1`, [id])).rows[0];
      });
      success(res, jobObject(job, true));
    },
  );
  api.get('/admin/users', mustRole('admin'), async (req, res) => {
    const p = pagination(req.query);
    const values = [];
    const where = [];
    for (const [k, schema] of [
      ['role', z.enum(['candidate', 'employer', 'admin'])],
      ['status', z.enum(['active', 'blocked'])],
    ])
      if (req.query[k]) {
        values.push(parse(schema, req.query[k]));
        where.push(`${k}=$${values.length}`);
      }
    const clause = where.length ? ' WHERE ' + where.join(' AND ') : '';
    const count = await pool.query(`SELECT count(*) total FROM users${clause}`, values);
    values.push(p.pageSize, (p.page - 1) * p.pageSize);
    const { rows } = await pool.query(
      `SELECT id,name,email,role,status,created_at FROM users${clause} ORDER BY created_at DESC,id LIMIT $${values.length - 1} OFFSET $${values.length}`,
      values,
    );
    success(
      res,
      rows.map((u) => ({ ...publicUser(u), status: u.status, createdAt: u.created_at })),
      pageMeta(count.rows[0].total, p),
    );
  });
  api.patch(
    '/admin/users/:id/status',
    mustRole('admin'),
    validate(schemas.userStatus),
    async (req, res) => {
      const id = validId(req.params.id);
      const user = await transaction(pool, async (db) => {
        const u = (await db.query('SELECT * FROM users WHERE id=$1 FOR UPDATE', [id])).rows[0];
        if (!u) fail(404, 'NOT_FOUND', 'Account was not found');
        if (u.role === 'admin')
          fail(403, 'ADMIN_PROTECTED', 'Administrator accounts cannot be blocked');
        const result = (
          await db.query(
            'UPDATE users SET status=$2,auth_version=auth_version+1,updated_at=now() WHERE id=$1 RETURNING *',
            [id, req.input.status],
          )
        ).rows[0];
        await audit(
          db,
          req.user,
          req.input.status === 'blocked' ? 'user.block' : 'user.unblock',
          'user',
          id,
          req.input,
        );
        return result;
      });
      success(res, { ...publicUser(user), status: user.status });
    },
  );
  api.get('/admin/reports', mustRole('admin'), async (req, res) => {
    const p = pagination(req.query);
    const values = [];
    let condition = '';
    if (req.query.status) {
      values.push(parse(z.enum(['pending', 'dismissed', 'job_hidden']), req.query.status));
      condition = ' WHERE r.status=$1';
    }
    const count = await pool.query(`SELECT count(*) total FROM job_reports r${condition}`, values);
    values.push(p.pageSize, (p.page - 1) * p.pageSize);
    const { rows } = await pool.query(
      `SELECT r.*,j.title job_title,u.name reporter_name FROM job_reports r JOIN jobs j ON j.id=r.job_id JOIN users u ON u.id=r.reporter_id${condition} ORDER BY r.created_at DESC,r.id LIMIT $${values.length - 1} OFFSET $${values.length}`,
      values,
    );
    success(
      res,
      rows.map((r) => ({
        id: r.id,
        jobId: r.job_id,
        jobTitle: r.job_title,
        reporterId: r.reporter_id,
        reporterName: r.reporter_name,
        reason: r.reason,
        description: r.description,
        status: r.status,
        resolutionNote: r.resolution_note,
        createdAt: r.created_at,
        handledAt: r.handled_at,
      })),
      pageMeta(count.rows[0].total, p),
    );
  });
  api.patch(
    '/admin/reports/:id',
    mustRole('admin'),
    validate(schemas.reportAction),
    async (req, res) => {
      const id = validId(req.params.id);
      const report = await transaction(pool, async (db) => {
        const initial = (await db.query('SELECT * FROM job_reports WHERE id=$1', [id])).rows[0];
        if (!initial) fail(404, 'NOT_FOUND', 'Report was not found');
        if (req.input.action === 'hide_job') await lockJobForAdmin(db, initial.job_id);
        const r = (await db.query('SELECT * FROM job_reports WHERE id=$1 FOR UPDATE', [id]))
          .rows[0];
        if (r.status !== 'pending')
          fail(409, 'REPORT_HANDLED', 'This report has already been handled');
        if (req.input.action === 'hide_job') {
          await db.query(
            'UPDATE jobs SET hidden=true,hidden_reason=$2,updated_at=now() WHERE id=$1',
            [r.job_id, req.input.note || r.reason],
          );
          await audit(db, req.user, 'job.hide', 'job', r.job_id, {
            reportId: id,
            reason: req.input.note || r.reason,
          });
        }
        const updated = (
          await db.query(
            'UPDATE job_reports SET status=$2,handled_by=$3,resolution_note=$4,handled_at=now() WHERE id=$1 RETURNING *',
            [
              id,
              req.input.action === 'dismiss' ? 'dismissed' : 'job_hidden',
              req.user.id,
              req.input.note,
            ],
          )
        ).rows[0];
        await audit(db, req.user, 'report.handle', 'report', id, req.input);
        return updated;
      });
      success(res, {
        id: report.id,
        jobId: report.job_id,
        status: report.status,
        resolutionNote: report.resolution_note,
        handledAt: report.handled_at,
      });
    },
  );
  api.use((req, res) => fail(404, 'NOT_FOUND', 'API endpoint was not found'));
  if (config.production) {
    app.use(express.static(config.clientDirectory, { index: false }));
    app.get('/{*path}', (req, res, next) =>
      res.sendFile(path.join(config.clientDirectory, 'index.html'), (e) =>
        e ? next(e) : undefined,
      ),
    );
  }
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    let status = error.status || 500,
      code = error.code || 'INTERNAL_ERROR',
      message = error.message,
      fields = error.fields;
    if (error instanceof multer.MulterError) {
      status = 422;
      code = error.code === 'LIMIT_FILE_SIZE' ? 'FILE_TOO_LARGE' : 'INVALID_UPLOAD';
      message =
        error.code === 'LIMIT_FILE_SIZE'
          ? 'PDF must not exceed 5 MiB'
          : 'Upload one PDF file using the file field';
    } else if (error.code === '23505') {
      status = 409;
      code =
        error.constraint === 'applications_candidate_id_job_id_key'
          ? 'ALREADY_APPLIED'
          : 'ALREADY_EXISTS';
      message =
        error.constraint === 'users_email_key'
          ? 'This email is already registered'
          : 'This record already exists';
    } else if (['23503', '23514', '22P02', '22007'].includes(error.code)) {
      status = 422;
      code = 'VALIDATION_ERROR';
      message = 'Referenced data or fields are invalid';
    } else if (error.type === 'entity.too.large') {
      status = 413;
      code = 'REQUEST_TOO_LARGE';
      message = 'Request body is too large';
    } else if (error.type === 'entity.parse.failed') {
      status = 400;
      code = 'INVALID_JSON';
      message = 'Request body must be valid JSON';
    } else if (!(error instanceof ApiError)) {
      status = 500;
      code = 'INTERNAL_ERROR';
      message = 'An unexpected server error occurred';
      console.error(`Server error: ${error.name || 'Error'} (${error.code || 'unknown'})`);
    }
    res.status(status).json({ error: { code, message, ...(fields ? { fields } : {}) } });
  });
  return app;
}
