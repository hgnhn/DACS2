import { z } from 'zod';
import { transaction } from './db.js';
import {
  schemas,
  fail,
  parse,
  validId,
  jobObject,
  jobSelect,
  jobJoin,
  pagination,
} from './domain.js';
import { eligible, suggest, hasInputs } from './recommendations.js';
import { verified, company, limiter, demo } from './identity.js';
import { activeJob, visible } from './matching.js';
import { searchConcept, skillPattern } from './skillConcepts.js';
import { openCase } from './governance.js';

const money = z.number().int().min(0).max(1000000000).nullable().optional();
const preferences = z
  .object({
    cities: z.array(z.uuid()).max(10),
    types: z.array(z.enum(['full_time', 'internship', 'part_time'])).max(3),
    min: money,
    max: money,
    years: z.number().int().min(0).max(70).nullable().optional(),
    lat: z.number().min(-90).max(90).nullable().optional(),
    lng: z.number().min(-180).max(180).nullable().optional(),
    radius: z.number().min(1).max(500).nullable().optional(),
    available: z.iso.date().nullable().optional(),
    fields: z.array(z.uuid()).max(10).default([]),
  })
  .strict()
  .refine(
    (b) =>
      (b.min == null || b.max == null || b.min <= b.max) &&
      (b.lat == null) === (b.lng == null) &&
      (!b.radius || b.lat != null),
  );
const unblocked = `NOT EXISTS(SELECT FROM blocked_companies b WHERE b.user_id=p.user_id AND b.company_id=$1)`;
const listed = `FROM talent_listings l JOIN users cu ON l.user_id=cu.id JOIN candidate_profiles p ON cu.id=p.user_id JOIN cities city ON city.id=l.city_id`;
// Search only skills that are safe to display on the anonymous card.
// $15 and $16 are token patterns built from the shared dictionary, never from user input.
const publicSkills = `CROSS JOIN LATERAL (
 SELECT coalesce(array_agg(skill ORDER BY pos), '{}'::text[]) skills,
   bool_or(CASE WHEN $3::text='' THEN false
                WHEN $15::text IS NULL THEN strpos(unaccent(lower(skill)),unaccent(lower($3)))>0
                ELSE unaccent(lower(skill)) ~ $15 END) direct,
   array_agg(skill ORDER BY pos) FILTER (WHERE unaccent(lower(skill)) ~ $16::text) related
 FROM unnest(p.skills) WITH ORDINALITY AS entry(skill,pos)
 WHERE skill !~* '(@|https?://|[0-9][ .0-9+-]{7,})'
) evidence`;
const card = `l.id,city.name_vi city,evidence.skills,p.preferences-ARRAY['lat','lng']::text[] preferences,(SELECT count(*)::int FROM certificates WHERE user_id=p.user_id) certificates,(SELECT count(*)::int FROM certificates WHERE user_id=p.user_id AND status='verified' AND (expires IS NULL OR expires>=CURRENT_DATE)) verified_count`;
export function talentRoutes(api, { pool, mustRole, success, lockActor, mustAuth, apply }) {
  const candidate = mustRole('candidate'),
    employer = mustRole('employer');
  api.get('/me/talent-listing', candidate, async (req, res) => {
    success(
      res,
      (
        await pool.query(
          'SELECT p.preferences,p.recommendations,p.use_profile_match,p.match_frequency,p.skills,p.active_cv_id,c.original_name,c.archived,l.status,l.expires_at,l.id FROM candidate_profiles p LEFT JOIN cvs c ON c.id=p.active_cv_id AND c.user_id=p.user_id LEFT JOIN talent_listings l ON l.user_id=p.user_id WHERE p.user_id=$1',
          [req.user.id],
        )
      ).rows[0],
    );
  });
  async function save(req, res) {
    const b = parse(
      z
        .object({
          preferences: preferences.optional(),
          skills: schemas.profile.shape.skills,
          expectedSource: z.uuid().nullable().optional(),
          recommendations: z.boolean().optional(),
          useProfileMatch: z.boolean().optional(),
          matchFrequency: z.enum(['daily', 'frequent']).optional(),
          status: z.enum(['draft', 'active', 'paused', 'filled']).optional(),
        })
        .strict(),
      req.body,
    );
    success(
      res,
      await transaction(pool, async (db) => {
        await lockActor(db, req.user);
        const p = (
          await db.query(
            'UPDATE candidate_profiles SET preferences=coalesce($2,preferences),recommendations=coalesce($3,recommendations),skills=coalesce($4,skills),match_frequency=coalesce($5,match_frequency),use_profile_match=coalesce($6,use_profile_match),updated_at=now() WHERE user_id=$1 RETURNING *',
            [
              req.user.id,
              b.preferences,
              b.recommendations,
              b.skills,
              b.matchFrequency,
              b.useProfileMatch,
            ],
          )
        ).rows[0];
        if (b.expectedSource !== undefined && b.expectedSource !== p.active_cv_id)
          fail(409, 'SOURCE_CHANGED', 'Source changed');
        if (!b.status) return { saved: true };
        if (
          !p.preferences.cities?.length ||
          (b.status === 'active' && (!p.skills.length || (!p.active_cv_id && !p.phone.trim())))
        )
          fail(422, 'PROFILE_INCOMPLETE', 'Choose a city, add skills and phone');
        if (
          b.status === 'active' &&
          p.active_cv_id &&
          !(
            await db.query('SELECT id FROM cvs WHERE id=$1 AND user_id=$2 AND NOT archived', [
              p.active_cv_id,
              req.user.id,
            ])
          ).rowCount
        )
          fail(409, 'CV_ARCHIVED', 'Restore or choose a CV');
        const row = (
          await db.query(
            `INSERT INTO talent_listings(user_id,city_id,status,expires_at) VALUES($1,$2,$3,now()+interval '30 days')
 ON CONFLICT(user_id) DO UPDATE SET status=excluded.status,city_id=excluded.city_id,expires_at=excluded.expires_at,updated_at=now() WHERE talent_listings.status<>'hidden' RETURNING id,status`,
            [req.user.id, p.preferences.cities[0], b.status],
          )
        ).rows[0];
        if (!row) fail(403, 'FORBIDDEN', 'Listing hidden');
        if (b.status !== 'active')
          await db.query(
            "UPDATE invitations SET status='expired' WHERE listing_id=$1 AND status='pending'",
            [row.id],
          );
        return row;
      }),
    );
  }
  api.put('/me/talent-listing', candidate, verified, save);
  api.patch('/me/talent-listing/status', candidate, verified, save);
  const sampleAccount = (user) => demo && user.email === 'matching@demo.local';
  api.post(
    '/me/recommendations/demo',
    candidate,
    verified,
    limiter(15, 60000),
    async (req, res) => {
      if (!sampleAccount(req.user)) fail(404, 'NOT_FOUND', 'Demo only');
      const jobId = await suggest(pool, req.user.id, null, true);
      success(res, { jobId });
    },
  );
  api.post(
    '/me/recommendations/refresh',
    candidate,
    verified,
    limiter(10, 60000),
    async (req, res) => {
      const result = await pool.query(
        `INSERT INTO background_tasks(kind,ref,requested)
      SELECT 'profile',user_id,true FROM candidate_profiles p WHERE user_id=$1 AND recommendations AND ${hasInputs}
      ON CONFLICT(kind,ref) DO UPDATE SET attempts=0,available_at=now(),requested=true RETURNING ref`,
        [req.user.id],
      );
      if (!result.rowCount) fail(422, 'MATCH_NOT_READY', 'Enable suggestions and add skills');
      success(res, { queued: true }, undefined, 202);
    },
  );
  api.put('/me/recommendations/jobs/:id/dismiss', candidate, verified, async (req, res) => {
    const job = validId(req.params.id);
    await pool.query(
      `INSERT INTO dismissed_jobs(user_id,job_id) SELECT $1,$2 WHERE
        EXISTS(SELECT FROM match_results WHERE user_id=$1 AND job_id=$2)
        OR EXISTS(SELECT FROM notifications WHERE user_id=$1 AND kind='job_match' AND ref=$2)
        ON CONFLICT DO NOTHING`,
      [req.user.id, job],
    );
    success(res, { dismissed: true });
  });
  api.delete('/me/recommendations/jobs/:id/dismiss', candidate, verified, async (req, res) => {
    await pool.query('DELETE FROM dismissed_jobs WHERE user_id=$1 AND job_id=$2', [
      req.user.id,
      validId(req.params.id),
    ]);
    success(res, { dismissed: false });
  });
  api.get('/me/recommendations/jobs', candidate, async (req, res) => {
    const meta = (
      await pool.query(
        `SELECT p.recommendations enabled,p.match_frequency frequency,cardinality(p.skills)>0 AS "hasSkills",${hasInputs} AS "hasInputs",
    p.use_profile_match AS "useProfileMatch",cv.original_name AS "filename",cv.archived,
    CASE WHEN p.recommendations AND p.use_profile_match AND (r.inputs->>'cvId') IS NOT DISTINCT FROM p.active_cv_id::text THEN r.inputs END inputs,
    coalesce(t.requested,false) requested,coalesce(t.attempts<5,false) pending,coalesce(t.attempts>=5,false) failed,
    r.scanned_at AS "scannedAt",r.next_scan_at AS "nextScanAt",r.jobs_scanned AS "jobsScanned"
    FROM candidate_profiles p LEFT JOIN cvs cv ON cv.id=p.active_cv_id AND cv.user_id=p.user_id LEFT JOIN recommendation_runs r ON r.user_id=p.user_id
    LEFT JOIN background_tasks t ON t.ref=p.user_id AND t.kind='profile' WHERE p.user_id=$1`,
        [req.user.id],
      )
    ).rows[0];
    const rows = (
      await pool.query(
        `SELECT ${jobSelect},m.details ${jobJoin} JOIN match_results m ON m.job_id=j.id JOIN candidate_profiles p ON p.user_id=m.user_id WHERE m.user_id=$1 AND ${eligible} AND m.score>=50 ORDER BY m.score DESC,j.published_at DESC,j.id LIMIT 50`,
        [req.user.id],
      )
    ).rows;
    success(
      res,
      rows.map((r) => ({ ...jobObject(r), match: r.details })),
      { ...meta, demo, sample: sampleAccount(req.user) },
    );
  });
  async function find(req, res) {
    const c = await company(pool, req.user.id),
      page = pagination(req.query);
    const id = req.params.id ? validId(req.params.id) : null;
    if (
      id &&
      !(
        await pool.query(`SELECT 1 ${jobJoin} WHERE j.id=$1 AND j.company_id=$2 AND ${activeJob}`, [
          id,
          c.id,
        ])
      ).rowCount
    )
      fail(404, 'NOT_FOUND', 'Job unavailable');
    const q = parse(
      z.object({
        q: z.string().trim().max(60).default(''),
        cityId: z.uuid().optional(),
        category: z.uuid().optional(),
        years: z.coerce.number().min(0).max(70).optional(),
        salary: z.coerce.number().min(0).optional(),
        type: z.string().max(30).optional(),
        available: z.iso.date().optional(),
        cert: z.enum(['yes', 'verified']).optional(),
        km: z.coerce.number().min(1).max(500).optional(),
      }),
      req.query,
    );
    const concept = searchConcept(q.q, 'talents');
    const related = concept?.related.flatMap((group) => group.aliases);
    const rows = await pool.query(
      `SELECT ${card},m.public_details match,
        CASE WHEN NOT evidence.direct THEN evidence.related END AS "relatedSkills"
      ${listed} ${publicSkills} LEFT JOIN match_results m ON m.user_id=p.user_id AND m.job_id=$2
 WHERE ${visible} AND ${unblocked} AND ($2::uuid IS NULL OR (m.public_details->>'score')::int>=50)
 AND ($3::text='' OR evidence.direct OR evidence.related IS NOT NULL)
 AND ($4::uuid IS NULL OR p.preferences->'cities' ? $4::text)
 AND ($5::int IS NULL OR (p.preferences->>'years')::int>=$5)
 AND ($6::int IS NULL OR (p.preferences->>'min')::int<=$6)
 AND ($7::text IS NULL OR p.preferences->'types' ? $7)
 AND ($8::date IS NULL OR (p.preferences->>'available')::date<=$8)
 AND ($9::text IS NULL OR EXISTS(SELECT FROM certificates WHERE user_id=p.user_id AND ($9='yes' OR status='verified' AND (expires IS NULL OR expires>=CURRENT_DATE))))
 AND ($10::text IS NULL OR p.preferences->'fields' ? $10)
 AND ($11::float IS NULL OR (m.public_details->>'km')::float<=$11)
 ORDER BY (l.id=$14::uuid) DESC,coalesce(evidence.direct,false) DESC,
 (m.public_details->>'score')::int DESC,l.updated_at DESC,l.id LIMIT $12 OFFSET $13`,
      [
        c.id,
        id,
        q.q,
        q.cityId,
        q.years,
        q.salary,
        q.type,
        q.available,
        q.cert,
        q.category,
        q.km,
        page.pageSize,
        (page.page - 1) * page.pageSize,
        id && req.query.listingId ? validId(req.query.listingId) : null,
        concept ? skillPattern(concept.aliases) : null,
        related?.length ? skillPattern(related) : null,
      ],
    );
    success(res, rows.rows);
  }
  api.get('/employer/talents', employer, verified, find);
  api.get('/employer/jobs/:id/matches', employer, verified, find);
  api.post('/employer/invitations', employer, verified, limiter(30), async (req, res) => {
    const { listingId, jobId } = parse(
      z.object({ listingId: z.uuid(), jobId: z.uuid() }),
      req.body,
    );
    success(
      res,
      await transaction(pool, async (db) => {
        await lockActor(db, req.user);
        const c = await company(db, req.user.id);
        const j = (
          await db.query(
            `SELECT j.id,j.due_at ${jobJoin} WHERE j.id=$1 AND j.company_id=$2 AND ${activeJob} AND EXISTS(SELECT FROM payment_orders WHERE job_id=j.id AND status='paid') FOR UPDATE OF j`,
            [jobId, c.id],
          )
        ).rows[0];
        if (!j) fail(409, 'PAYMENT_REQUIRED', 'Choose an active paid job');
        const l = (
          await db.query(
            `SELECT l.user_id ${listed} WHERE ${visible} AND ${unblocked} AND l.id=$2 AND NOT EXISTS(SELECT FROM applications WHERE candidate_id=l.user_id AND job_id=$3) FOR UPDATE OF l`,
            [c.id, listingId, jobId],
          )
        ).rows[0];
        if (!l) fail(404, 'NOT_FOUND', 'Listing unavailable');
        const invitation = (
          await db.query(
            "INSERT INTO invitations(listing_id,job_id,expires_at) VALUES($1,$2,least(now()+interval '7 days',$3)) RETURNING id",
            [listingId, jobId, j.due_at],
          )
        ).rows[0];
        await db.query("INSERT INTO notifications(user_id,kind,ref) VALUES($1,'invited',$2)", [
          l.user_id,
          invitation.id,
        ]);
        return invitation;
      }),
      undefined,
      201,
    );
  });
  api.get('/me/invitations', candidate, async (req, res) =>
    success(
      res,
      (
        await pool.query(
          `SELECT i.id,i.status,i.expires_at,j.id job_id,j.title,j.questions,c.name,c.id company_id FROM invitations i JOIN talent_listings l ON l.id=i.listing_id JOIN jobs j ON j.id=i.job_id JOIN companies c ON j.company_id=c.id WHERE l.user_id=$1 AND NOT j.hidden ORDER BY (i.id=$2::uuid) DESC,i.created_at DESC LIMIT 100`,
          [req.user.id, req.query.invitationId ? validId(req.query.invitationId) : null],
        )
      ).rows,
    ),
  );
  api.patch('/me/invitations/:id', candidate, verified, async (req, res) => {
    const id = validId(req.params.id);
    const b = parse(
      z.object({
        ...schemas.application.shape,
        action: z.enum(['accept', 'decline', 'block', 'report']),
        reason: z.string().trim().max(1000).optional(),
      }),
      req.body,
    );
    const row = (
      await pool.query(
        `SELECT i.*,j.company_id,c.owner_id,l.city_id FROM invitations i JOIN talent_listings l ON i.listing_id=l.id JOIN jobs j ON j.id=i.job_id JOIN companies c ON c.id=j.company_id WHERE i.id=$1 AND l.user_id=$2`,
        [id, req.user.id],
      )
    ).rows[0];
    if (!row) fail(404, 'NOT_FOUND', 'Invitation unavailable');
    if (b.action === 'accept')
      return apply(req, res, row.job_id, {
        ...b,
        invitationId: id,
      });
    success(
      res,
      await transaction(pool, async (db) => {
        await lockActor(db, req.user);
        if (b.action === 'report')
          return openCase(db, req.user.id, 'invitation', id, row.city_id, b.reason || 'Spam');
        if (b.action === 'block') {
          await db.query('INSERT INTO blocked_companies VALUES($1,$2) ON CONFLICT DO NOTHING', [
            req.user.id,
            row.company_id,
          ]);
          await db.query(
            "UPDATE invitations SET status='expired' WHERE listing_id=$1 AND job_id IN (SELECT id FROM jobs WHERE company_id=$2) AND status='pending'",
            [row.listing_id, row.company_id],
          );
        } else {
          if (
            !(
              await db.query(
                "UPDATE invitations SET status='declined' WHERE id=$1 AND status='pending' AND expires_at>now()",
                [id],
              )
            ).rowCount
          )
            fail(409, 'INVALID_TRANSITION', 'Expired');
          await db.query("INSERT INTO notifications(user_id,kind,ref) VALUES($1,'declined',$2)", [
            row.owner_id,
            row.job_id,
          ]);
        }
        return { ok: true };
      }),
    );
  });
  api.post('/employer/talents/:id/reports', employer, verified, limiter(10), async (req, res) => {
    const c = await company(pool, req.user.id);
    const l = (
      await pool.query(
        `SELECT l.id,l.city_id ${listed} WHERE ${visible} AND ${unblocked} AND l.id=$2`,
        [c.id, validId(req.params.id)],
      )
    ).rows[0];
    if (!l) fail(404, 'NOT_FOUND', 'Unavailable');
    success(
      res,
      await transaction(pool, (db) =>
        openCase(
          db,
          req.user.id,
          'talent',
          l.id,
          l.city_id,
          parse(z.string().trim().min(2).max(1000), req.body?.reason),
        ),
      ),
    );
  });
  api.get('/me/notifications', mustAuth, async (req, res) =>
    success(
      res,
      (
        await pool.query(
          `SELECT n.id,n.kind,n.ref,n.listing_id,n.created_at,n.read_at,m.decision,COALESCE(j.title,ap.job_snapshot->>'title') AS job_title,
             n.application_status,
             CASE WHEN n.kind IN ('application','application_viewed','cv_downloaded')
                    AND ap.candidate_id=n.user_id THEN ap.job_snapshot #>> '{company,name}'
                  WHEN n.kind IN ('invited','job_match') THEN employer.name END AS company_name,
             CASE WHEN n.kind IN ('application_received','invitation_applied')
               AND ap.status NOT IN ('withdrawn','rejected') AND ap.purged_at IS NULL
               AND EXISTS (SELECT 1 FROM jobs posted JOIN companies owner ON owner.id=posted.company_id
                           WHERE posted.id=ap.job_id AND owner.owner_id=n.user_id)
               THEN ap.candidate_snapshot->>'name' END AS candidate_name,
             (i.id IS NOT NULL AND j.id IS NOT NULL AND i.status='pending' AND i.expires_at>now()) AS pending_invitation
           FROM notifications n
           LEFT JOIN moderation_cases m ON n.kind='resolved' AND m.id=n.ref
           LEFT JOIN applications ap ON n.kind IN ('application_received','invitation_applied','application_viewed','cv_downloaded','hire_confirmed','application') AND ap.id=n.ref
           LEFT JOIN invitations i ON n.kind='invited' AND i.id=n.ref
           LEFT JOIN jobs j ON j.id=CASE WHEN n.kind='invited' THEN i.job_id WHEN n.kind IN ('job_match','talent_match','paid','declined','accepted') THEN n.ref END
             AND NOT j.hidden AND j.status='published'
           LEFT JOIN companies employer ON employer.id=j.company_id
           LEFT JOIN candidate_profiles p ON p.user_id=n.user_id AND n.kind='job_match'
           WHERE n.user_id=$1 AND (n.kind<>'job_match' OR (${eligible}
             AND EXISTS(SELECT FROM match_results mr WHERE mr.job_id=j.id AND mr.user_id=n.user_id AND mr.score>=70)
             AND NOT EXISTS(SELECT FROM notifications newer WHERE newer.user_id=n.user_id AND newer.kind='job_match' AND newer.ref=n.ref AND (newer.created_at,newer.id)>(n.created_at,n.id))))
           AND (n.kind<>'digest' OR NOT EXISTS(SELECT FROM candidate_profiles cp WHERE cp.user_id=n.user_id))
           ORDER BY n.created_at DESC,n.id DESC LIMIT 100`,
          [req.user.id],
        )
      ).rows,
    ),
  );
  api.patch('/me/notifications/:id/read', mustAuth, async (req, res) => {
    await pool.query('UPDATE notifications SET read_at=now() WHERE user_id=$1 AND id=$2', [
      req.user.id,
      validId(req.params.id),
    ]);
    success(res, { read: true });
  });
}
