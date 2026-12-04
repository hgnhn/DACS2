ALTER TABLE candidate_profiles
  ADD COLUMN skills text[] NOT NULL DEFAULT '{}',
  ADD CONSTRAINT candidate_skills_count CHECK (cardinality(skills) <= 10),
  ADD CONSTRAINT candidate_skills_values CHECK (array_position(skills, NULL) IS NULL AND COALESCE(array_ndims(skills), 1) = 1);
