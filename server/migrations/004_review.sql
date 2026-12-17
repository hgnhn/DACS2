-- Preserve legacy historical snapshots until their retention agreement has been reviewed.
ALTER TABLE applications ADD COLUMN erase_after timestamptz;
CREATE FUNCTION retention_clock() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.status IN ('rejected','withdrawn') THEN NEW.erase_after=now()+interval '1 day'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER application_retention BEFORE UPDATE OF status ON applications FOR EACH ROW EXECUTE FUNCTION retention_clock();

CREATE INDEX open_moderation ON moderation_cases(level,city_id,created_at) WHERE decision IS NULL;
CREATE INDEX listing_filter ON talent_listings(city_id,expires_at) WHERE status='active';
CREATE INDEX invited_listing ON invitations(listing_id,created_at DESC);
CREATE INDEX match_by_job ON match_results(job_id,score DESC);
CREATE INDEX profile_city_filter ON candidate_profiles USING gin ((preferences->'cities'));
CREATE INDEX pending_tasks ON background_tasks(available_at,id) WHERE attempts<5;
-- A change of review tier is logged whether initiated by a person or the clock.
CREATE FUNCTION escalation_notice() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.level<>NEW.level THEN
 INSERT INTO moderation_events(case_id,action,note) VALUES(NEW.id,'route',NEW.level);
 INSERT INTO notifications(user_id,kind,ref)
 SELECT user_id,'escalated',NEW.id FROM admin_assignments a WHERE
 a.level=NEW.level AND (a.level='root' OR a.region=(SELECT region FROM cities WHERE id=NEW.city_id));
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER escalation AFTER UPDATE OF level ON moderation_cases FOR EACH ROW EXECUTE FUNCTION escalation_notice();

-- Hold risky drafts before checkout. Only edits to the material content re-run this rule.
CREATE FUNCTION flag_job() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE ticket uuid;
BEGIN
 IF TG_OP='UPDATE' AND NEW.title=OLD.title AND NEW.description=OLD.description AND NEW.requirements=OLD.requirements AND NEW.city_id IS NOT DISTINCT FROM OLD.city_id AND NEW.work_mode IS NOT DISTINCT FROM OLD.work_mode THEN RETURN NEW; END IF;
 IF NEW.status<>'closed' AND unaccent(lower(NEW.title||' '||NEW.description||' '||NEW.requirements)) ~ '(dat coc truoc|nop phi truoc|chuyen khoan truoc|nop tien giu cho|pay upfront)' THEN
 NEW.hidden=true;
 NEW.hidden_reason='Cần kiểm tra yêu cầu thanh toán trước / Advance payment review';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER job_review BEFORE INSERT OR UPDATE OF title,description,requirements,city_id,work_mode ON jobs FOR EACH ROW EXECUTE FUNCTION flag_job();
CREATE FUNCTION review_ticket() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE ticket uuid;
BEGIN
 IF NEW.hidden AND NEW.hidden_reason LIKE '%Advance payment review' THEN
 INSERT INTO moderation_cases(kind,target_id,city_id) SELECT 'job',NEW.id,CASE WHEN NEW.work_mode='remote' THEN c.city_id ELSE NEW.city_id END FROM companies c WHERE c.id=NEW.company_id
 ON CONFLICT(kind,target_id) WHERE decision IS NULL DO UPDATE SET city_id=excluded.city_id,assigned_to=NULL RETURNING id INTO ticket;
 INSERT INTO moderation_events(case_id,action,note) VALUES(ticket,'risk',NEW.hidden_reason);
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER job_ticket AFTER INSERT OR UPDATE OF title,description,requirements ON jobs FOR EACH ROW EXECUTE FUNCTION review_ticket();
