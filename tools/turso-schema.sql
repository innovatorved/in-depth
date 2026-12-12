-- Turso (libSQL) schema for In-Depth Engineering Series optional SSO & cloud progress sync

CREATE TABLE IF NOT EXISTS users (
  sub TEXT PRIMARY KEY,
  email TEXT,
  name TEXT,
  picture TEXT,
  approved INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_login_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS user_progress (
  user_sub TEXT NOT NULL,
  course_id TEXT NOT NULL,
  data_json TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_sub, course_id),
  FOREIGN KEY (user_sub) REFERENCES users(sub) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS user_meta (
  user_sub TEXT PRIMARY KEY,
  last_active_json TEXT,
  extras_json TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_sub) REFERENCES users(sub) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_user_progress_updated ON user_progress(user_sub, updated_at);
