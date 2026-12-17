// Jobs are shared by the public catalogue and the employer ranking. Opt-outs
// belong to one candidate, so apply them only to that candidate's suggestions.
export const eligible = `p.recommendations AND j.status='published' AND NOT j.hidden AND j.due_at>now()
  AND EXISTS (SELECT FROM users owner WHERE owner.id=(SELECT owner_id FROM companies WHERE id=j.company_id) AND owner.status='active')
  AND NOT EXISTS (SELECT FROM blocked_companies b WHERE b.user_id=p.user_id AND b.company_id=j.company_id)
  AND NOT EXISTS (SELECT FROM applications a WHERE a.candidate_id=p.user_id AND a.job_id=j.id)
  AND NOT EXISTS (SELECT FROM dismissed_jobs d WHERE d.user_id=p.user_id AND d.job_id=j.id)`;

export function nextScan(frequency, now = new Date()) {
  // Vietnam is UTC+7 year round. Use UTC methods independent of the host timezone.
  const local = new Date(now.getTime() + 7 * 3600000);
  const hours = frequency === 'frequent' ? [8, 12, 16, 20] : [8];
  const next = hours.find((h) => h > local.getUTCHours()) ?? 32;
  local.setUTCHours(next - 7, 0, 0, 0);
  return local;
}

// A private search can work without publishing any skill tags.
export const hasInputs = `(cardinality(p.skills)>0 OR (p.use_profile_match AND
  (p.active_cv_id IS NOT NULL OR btrim(concat_ws('',p.bio,p.education,p.experience,p.headline,p.projects,p.objective,p.activities,p.languages,p.credentials,p.achievements))<>'' OR jsonb_array_length(p.history)>0)))`;

export async function queueDue(db) {
  await db.query(`INSERT INTO background_tasks(kind,ref)
    SELECT 'profile',p.user_id FROM candidate_profiles p JOIN users u ON u.id=p.user_id
    LEFT JOIN recommendation_runs r ON r.user_id=p.user_id
    WHERE p.recommendations AND ${hasInputs} AND u.status='active' AND u.verified_at IS NOT NULL
      AND (r.next_scan_at IS NULL OR r.next_scan_at<=now())
      AND NOT EXISTS(SELECT FROM background_tasks t WHERE t.kind='profile' AND t.ref=p.user_id)
    ORDER BY r.next_scan_at NULLS FIRST,p.user_id LIMIT 500 ON CONFLICT DO NOTHING`);
}

export async function completeScan(db, profile, count) {
  if (!profile.recommendations) return;
  await db.query(
    `INSERT INTO recommendation_runs(user_id,scanned_at,next_scan_at,jobs_scanned,inputs)
    VALUES($1,now(),$2,$3,$4) ON CONFLICT(user_id) DO UPDATE SET
    scanned_at=excluded.scanned_at,next_scan_at=excluded.next_scan_at,jobs_scanned=excluded.jobs_scanned,inputs=excluded.inputs`,
    [profile.user_id, nextScan(profile.match_frequency), count, profile.inputs],
  );
  await suggest(db, profile.user_id);
}

// A new job gets one immediate alert at 85+. Full scans rotate the best 70+
// openings, preferring unseen ones, then the least recently suggested job.
// Reuse the alert on a reminder, so the inbox never accumulates daily copies.
export async function suggest(db, userId, jobId = null, simulate = false) {
  const result = await db.query(
    `WITH pick AS (
    SELECT j.id,last_alert.dedup
    FROM candidate_profiles p JOIN match_results m ON m.user_id=p.user_id
    JOIN jobs j ON j.id=m.job_id
    LEFT JOIN LATERAL (
      SELECT n.created_at,n.dedup FROM notifications n WHERE n.user_id=p.user_id AND n.kind='job_match' AND n.ref=j.id
      ORDER BY n.created_at DESC LIMIT 1
    ) last_alert ON true
    WHERE p.user_id=$1 AND ${eligible}
      AND ($3::boolean=false OR j.id::text LIKE '10000008-1111-4111-8111-%')
      AND (($2::uuid IS NOT NULL AND j.id=$2 AND m.score>=85 AND last_alert.created_at IS NULL)
        OR ($2::uuid IS NULL AND m.score>=70 AND ($3 OR last_alert.created_at IS NULL OR last_alert.created_at<=now()-interval '24 hours')))
      AND ($3 OR (SELECT count(*) FROM notifications n WHERE n.user_id=p.user_id AND n.kind='job_match'
        AND n.created_at>=date_trunc('day',now(),'Asia/Ho_Chi_Minh'))<5)
    ORDER BY last_alert.created_at ASC NULLS FIRST,m.score DESC,j.published_at DESC,j.id LIMIT 1
  )
  INSERT INTO notifications(user_id,kind,ref,dedup)
  SELECT $1,'job_match',id,coalesce(dedup,'job-match-'||id::text) FROM pick
  ON CONFLICT(user_id,dedup) DO UPDATE SET created_at=now(),read_at=NULL
  WHERE $3 OR notifications.created_at<=now()-interval '24 hours' RETURNING ref`,
    [userId, jobId, simulate],
  );
  return result.rows[0]?.ref ?? null;
}
