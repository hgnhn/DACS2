ALTER TABLE candidate_profiles
  ADD COLUMN headline text NOT NULL DEFAULT '',
  ADD COLUMN location text NOT NULL DEFAULT '',
  ADD COLUMN portfolio text NOT NULL DEFAULT '',
  ADD COLUMN projects text NOT NULL DEFAULT '',
  ADD COLUMN languages text NOT NULL DEFAULT '',
  ADD COLUMN credentials text NOT NULL DEFAULT '',
  ADD COLUMN achievements text NOT NULL DEFAULT '';
