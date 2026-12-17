ALTER TABLE candidate_profiles
 ADD COLUMN active_cv_id uuid REFERENCES cvs(id),
 ADD COLUMN resume_template text NOT NULL DEFAULT 'basic' CHECK(resume_template IN ('basic','professional','student')),
 ADD COLUMN portrait bytea CHECK (octet_length(portrait)<=524288),
 ADD COLUMN portrait_version uuid;
