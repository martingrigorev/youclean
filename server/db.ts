import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = process.env.SQLITE_DB_PATH
  ? path.resolve(process.env.SQLITE_DB_PATH)
  : path.join(DATA_DIR, 'clean-youtube.db');

export const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'viewer',
    active INTEGER NOT NULL DEFAULT 1,
    last_ack_at INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
  CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

  CREATE TABLE IF NOT EXISTS categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS library_channels (
    channel_id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    handle TEXT NOT NULL DEFAULT '',
    avatar_url TEXT NOT NULL DEFAULT '',
    category_id INTEGER,
    enabled INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL
  );

  CREATE INDEX IF NOT EXISTS idx_library_channels_category ON library_channels(category_id);

  CREATE TABLE IF NOT EXISTS app_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    filter_shorts INTEGER NOT NULL DEFAULT 1,
    hide_live INTEGER NOT NULL DEFAULT 1,
    blocked_keywords TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS seen_videos (
    user_id INTEGER NOT NULL,
    video_id TEXT NOT NULL,
    seen_at INTEGER NOT NULL,
    PRIMARY KEY(user_id, video_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS shorts_cache (
    video_id TEXT PRIMARY KEY,
    is_short INTEGER NOT NULL,
    checked_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS caption_cache (
    video_id TEXT NOT NULL,
    lang TEXT NOT NULL,
    source_lang TEXT NOT NULL DEFAULT 'en',
    track_kind TEXT NOT NULL DEFAULT 'asr',
    cues_json TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY(video_id, lang)
  );

  CREATE TABLE IF NOT EXISTS translated_cues (
    video_id TEXT NOT NULL,
    target_lang TEXT NOT NULL,
    cue_index INTEGER NOT NULL,
    text TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY(video_id, target_lang, cue_index)
  );

  CREATE TABLE IF NOT EXISTS translated_meta (
    video_id TEXT NOT NULL,
    target_lang TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY(video_id, target_lang)
  );

  CREATE TABLE IF NOT EXISTS translated_segments (
    video_id TEXT NOT NULL,
    target_lang TEXT NOT NULL,
    segment_start INTEGER NOT NULL,
    segment_end INTEGER NOT NULL,
    cue_count INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY(video_id, target_lang, segment_start)
  );
`);

// Smoothly migrate existing users table if upgrading from earlier version
const userCols = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
const colNames = new Set(userCols.map((c) => c.name));
if (!colNames.has('role')) {
  db.exec("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'viewer'");
}
if (!colNames.has('active')) {
  db.exec('ALTER TABLE users ADD COLUMN active INTEGER NOT NULL DEFAULT 1');
}
if (!colNames.has('last_ack_at')) {
  db.exec('ALTER TABLE users ADD COLUMN last_ack_at INTEGER NOT NULL DEFAULT 0');
}

// Clear out old per-user example tables so no sample channels remain
db.exec('DROP TABLE IF EXISTS channels; DROP TABLE IF EXISTS watch_later; DROP TABLE IF EXISTS watch_history; DROP TABLE IF EXISTS user_settings;');

// Ensure global settings row exists
db.prepare(
  `INSERT OR IGNORE INTO app_settings (id, filter_shorts, hide_live, blocked_keywords)
   VALUES (1, 1, 1, '')`
).run();

// Seed ONLY the requested categories (zero sample channels!)
const DEFAULT_CATEGORIES = [
  'Технологии',
  'Наука',
  'Техника',
  'DIY',
  'История',
  'Философия',
  'Книги',
];

const catCount = (db.prepare('SELECT COUNT(*) as cnt FROM categories').get() as { cnt: number }).cnt;
if (catCount === 0) {
  const now = Date.now();
  const insertCat = db.prepare(
    'INSERT OR IGNORE INTO categories (name, sort_order, created_at) VALUES (?, ?, ?)'
  );
  const seedTx = db.transaction(() => {
    DEFAULT_CATEGORIES.forEach((name, idx) => {
      insertCat.run(name, idx, now);
    });
  });
  seedTx();
}

export interface DbUser {
  id: number;
  username: string;
  password_hash: string;
  role: string;
  active: number;
  last_ack_at: number;
  created_at: number;
}

export interface DbCategory {
  id: number;
  name: string;
  sort_order: number;
  created_at: number;
}

export interface DbLibraryChannel {
  channel_id: string;
  title: string;
  handle: string;
  avatar_url: string;
  category_id: number | null;
  category_name: string | null;
  enabled: number;
  created_at: number;
}

export interface DbAppSettings {
  filter_shorts: number;
  hide_live: number;
  blocked_keywords: string;
}

export function cleanExpiredSessions(): void {
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(Date.now());
}

cleanExpiredSessions();
setInterval(cleanExpiredSessions, 60 * 60 * 1000).unref();
