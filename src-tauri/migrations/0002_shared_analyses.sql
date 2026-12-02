-- An analysis may now cover every application at once (the skills ranking), so it no
-- longer has to belong to one. SQLite cannot relax a column in place, so the table is
-- rebuilt. The 'learning' kind, never used, gives way to 'skills'.

CREATE TABLE analyses_new (
  id             INTEGER PRIMARY KEY,
  -- NULL for an analysis across all applications.
  application_id INTEGER REFERENCES applications (id) ON DELETE CASCADE,
  kind           TEXT NOT NULL CHECK (kind IN ('fit_local', 'fit_llm', 'company', 'skills')),
  cv_id          INTEGER REFERENCES documents (id) ON DELETE SET NULL,
  model          TEXT,
  result_json    TEXT NOT NULL,
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

INSERT INTO analyses_new
SELECT id, application_id, kind, cv_id, model, result_json, created_at FROM analyses;

DROP TABLE analyses;
ALTER TABLE analyses_new RENAME TO analyses;

CREATE INDEX analyses_by_application ON analyses (application_id);
