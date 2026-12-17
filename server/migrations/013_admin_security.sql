ALTER TABLE admin_assignments
  ADD COLUMN duty text NOT NULL DEFAULT 'lead',
  ADD COLUMN backup boolean NOT NULL DEFAULT false,
  DROP CONSTRAINT admin_assignments_check,
  ADD CONSTRAINT admin_territory CHECK (
    (level IN ('root','national') AND city_id IS NULL AND region IS NULL)
    OR (level='region' AND region IS NOT NULL AND city_id IS NULL)
    OR (level='city' AND city_id IS NOT NULL AND region IS NULL)
  ),
  ADD CONSTRAINT admin_function CHECK (
    (level='root' AND duty='lead' AND NOT backup)
    OR (level='national' AND duty IN ('finance','appeals','verification','moderation'))
    OR (level IN ('city','region') AND duty IN ('lead','moderation','verification'))
  );

CREATE TABLE admin_mfa (
  user_id uuid PRIMARY KEY REFERENCES users ON DELETE CASCADE,
  secret text NOT NULL,
  last_step bigint NOT NULL,
  recovery text[] NOT NULL,
  enrolled_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE admin_invites (
  user_id uuid PRIMARY KEY REFERENCES users ON DELETE CASCADE,
  digest text UNIQUE NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE TABLE finance_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requester uuid NOT NULL REFERENCES users,
  kind text NOT NULL CHECK(kind IN ('pricing','refund')),
  target text NOT NULL, amount int NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewer uuid REFERENCES users CHECK(reviewer <> requester),
  decision text CHECK(decision IN ('approve','reject')),
  decided_at timestamptz
);
CREATE UNIQUE INDEX one_finance_review ON finance_reviews(kind,target) WHERE decision IS NULL;

-- Use the same queue policy for reads, writes, staffing and notifications.
CREATE FUNCTION handles_case(duty text, kind text, appealed boolean) RETURNS boolean
 IMMUTABLE LANGUAGE SQL AS $$
 SELECT CASE WHEN duty='lead' THEN true
             WHEN kind='account' THEN false
             WHEN appealed THEN duty='appeals'
             WHEN kind IN ('company','certificate') THEN duty='verification'
             ELSE duty='moderation' END
$$;
CREATE OR REPLACE FUNCTION escalation_notice() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.level<>NEW.level THEN
 INSERT INTO moderation_events(case_id,action,note) VALUES(NEW.id,'route',NEW.level);
 INSERT INTO notifications(user_id,kind,ref)
 SELECT a.user_id,'escalated',NEW.id FROM admin_assignments a JOIN users u ON u.id=a.user_id
 WHERE u.status='active' AND u.verified_at IS NOT NULL AND
 ((a.level='region' AND NEW.level='region' AND a.region=(SELECT region FROM cities WHERE id=NEW.city_id))
  OR (a.level IN ('root','national') AND NEW.level='root'))
 AND handles_case(a.duty, NEW.kind, EXISTS(SELECT FROM appeals WHERE case_id=NEW.id));
 END IF;
 RETURN NEW;
END $$;
-- Existing administrator sessions predate the second factor.
UPDATE users SET auth_version=auth_version+1 WHERE role='admin';
