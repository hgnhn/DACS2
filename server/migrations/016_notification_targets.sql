-- Only the anonymous listing is a destination for a talent match.
ALTER TABLE notifications ADD COLUMN listing_id uuid REFERENCES talent_listings(id) ON DELETE SET NULL;
