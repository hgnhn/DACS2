import { config } from './config.js';
import { pool, transaction } from './db.js';
import { loadEncoder } from './semantic.js';
import { queueDue } from './recommendations.js';
import { match } from './matching.js';
import { dispatch } from './shifts.js';
import { supervise } from './governance.js';
import { setTimeout as wait } from 'node:timers/promises';
export async function maintain(db) {
  await supervise(db);
  await dispatch(db);
  await db.query(
    `UPDATE admin_recoveries SET state='cancelled',challenge=NULL WHERE expires_at<=now() AND state IN ('email','pending','approved')`,
  );
  await queueDue(db);
  // Refresh a score only if its last evaluation predates certificate expiry.
  await db.query(`INSERT INTO background_tasks(kind,ref)
 SELECT DISTINCT 'profile',d.user_id FROM certificates d
 WHERE d.status='verified' AND d.expires<CURRENT_DATE AND EXISTS(
   SELECT FROM match_results m JOIN jobs j ON j.id=m.job_id
   WHERE m.user_id=d.user_id AND m.created_at::date<=d.expires AND j.required_certificate<>'')
 ON CONFLICT DO NOTHING`);
  await db.query(
    "UPDATE talent_listings SET status='expired' WHERE status='active' AND expires_at<=now()",
  );
  await db.query(
    `UPDATE invitations i SET status='expired' FROM jobs j WHERE i.job_id=j.id AND i.status='pending' AND (i.expires_at<=now() OR j.status<>'published' OR j.due_at<=now() OR j.hidden)`,
  );
  await db.query(
    `INSERT INTO notifications(user_id,kind,ref,dedup) SELECT user_id,'expires',id,'expires-'||expires_at::text FROM talent_listings WHERE status='active' AND expires_at<now()+interval '3 days' ON CONFLICT DO NOTHING`,
  );
  await db.query("DELETE FROM phone_challenges WHERE created_at<now()-interval '1 day'");
  await db.query("DELETE FROM verification_requests WHERE created_at<now()-interval '1 day'");
  await db.query(
    `UPDATE applications SET candidate_snapshot='{}',cover_letter='',certificate_ids='{}',cv_id=NULL,purged_at=now() WHERE status IN ('withdrawn','rejected') AND purged_at IS NULL AND erase_after<=now()`,
  );
}
export async function work() {
  let last = 0;
  try {
    await loadEncoder();
  } catch {
    console.warn('Local E5 unavailable. Using skill dictionary.');
  }
  for (;;) {
    let task;
    try {
      if (Date.now() - last > 60000) {
        await maintain(pool);
        last = Date.now();
      }
      await transaction(pool, async (db) => {
        task = (
          await db.query(
            'SELECT * FROM background_tasks WHERE available_at<=now() AND attempts<5 ORDER BY requested DESC,id LIMIT 1 FOR UPDATE SKIP LOCKED',
          )
        ).rows[0];
        if (!task) return;
        await match(db, task.kind, task.ref, config.cvDirectory);
        await db.query('DELETE FROM background_tasks WHERE id=$1', [task.id]);
      });
    } catch (error) {
      console.error('Matching worker', error.code || error.name, error.message);
      if (task)
        await pool.query(
          "UPDATE background_tasks SET attempts=attempts+1,available_at=now()+interval '30 seconds' WHERE id=$1",
          [task.id],
        );
      await wait(3000);
    }
    if (!task) await wait(1500);
  }
}
if (process.send && process.argv[1]?.endsWith('worker.js')) {
  process.on('disconnect', () => process.exit(0));
  await work();
}
