ALTER TABLE candidate_profiles ADD COLUMN history jsonb NOT NULL DEFAULT '[]' CHECK(jsonb_typeof(history)='array');
-- Invitations and pending verification evidence must not follow a changed company identity.
CREATE FUNCTION protect_company_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.name<>OLD.name AND OLD.verification IN ('pending','verified') THEN
  NEW.verification='none';
  UPDATE moderation_cases SET decision='identity_changed',closed_at=now()
    WHERE kind='company' AND target_id=OLD.id AND decision IS NULL;
  UPDATE invitations SET status='expired' WHERE job_id IN (SELECT id FROM jobs WHERE company_id=OLD.id) AND status='pending';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER company_identity BEFORE UPDATE OF name ON companies FOR EACH ROW EXECUTE FUNCTION protect_company_identity();
