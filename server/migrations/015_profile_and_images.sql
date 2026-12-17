ALTER TABLE candidate_profiles
  ADD COLUMN objective text NOT NULL DEFAULT '',
  ADD COLUMN activities text NOT NULL DEFAULT '';

CREATE TABLE company_images (
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('logo','cover','recruiter')),
  version uuid NOT NULL UNIQUE,
  content bytea NOT NULL,
  PRIMARY KEY (company_id,kind)
);
