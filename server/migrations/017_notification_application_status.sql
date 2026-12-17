ALTER TABLE notifications ADD COLUMN application_status text
  CHECK (application_status IN ('submitted','reviewing','interview_invited','accepted','rejected','withdrawn','hired'));

-- now() is shared by the status event and its notification in the same transaction.
-- Leave unmatched history blank instead of substituting the current application status.
UPDATE notifications n SET application_status = (
  SELECT e.to_status FROM application_events e
  WHERE e.application_id=n.ref AND e.created_at<=n.created_at
    AND (n.kind<>'application' OR e.created_at=n.created_at)
  ORDER BY e.created_at DESC,e.id DESC LIMIT 1
)
WHERE n.kind IN ('application','application_viewed','cv_downloaded')
  AND EXISTS (SELECT 1 FROM applications a WHERE a.id=n.ref AND a.candidate_id=n.user_id);
