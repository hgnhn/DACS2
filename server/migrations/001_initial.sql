CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE TABLE users (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text NOT NULL UNIQUE CHECK(email=lower(trim(email))),
 password_hash text NOT NULL, name text NOT NULL, role text NOT NULL CHECK(role IN ('candidate','employer','admin')),
 status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','blocked')), auth_version integer NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE candidate_profiles (user_id uuid PRIMARY KEY REFERENCES users(id), phone text NOT NULL DEFAULT '', bio text NOT NULL DEFAULT '', education text NOT NULL DEFAULT '', experience text NOT NULL DEFAULT '', updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE companies (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid NOT NULL UNIQUE REFERENCES users(id), name text NOT NULL, description text NOT NULL DEFAULT '', website text NOT NULL DEFAULT '', contact_email text NOT NULL DEFAULT '', phone text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE cities (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), code text NOT NULL UNIQUE, name_vi text NOT NULL, name_en text NOT NULL);
CREATE TABLE job_categories (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), code text NOT NULL UNIQUE, name_vi text NOT NULL, name_en text NOT NULL);
CREATE TABLE jobs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), company_id uuid NOT NULL REFERENCES companies(id), title text NOT NULL DEFAULT '', description text NOT NULL DEFAULT '', requirements text NOT NULL DEFAULT '', benefits text NOT NULL DEFAULT '',
 category_id uuid REFERENCES job_categories(id), city_id uuid REFERENCES cities(id), employment_type text CHECK(employment_type IN ('full_time','part_time','internship')), work_mode text CHECK(work_mode IN ('onsite','hybrid','remote')),
 required_experience integer NOT NULL DEFAULT 0 CHECK(required_experience BETWEEN 0 AND 50), salary_min bigint, salary_max bigint,
 address text NOT NULL DEFAULT '', lat double precision, lng double precision, deadline date, due_at timestamptz,
 status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published','closed')), hidden boolean NOT NULL DEFAULT false, hidden_reason text NOT NULL DEFAULT '',
 published_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK((salary_min IS NULL AND salary_max IS NULL) OR (salary_min IS NOT NULL AND salary_max IS NOT NULL AND salary_min>=0 AND salary_max>=salary_min)),
 CHECK((lat IS NULL AND lng IS NULL) OR (lat IS NOT NULL AND lng IS NOT NULL AND lat BETWEEN -90 AND 90 AND lng BETWEEN -180 AND 180)),
 CHECK(status='draft' OR (length(trim(title))>0 AND length(trim(description))>0 AND length(trim(requirements))>0 AND category_id IS NOT NULL AND employment_type IS NOT NULL AND work_mode IS NOT NULL AND deadline IS NOT NULL AND due_at IS NOT NULL AND (work_mode='remote' OR (length(trim(address))>0 AND city_id IS NOT NULL AND lat IS NOT NULL AND lng IS NOT NULL))))
);
CREATE TABLE cvs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users(id), original_name text NOT NULL, stored_name text NOT NULL UNIQUE, size bigint NOT NULL CHECK(size>0 AND size<=5242880), mime_type text NOT NULL DEFAULT 'application/pdf', archived boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE applications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), job_id uuid NOT NULL REFERENCES jobs(id), candidate_id uuid NOT NULL REFERENCES users(id), cv_id uuid NOT NULL REFERENCES cvs(id), cover_letter text NOT NULL DEFAULT '', status text NOT NULL DEFAULT 'submitted' CHECK(status IN ('submitted','reviewing','interview_invited','accepted','rejected','withdrawn')), candidate_snapshot jsonb NOT NULL, job_snapshot jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(candidate_id,job_id));
CREATE TABLE application_events (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), application_id uuid NOT NULL REFERENCES applications(id), actor_id uuid NOT NULL REFERENCES users(id), from_status text, to_status text NOT NULL, note text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE saved_jobs (user_id uuid NOT NULL REFERENCES users(id), job_id uuid NOT NULL REFERENCES jobs(id), created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(user_id,job_id));
CREATE TABLE job_reports (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), reporter_id uuid NOT NULL REFERENCES users(id), job_id uuid NOT NULL REFERENCES jobs(id), reason text NOT NULL, description text NOT NULL DEFAULT '', status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','dismissed','job_hidden')), handled_by uuid REFERENCES users(id), resolution_note text NOT NULL DEFAULT '', handled_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE audit_logs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), actor_id uuid NOT NULL REFERENCES users(id), action text NOT NULL, target_type text NOT NULL, target_id uuid NOT NULL, details jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE sessions (sid varchar PRIMARY KEY, sess json NOT NULL, expire timestamp NOT NULL);
CREATE INDEX sessions_expire_idx ON sessions(expire);
CREATE INDEX jobs_company_idx ON jobs(company_id);
CREATE INDEX jobs_public_idx ON jobs(published_at DESC,id) WHERE status='published' AND hidden=false;
CREATE INDEX jobs_city_idx ON jobs(city_id);
CREATE INDEX jobs_category_idx ON jobs(category_id);
CREATE INDEX jobs_status_idx ON jobs(status,due_at);
CREATE INDEX cvs_user_idx ON cvs(user_id);
CREATE INDEX applications_job_idx ON applications(job_id,status,created_at DESC);
CREATE INDEX applications_candidate_idx ON applications(candidate_id,created_at DESC);
CREATE INDEX applications_cv_idx ON applications(cv_id);
CREATE INDEX application_events_app_idx ON application_events(application_id,created_at,id);
CREATE INDEX application_events_actor_idx ON application_events(actor_id);
CREATE INDEX saved_jobs_job_idx ON saved_jobs(job_id);
CREATE INDEX reports_job_idx ON job_reports(job_id);
CREATE INDEX reports_status_idx ON job_reports(status,created_at DESC);
CREATE INDEX reports_reporter_idx ON job_reports(reporter_id);
CREATE INDEX reports_handler_idx ON job_reports(handled_by);
CREATE INDEX audit_actor_idx ON audit_logs(actor_id,created_at DESC);
