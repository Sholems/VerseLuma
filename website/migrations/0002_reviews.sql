-- Reviews from churches, shown on the homepage only after they are approved (node reviews.mjs).
CREATE TABLE IF NOT EXISTS reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT '',
  church TEXT NOT NULL,
  country TEXT NOT NULL DEFAULT '',
  rating INTEGER NOT NULL,
  body TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  approved INTEGER NOT NULL DEFAULT 0,
  client_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS reviews_approved ON reviews (approved, created_at);
CREATE INDEX IF NOT EXISTS reviews_client_time ON reviews (client_hash, created_at);
