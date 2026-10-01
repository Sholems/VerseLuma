-- Churches that registered on the website.
CREATE TABLE IF NOT EXISTS registrations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  church TEXT NOT NULL,
  contact_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL,
  city TEXT NOT NULL DEFAULT '',
  size TEXT NOT NULL DEFAULT '',
  heard_from TEXT NOT NULL DEFAULT '',
  wants_news INTEGER NOT NULL DEFAULT 0,
  -- A one-way hash of the visitor's address, only to limit repeated sign-ups; it cannot be turned back into the address.
  client_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS registrations_email ON registrations (email);
CREATE INDEX IF NOT EXISTS registrations_client_time ON registrations (client_hash, created_at);
