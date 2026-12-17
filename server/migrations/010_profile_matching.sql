ALTER TABLE candidate_profiles ADD COLUMN use_profile_match boolean NOT NULL DEFAULT false;
ALTER TABLE recommendation_runs ADD COLUMN inputs jsonb NOT NULL DEFAULT '{}';
-- Existing results were scored using listed skills only.
ALTER TABLE match_results ADD COLUMN public_details jsonb;
UPDATE match_results SET public_details=details;

CREATE FUNCTION refresh_selected_cv() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO background_tasks(kind,ref)
  SELECT 'profile',user_id FROM candidate_profiles
    WHERE user_id=NEW.user_id AND active_cv_id=NEW.id AND use_profile_match AND recommendations
  ON CONFLICT(kind,ref) DO UPDATE SET attempts=0,available_at=now();
  RETURN NEW;
END $$;
CREATE TRIGGER recheck_archive AFTER UPDATE OF archived ON cvs
 FOR EACH ROW WHEN (OLD.archived IS DISTINCT FROM NEW.archived)
 EXECUTE FUNCTION refresh_selected_cv();
