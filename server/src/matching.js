import { prepareInputs, sectionsFrom } from './matchInputs.js';
import { completeScan, suggest, hasInputs } from './recommendations.js';
import { createHash } from 'node:crypto';
import { encode } from './semantic.js';

const groups = [
  ['làm vườn', 'chăm sóc cây xanh', 'chăm sóc cây cảnh', 'gardening'],
  ['tưới cây', 'tưới nước cho cây', 'watering plants'],
  ['cắt tỉa cây', 'tỉa cành'],
  ['bón phân'],
  ['pha chế', 'barista', 'pha cà phê'],
  ['bán hàng', 'sales'],
  ['tư vấn khách hàng', 'customer service'],
  ['reactjs', 'react.js', 'react'],
  ['frontend', 'front end', 'phát triển giao diện web'],
  ['javascript', 'js'],
  ['vue', 'vuejs'],
  ['java'],
  ['phục vụ', 'waiter'],
  ['thu ngân', 'cashier'],
  ['giao hàng', 'shipper'],
  ['html'],
  ['css'],
  ['sql'],
  ['kỹ sư nông nghiệp'],
  ['phụ bếp', 'kitchen assistant'],
  ['kế toán', 'accounting', 'accountant', 'hạch toán', 'lập báo cáo tài chính'],
  ['kiểm toán', 'auditing', 'auditor'],
  ['điều dưỡng', 'chăm sóc người bệnh', 'nursing', 'nurse'],
  [
    'giáo viên tiếng anh',
    'dạy tiếng anh',
    'giảng dạy tiếng anh',
    'english teacher',
    'english teaching',
  ],
  ['thiết kế đồ họa', 'graphic design', 'graphic designer'],
  ['marketing', 'tiếp thị', 'digital marketing'],
  ['vận hành kho', 'quản lý kho', 'thủ kho', 'kiểm kê hàng hóa', 'warehouse management'],
  ['logistics', 'điều phối vận tải', 'điều phối giao nhận'],
  ['hành chính nhân sự', 'quản trị nhân lực', 'human resources'],
  ['điện công nghiệp', 'bảo trì điện', 'industrial electrician'],
  ['cơ khí', 'mechanical engineering', 'mechanical engineer'],
  ['lễ tân', 'receptionist', 'front desk'],
  ['đầu bếp', 'chef'],
  ['phân tích dữ liệu', 'data analysis', 'data analyst'],
  ['phiên dịch tiếng nhật', 'japanese interpreter', 'thông dịch tiếng nhật'],
  ['thiết kế nội thất', 'interior design', 'interior designer'],
];
export const clean = (s) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replaceAll('đ', 'd')
    .replace(/[^a-z0-9+#]+/g, ' ')
    .trim();
const contains = (text, term) => (' ' + text + ' ').includes(' ' + term + ' ');
const concepts = groups.map((g) => g.map(clean));
function identify(text) {
  return concepts.flatMap((terms, i) => (terms.some((t) => contains(text, t)) ? [i] : []));
}
export function distance(p, j) {
  if (j.work_mode === 'remote') return 0;
  if ([p.lat, p.lng, j.lat, j.lng].some((x) => x == null)) return null;
  const r = Math.PI / 180;
  return (
    12742 *
    Math.asin(
      Math.min(
        1,
        Math.sqrt(
          Math.sin(((j.lat - p.lat) * r) / 2) ** 2 +
            Math.cos(j.lat * r) * Math.cos(p.lat * r) * Math.sin(((j.lng - p.lng) * r) / 2) ** 2,
        ),
      ),
    )
  );
}
// Each source is scored separately. Evidence in a long introduction must not
// dilute a strong skill or qualify someone for a required certificate.
const weights = {
  skills: 1,
  cvSkills: 1,
  experience: 0.95,
  education: 0.8,
  bio: 0.8,
  cvText: 0.8,
  headline: 0.85,
  projects: 0.9,
  objective: 0.65,
  activities: 0.8,
  languages: 0.8,
  credentials: 0.8,
  achievements: 0.8,
};
export function rank(profile, job, similarity = null, privateSimilarities = {}) {
  const sections = profile.sections ?? sectionsFrom(profile);
  const results = [];
  for (const [source, value] of Object.entries({
    skills: (profile.skills || []).join(', '),
    ...sections,
  })) {
    if (!value || !weights[source]) continue;
    const sim = source === 'skills' ? similarity : (privateSimilarities[source] ?? null);
    const result = rankSource(profile, job, source, value, sim);
    if (result) results.push({ ...result, source });
  }
  if (!results.length) return null;
  results.sort((a, b) => b.score - a.score);
  const { source, ...top } = results[0];
  return {
    ...top,
    sources: results.filter((r) => r.score >= 50 || r.source === source).map((r) => r.source),
  };
}
function rankSource(profile, job, source, value, similarity) {
  const pref = profile.preferences || {},
    skills = source === 'skills' ? profile.skills.map(clean) : [clean(value)],
    ids = skills.flatMap(identify);
  const text = clean(
    [job.title, job.requirements, job.description, ...(job.required_skills || [])].join(' '),
  );
  const requested = identify(text);
  const km = distance(pref, job);
  if (pref.fields?.length && !pref.fields.includes(job.category_id)) return null;
  if (
    job.work_mode !== 'remote' &&
    ((pref.radius && km != null && km > pref.radius) ||
      (pref.cities?.length && !pref.cities.includes(job.city_id)))
  )
    return null;
  const privateSource = source !== 'skills';
  // For fields containing prose, use the job's phrases as search terms.
  const roleTitle = clean(job.title || '').replace(
    /^(?:tuyen dung |tuyen |nhan vien |chuyen vien |vi tri )+/,
    '',
  );
  const terms = [...(job.required_skills || []).map(clean), roleTitle].filter(
    (term) =>
      term.length >= 3 && !['nhan vien', 'chuyen vien', 'quan ly', 'cong viec'].includes(term),
  );
  const matched = privateSource
    ? terms.filter((term) => contains(skills[0], term))
    : skills.filter((s) => s && contains(text, s) && !/[0-9][ .0-9+-]{7,}/.test(s));
  const pairs = [];
  const parts = requested.map((i) => {
    let best = 0;
    for (const k of ids) {
      const weight =
        i === k
          ? 1
          : k === 0 && [1, 2, 3].includes(i)
            ? 0.92
            : i === 0 && [1, 2, 3].includes(k)
              ? 0.48
              : [7, 9, 10, 15, 16].includes(k) && i === 8
                ? 0.8
                : [5, 6].includes(i) && [5, 6].includes(k)
                  ? 0.7
                  : 0;
      if (weight > best) {
        best = weight;
        if (weight) pairs.push(k === i ? groups[i][0] : groups[k][0] + ' → ' + groups[i][0]);
      }
    }
    return best;
  });
  const dictionary =
    privateSource && matched.length
      ? 1
      : parts.length
        ? parts.reduce((a, b) => a + b, 0) / parts.length
        : matched.length
          ? 1
          : 0;
  const semantic = similarity == null ? null : Math.min(1, Math.max(0, (similarity - 0.74) / 0.18));
  const skill =
    semantic == null ? dictionary : dictionary ? dictionary * 0.6 + semantic * 0.4 : semantic;
  if (
    !skills.length ||
    skill < 0.32 ||
    (!dictionary && requested.length && ids.length) ||
    (!dictionary && similarity < 0.85)
  )
    return null;
  const missing = (job.required_skills || []).filter(
    (s) =>
      ![...(profile.skills || []), profile.sections?.cvSkills, profile.sections?.experience]
        .filter(Boolean)
        .map(clean)
        .some(
          (x) => contains(x, clean(s)) || identify(x).some((i) => identify(clean(s)).includes(i)),
        ),
  );
  if (
    job.required_certificate &&
    !profile.verified_certificates?.some(
      (name) => clean(name) && clean(name) === clean(job.required_certificate),
    )
  )
    missing.push(job.required_certificate);
  const values = [[50, skill * weights[source]]];
  const factors = [];
  function add(k, w, v) {
    values.push([w, v]);
    if (v >= 0.7) factors.push(k);
  }
  if (km != null) add('distance', 20, Math.max(0, 1 - km / (2 * (pref.radius || 30))));
  else if (pref.cities?.length) add('location', 20, 1);
  if (pref.years != null)
    add('experience', 10, Math.min(1, (pref.years + 1) / (job.required_experience + 1)));
  if (pref.min != null && job.salary_max != null)
    add(
      'salary',
      10,
      job.salary_max >= pref.min && (pref.max == null || job.salary_min <= pref.max) ? 1 : 0,
    );
  if (pref.types?.length) add('type', 10, pref.types.includes(job.employment_type) ? 1 : 0);
  const score = Math.min(
    missing.length ? 69 : 100,
    Math.round(
      (100 * values.reduce((a, [w, x]) => a + w * x, 0)) / values.reduce((a, [w]) => a + w, 0),
    ),
  );
  return {
    score,
    km: km == null ? null : +km.toFixed(1),
    factors,
    missing,
    skills: [...new Set([...matched, ...pairs])].slice(0, 5),
    engine: semantic == null ? 'dictionary' : 'e5',
  };
}
export const activeJob =
  "j.status='published' AND NOT j.hidden AND j.due_at>now() AND u.status='active'";
export const visible =
  "l.status='active' AND l.expires_at>now() AND cu.status='active' AND cu.verified_at IS NOT NULL";
export async function match(db, kind, ref, cvDirectory) {
  const profiles = (
    await db.query(
      `SELECT p.user_id,p.skills,p.preferences,p.recommendations,p.match_frequency,p.use_profile_match,p.active_cv_id,cv.archived,
      p.bio,p.experience,p.history,p.education,p.headline,p.projects,p.objective,p.activities,p.languages,p.credentials,p.achievements,ARRAY(SELECT name FROM certificates WHERE user_id=p.user_id AND status='verified' AND (expires IS NULL OR expires>=CURRENT_DATE)) verified_certificates,(${visible}) visible,l.id listing FROM candidate_profiles p LEFT JOIN cvs cv ON cv.id=p.active_cv_id AND cv.user_id=p.user_id JOIN users cu ON cu.id=p.user_id LEFT JOIN talent_listings l ON p.user_id=l.user_id WHERE cu.status='active' AND cu.verified_at IS NOT NULL AND ($2::uuid IS NULL OR EXISTS (SELECT 1 FROM jobs target WHERE target.id=$2 AND target.status='published' AND NOT target.hidden AND target.due_at>now() AND (target.work_mode='remote' OR coalesce(jsonb_array_length(p.preferences->'cities'),0)=0 OR p.preferences->'cities' ? target.city_id::text))) AND (p.recommendations OR (${visible})) AND ($1::uuid IS NULL OR p.user_id=$1) AND ${hasInputs}`,
      [kind === 'profile' ? ref : null, kind === 'job' ? ref : null],
    )
  ).rows;
  if (!profiles.length) {
    await db.query(
      kind === 'job'
        ? 'DELETE FROM match_results WHERE job_id=$1'
        : 'DELETE FROM match_results WHERE user_id=$1',
      [ref],
    );
    return;
  }
  for (const p of profiles) await prepareInputs(db, p, cvDirectory);
  const jobs = (
    await db.query(
      `SELECT j.*,c.owner_id,c.verification FROM jobs j JOIN companies c ON j.company_id=c.id JOIN users u ON c.owner_id=u.id WHERE ${activeJob} AND ($1::uuid IS NULL OR j.id=$1)`,
      [kind === 'job' ? ref : null],
    )
  ).rows;
  await db.query(
    kind === 'job'
      ? 'DELETE FROM match_results WHERE job_id=$1'
      : 'DELETE FROM match_results WHERE user_id=$1',
    [ref],
  );
  const profileVectors = new Map();
  for (const j of jobs) {
    // Keep the same compact job representation across rescans and employer
    // alerts. Full descriptions are examined by the phrase matcher above.
    const jt = [j.title, j.requirements, ...j.required_skills].join(' ');
    let jobVector;
    for (const p of profiles) {
      if (
        j.work_mode !== 'remote' &&
        p.preferences.cities?.length &&
        !p.preferences.cities.includes(j.city_id)
      )
        continue;
      if (p.preferences.fields?.length && !p.preferences.fields.includes(j.category_id)) continue;
      if (
        j.work_mode !== 'remote' &&
        p.preferences.radius &&
        distance(p.preferences, j) > p.preferences.radius
      )
        continue;
      if (jobVector === undefined) jobVector = await encode(db, jt);
      if (jobVector && !profileVectors.has(p.user_id)) {
        const vectors = { skills: await encode(db, p.skills.join(', ')) };
        // Private text is never sent to the shared PostgreSQL embedding cache.
        for (const [source, value] of Object.entries(p.sections))
          vectors[source] = await encode(null, value);
        profileVectors.set(p.user_id, vectors);
      }
      const similarities = {};
      if (jobVector)
        for (const [source, v] of Object.entries(profileVectors.get(p.user_id)))
          if (v) similarities[source] = jobVector.reduce((sum, x, i) => sum + x * v[i], 0);
      const result = rank(
        p.cvOnly ? { ...p, skills: [] } : p,
        j,
        similarities.skills,
        similarities,
      );
      const publicResult = p.visible ? rank({ ...p, sections: {} }, j, similarities.skills) : null;
      if (Math.max(result?.score ?? 0, publicResult?.score ?? 0) < 50) continue;
      await db.query(
        'INSERT INTO match_results(job_id,user_id,score,details,public_details) VALUES($1,$2,$3,$4,$5) ON CONFLICT(job_id,user_id) DO UPDATE SET score=excluded.score,details=excluded.details,public_details=excluded.public_details,created_at=now()',
        [j.id, p.user_id, result?.score ?? 0, result ?? {}, publicResult],
      );
      if (kind === 'job' && p.recommendations && result?.score >= 85)
        await suggest(db, p.user_id, j.id);
      if ((publicResult?.score ?? 0) < 85 || j.verification !== 'verified') continue;
      const key = createHash('sha256')
        .update(
          JSON.stringify([
            j.id,
            p.user_id,
            jt,
            p.skills,
            j.city_id,
            j.salary_min,
            j.salary_max,
            j.required_experience,
            j.required_certificate,
          ]),
        )
        .digest('hex');
      const user = j.owner_id,
        notice = 'talent_match';
      await db.query(
        `WITH n AS (SELECT count(*)>=5 full_day FROM notifications WHERE user_id=$1 AND kind IN ('job_match','talent_match') AND created_at>=date_trunc('day',now()))
 INSERT INTO notifications(user_id,kind,ref,dedup,listing_id)
 SELECT $1,CASE WHEN full_day THEN 'digest' ELSE $2 END,$3,CASE WHEN full_day THEN 'digest-'||current_date ELSE $4 END,
 CASE WHEN NOT full_day THEN $7::uuid END
 FROM n WHERE NOT EXISTS (SELECT FROM blocked_companies WHERE user_id=$5 AND company_id=$6) AND NOT EXISTS(SELECT FROM notifications WHERE user_id=$1 AND dedup=$4) ON CONFLICT DO NOTHING`,
        [user, notice, j.id, key, p.user_id, j.company_id, p.listing],
      );
    }
  }
  if (kind === 'profile') await completeScan(db, profiles[0], jobs.length);
}
