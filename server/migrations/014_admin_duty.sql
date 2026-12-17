CREATE TABLE admin_shifts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES users,
 starts_at timestamptz NOT NULL,
 ends_at timestamptz NOT NULL,
 capacity integer NOT NULL CHECK (capacity BETWEEN 1 AND 100),
 created_by uuid NOT NULL REFERENCES users,
 created_at timestamptz NOT NULL DEFAULT now(),
 cancelled_at timestamptz,
 CHECK(ends_at>starts_at AND ends_at<=starts_at+interval '24 hours')
);
CREATE INDEX shifts_by_person ON admin_shifts(user_id,ends_at) WHERE cancelled_at IS NULL;
CREATE INDEX shifts_by_end ON admin_shifts(ends_at) WHERE cancelled_at IS NULL;
ALTER TABLE moderation_cases ADD COLUMN shift_id uuid REFERENCES admin_shifts;
CREATE INDEX open_by_assignee ON moderation_cases(assigned_to) WHERE decision IS NULL;
CREATE INDEX moderation_history_by_case ON moderation_events(case_id,actor_id);
-- Release an old shift reference on manual, administrative and escalation transitions.
CREATE FUNCTION clear_shift() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.assigned_to IS NULL OR NEW.decision IS NOT NULL THEN NEW.shift_id=NULL; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER detach_shift BEFORE UPDATE OF assigned_to,decision ON moderation_cases
 FOR EACH ROW EXECUTE FUNCTION clear_shift();

ALTER TABLE admin_mfa ADD COLUMN suspended boolean NOT NULL DEFAULT false;
CREATE TABLE admin_recoveries (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES users,
 version int NOT NULL,
 state text NOT NULL CHECK(state IN ('email','pending','approved','used','rejected','cancelled')),
 created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL,
 reviewer uuid REFERENCES users CHECK (reviewer<>user_id),
 reviewed_at timestamptz,
 method text,
 sent_at timestamptz,
 challenge text,
 attempts integer NOT NULL DEFAULT 0,
 sends integer NOT NULL DEFAULT 0,
 demo boolean NOT NULL DEFAULT false
);
CREATE UNIQUE INDEX active_recovery ON admin_recoveries(user_id) WHERE state IN ('email','pending','approved');
CREATE INDEX recovery_queue ON admin_recoveries(state,expires_at);
