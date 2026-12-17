ALTER TABLE jobs ADD COLUMN questions text[] NOT NULL DEFAULT '{}' CHECK (cardinality(questions)<=5);
ALTER TABLE applications ADD COLUMN viewed_at timestamptz, ADD COLUMN downloaded_at timestamptz;
ALTER TABLE applications DROP CONSTRAINT applications_status_check,
 ADD CONSTRAINT applications_status_check CHECK(status IN ('submitted','reviewing','interview_invited','accepted','rejected','withdrawn','hired'));
ALTER TABLE moderation_cases DROP CONSTRAINT moderation_cases_kind_check,
 ADD CONSTRAINT moderation_cases_kind_check CHECK(kind IN ('job','talent','invitation','company','account','certificate'));
CREATE INDEX certificates_valid ON certificates(user_id, expires) WHERE status='verified';
