-- Dates are ISO strings (YYYY-MM-DD); timestamps are UTC ISO strings.
-- Application status is derived from events and never stored.

CREATE TABLE searches (
  id               INTEGER PRIMARY KEY,
  source           TEXT NOT NULL,
  label            TEXT NOT NULL,
  keywords         TEXT NOT NULL,
  location         TEXT,
  params_json      TEXT,
  interval_minutes INTEGER NOT NULL DEFAULT 60,
  enabled          INTEGER NOT NULL DEFAULT 1,
  last_run_at      TEXT,
  last_ok_at       TEXT,
  last_status      TEXT
);

CREATE TABLE opportunities (
  id            INTEGER PRIMARY KEY,
  source        TEXT NOT NULL,
  external_id   TEXT NOT NULL,
  search_id     INTEGER REFERENCES searches (id) ON DELETE SET NULL,
  company       TEXT,
  title         TEXT NOT NULL,
  location      TEXT,
  url           TEXT,
  posted_at     TEXT,
  description   TEXT,
  status        TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'tracked', 'dismissed')),
  duplicate_of  INTEGER REFERENCES opportunities (id) ON DELETE SET NULL,
  first_seen_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  last_seen_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  UNIQUE (source, external_id)
);

CREATE TABLE documents (
  id             INTEGER PRIMARY KEY,
  kind           TEXT NOT NULL CHECK (kind IN ('jd', 'cv')),
  -- Set for a job description, which is deleted with its application. NULL for a CV.
  application_id INTEGER REFERENCES applications (id) ON DELETE CASCADE,
  title          TEXT NOT NULL,
  text           TEXT NOT NULL,
  source_url     TEXT,
  captured_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  -- CV only: the original file.
  raw            BLOB,
  mime           TEXT
);

CREATE TABLE applications (
  id             INTEGER PRIMARY KEY,
  company        TEXT NOT NULL,
  role           TEXT NOT NULL,
  location       TEXT,
  work_mode      TEXT CHECK (work_mode IN ('onsite', 'hybrid', 'remote')),
  url            TEXT,
  channel        TEXT CHECK (channel IN ('linkedin', 'company_site', 'referral', 'recruiter', 'other')),
  -- Who helped from inside the company; NULL means nobody.
  referral       TEXT,
  cover_letter   INTEGER NOT NULL DEFAULT 0,
  salary_note    TEXT,
  notes          TEXT,
  -- The CV version sent. A CV cannot be deleted while an application points at it.
  cv_id          INTEGER REFERENCES documents (id) ON DELETE RESTRICT,
  opportunity_id INTEGER REFERENCES opportunities (id) ON DELETE SET NULL,
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE events (
  id             INTEGER PRIMARY KEY,
  application_id INTEGER NOT NULL REFERENCES applications (id) ON DELETE CASCADE,
  type           TEXT NOT NULL CHECK (type IN (
                   'applied', 'response', 'screen', 'assessment', 'interview',
                   'offer', 'accepted', 'rejected', 'withdrawn')),
  occurred_on    TEXT NOT NULL,
  label          TEXT,
  notes          TEXT,
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE contacts (
  id             INTEGER PRIMARY KEY,
  company        TEXT NOT NULL,
  application_id INTEGER REFERENCES applications (id) ON DELETE SET NULL,
  name           TEXT NOT NULL,
  role           TEXT,
  url            TEXT,
  notes          TEXT
);

CREATE TABLE analyses (
  id             INTEGER PRIMARY KEY,
  application_id INTEGER NOT NULL REFERENCES applications (id) ON DELETE CASCADE,
  kind           TEXT NOT NULL CHECK (kind IN ('fit_local', 'fit_llm', 'company', 'learning')),
  cv_id          INTEGER REFERENCES documents (id) ON DELETE SET NULL,
  model          TEXT,
  result_json    TEXT NOT NULL,
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

-- Interface preferences only. Consent and network policy are not stored here.
CREATE TABLE settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE INDEX events_by_application ON events (application_id, occurred_on, id);
CREATE INDEX documents_by_application ON documents (application_id);
CREATE INDEX analyses_by_application ON analyses (application_id);
CREATE INDEX opportunities_by_status ON opportunities (status, first_seen_at);
