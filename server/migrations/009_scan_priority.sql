ALTER TABLE background_tasks ADD COLUMN requested boolean NOT NULL DEFAULT false;
CREATE INDEX matching_queue_order ON background_tasks (requested DESC, id) WHERE attempts<5;
