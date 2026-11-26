import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const raw = new DatabaseSync(path.join(DATA_DIR, 'fcd.sqlite'));
raw.exec('PRAGMA journal_mode = WAL;');
raw.exec('PRAGMA foreign_keys = ON;');

// ---------- 基础表 ----------
raw.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  is_admin INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS files (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  zone TEXT NOT NULL CHECK(zone IN ('long','short')),
  original_name TEXT NOT NULL,
  stored_name TEXT NOT NULL,
  size INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY(user_id) REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS idx_files_user_zone ON files(user_id, zone);
CREATE INDEX IF NOT EXISTS idx_files_expiry ON files(expires_at);
CREATE TABLE IF NOT EXISTS shares (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token TEXT UNIQUE NOT NULL,
  user_id INTEGER NOT NULL,
  target_id INTEGER NOT NULL,
  is_folder INTEGER NOT NULL DEFAULT 0,
  password_hash TEXT,
  expires_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_shares_user ON shares(user_id);
CREATE TABLE IF NOT EXISTS activity (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  action TEXT NOT NULL,
  target TEXT,
  meta TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_activity_user ON activity(user_id, id DESC);
`);

// ---------- 增量迁移（幂等） ----------
function columns(table) {
  return raw.prepare(`PRAGMA table_info(${table})`).all().map((r) => r.name);
}
function addColumn(table, name, ddl) {
  if (!columns(table).includes(name)) raw.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${ddl}`);
}

// files：目录树 / 元数据 / 软删除
addColumn('files', 'parent_id', 'INTEGER');            // NULL = 根
addColumn('files', 'is_folder', 'INTEGER DEFAULT 0');
addColumn('files', 'mime', 'TEXT');
addColumn('files', 'kind', 'TEXT');                    // image/video/audio/pdf/doc/text/archive/other
addColumn('files', 'starred', 'INTEGER DEFAULT 0');
addColumn('files', 'deleted_at', 'TEXT');
addColumn('files', 'updated_at', 'TEXT');
addColumn('files', 'rel_path', 'TEXT');
addColumn('files', 'share_count', 'INTEGER DEFAULT 0');
// users：展示名 / 禁用 / 配额
addColumn('users', 'display_name', 'TEXT');
addColumn('users', 'disabled', 'INTEGER DEFAULT 0');
addColumn('users', 'quota_bytes', 'INTEGER');

raw.exec(`
CREATE INDEX IF NOT EXISTS idx_files_parent ON files(user_id, parent_id, deleted_at);
CREATE INDEX IF NOT EXISTS idx_files_name ON files(user_id, original_name);
CREATE INDEX IF NOT EXISTS idx_files_star ON files(user_id, starred);
`);

export default {
  prepare(sql) {
    return raw.prepare(sql);
  },
  exec(sql) {
    raw.exec(sql);
  },
  tx(fn) {
    raw.exec('BEGIN');
    try {
      const out = fn();
      raw.exec('COMMIT');
      return out;
    } catch (e) {
      try { raw.exec('ROLLBACK'); } catch { /* ignore */ }
      throw e;
    }
  },
};
