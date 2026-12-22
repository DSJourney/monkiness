-- A practice interview: the questions, the answers given so far and how they were marked.
-- Kept apart from analyses, which are written once; this is filled in as the user goes.

CREATE TABLE interviews (
  id             INTEGER PRIMARY KEY,
  application_id INTEGER NOT NULL REFERENCES applications (id) ON DELETE CASCADE,
  -- The model that wrote the questions.
  model          TEXT,
  content_json   TEXT NOT NULL,
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE INDEX interviews_by_application ON interviews (application_id);
