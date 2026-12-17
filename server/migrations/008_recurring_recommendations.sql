ALTER TABLE candidate_profiles ADD COLUMN match_frequency text NOT NULL DEFAULT 'daily'
  CHECK (match_frequency IN ('daily','frequent'));

-- Separate from candidate_profiles so completing a scan never queues another profile edit.
CREATE TABLE recommendation_runs (
  user_id uuid PRIMARY KEY REFERENCES candidate_profiles(user_id) ON DELETE CASCADE,
  scanned_at timestamptz NOT NULL,
  next_scan_at timestamptz NOT NULL,
  jobs_scanned integer NOT NULL
);
CREATE INDEX recommendation_due ON recommendation_runs(next_scan_at);
CREATE TABLE dismissed_jobs (
  user_id uuid REFERENCES candidate_profiles(user_id) ON DELETE CASCADE,
  job_id uuid REFERENCES jobs(id) ON DELETE CASCADE,
  dismissed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(user_id,job_id)
);
CREATE INDEX job_alerts ON notifications(user_id,ref,created_at DESC) WHERE kind='job_match';
