CREATE TABLE IF NOT EXISTS heart_rate_samples (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sample_id TEXT NOT NULL UNIQUE,
  start_at TEXT NOT NULL,
  end_at TEXT NOT NULL,
  bpm REAL NOT NULL,
  source_id TEXT,
  device TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS heart_rate_start_at_idx
  ON heart_rate_samples (start_at);

CREATE INDEX IF NOT EXISTS heart_rate_source_idx
  ON heart_rate_samples (source_id);

CREATE TABLE IF NOT EXISTS sleep_samples (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sample_id TEXT NOT NULL UNIQUE,
  start_at TEXT NOT NULL,
  end_at TEXT NOT NULL,
  stage TEXT NOT NULL,
  source_id TEXT,
  device TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS sleep_start_at_idx
  ON sleep_samples (start_at);

CREATE INDEX IF NOT EXISTS sleep_source_idx
  ON sleep_samples (source_id);
