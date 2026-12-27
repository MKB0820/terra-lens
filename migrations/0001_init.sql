-- Terra Lens — D1 schema
-- All timestamps are ISO-8601 UTC strings. Booleans are stored as 0/1 integers.

PRAGMA foreign_keys = ON;

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'visitor' CHECK (role IN ('visitor', 'reviewer', 'admin')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Anonymous uploads are attributed to this single visitor identity. It is
-- created here so every photo / collection always has a valid user_id.
INSERT INTO users (id, email, display_name, role)
VALUES ('usr_guest', 'guest@terra-lens.local', '匿名观察者', 'visitor');

CREATE TABLE collections (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  title TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  theme TEXT NOT NULL,
  cover_image_id TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  featured INTEGER NOT NULL DEFAULT 0 CHECK (featured IN (0, 1)),
  featured_order INTEGER CHECK (featured_order IS NULL OR featured_order >= 0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK (featured = 0 OR status = 'approved')
);

CREATE TABLE photos (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  collection_id TEXT REFERENCES collections(id) ON DELETE SET NULL,
  r2_key TEXT,
  image_id TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  species_name TEXT NOT NULL,
  location TEXT NOT NULL,
  shot_at TEXT,
  exif_json TEXT CHECK (exif_json IS NULL OR json_valid(exif_json)),
  width INTEGER CHECK (width IS NULL OR width > 0),
  height INTEGER CHECK (height IS NULL OR height > 0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  review_note TEXT,
  reviewed_by TEXT REFERENCES users(id),
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE review_actions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  target_type TEXT NOT NULL CHECK (target_type IN ('photo', 'collection')),
  target_id TEXT NOT NULL,
  actor_email TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('approve', 'reject')),
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE upload_quota (
  ip_hash TEXT NOT NULL,
  day TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0 CHECK (count >= 0),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (ip_hash, day)
);

-- Required review / admin / public query paths.
CREATE INDEX idx_photos_status ON photos(status);
CREATE INDEX idx_photos_status_created ON photos(status, created_at DESC);
CREATE INDEX idx_photos_collection ON photos(collection_id);
CREATE INDEX idx_photos_user ON photos(user_id);

CREATE INDEX idx_collections_slug ON collections(slug);
CREATE INDEX idx_collections_featured ON collections(featured, status, featured_order);
CREATE INDEX idx_collections_status_created ON collections(status, created_at DESC);
CREATE INDEX idx_collections_user ON collections(user_id);

CREATE INDEX idx_review_actions_target ON review_actions(target_type, target_id, created_at DESC);
CREATE INDEX idx_upload_quota_ip_day ON upload_quota(ip_hash, day);
