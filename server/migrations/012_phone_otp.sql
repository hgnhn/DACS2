CREATE TABLE verified_phones (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  phone text NOT NULL,
  demo boolean NOT NULL,
  verified_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE phone_challenges (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target text NOT NULL,
  digest text NOT NULL,
  attempts smallint NOT NULL DEFAULT 0,
  used boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX phone_challenges_user ON phone_challenges(user_id, created_at DESC);
CREATE INDEX phone_challenges_target ON phone_challenges(target, created_at DESC);
CREATE UNIQUE INDEX phone_challenges_pending ON phone_challenges(user_id) WHERE NOT used;
