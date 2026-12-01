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
  max_saves INTEGER NOT NULL DEFAULT 0,        -- 0=不限，>0 保存次数上限
  save_count INTEGER NOT NULL DEFAULT 0,        -- 已保存次数
  max_pwd_attempts INTEGER NOT NULL DEFAULT 0,  -- 0=不限，>0 提取码校验次数上限
  pwd_attempts INTEGER NOT NULL DEFAULT 0,       -- 已校验（失败）次数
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
// uploads: rel_path（文件夹上传的大文件带目录）
addColumn('uploads', 'rel_path', 'TEXT');
// v23: uploads 断点 24h 过期时间
addColumn('uploads', 'expires_at', 'TEXT');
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

// ---------- v3：身份组 / 站长 / 上传任务 / 图床 / 公告通知 ----------
addColumn('users', 'tier', 'INTEGER DEFAULT 0');        // 身份组等级 0..10
addColumn('users', 'status', "TEXT DEFAULT 'active'");  // active | pending | deactivated
addColumn('users', 'last_login_at', 'TEXT');
// ---------- v5：头像 / 个性签名 / 基础信息 + 站长消息 ----------
addColumn('users', 'avatar', 'TEXT');                   // /branding/... 或外链
addColumn('users', 'bio', 'TEXT');                       // 个性签名
addColumn('users', 'real_name', 'TEXT');                // 基础信息：姓名
addColumn('users', 'website', 'TEXT');                  // 基础信息：主页
addColumn('invites', 'target_tier', 'INTEGER DEFAULT 0'); // 邀请码权限（注册后身份组 lv0-10）
addColumn('roles', 'trash_days', 'INTEGER NOT NULL DEFAULT 30'); // 回收站保留天数（按身份组）
raw.exec(`
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,        -- 发送者
  to_admin INTEGER NOT NULL DEFAULT 1,
  subject TEXT,
  body TEXT NOT NULL,
  read INTEGER NOT NULL DEFAULT 0,
  reply TEXT,
  reply_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY(user_id) REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS idx_msg_user ON messages(user_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_msg_admin ON messages(to_admin, read, id DESC);
`);
// shares 失效计数列（兼容旧库）
addColumn('shares', 'max_saves', 'INTEGER DEFAULT 0');
addColumn('shares', 'save_count', 'INTEGER DEFAULT 0');
addColumn('shares', 'max_pwd_attempts', 'INTEGER DEFAULT 0');
addColumn('shares', 'pwd_attempts', 'INTEGER DEFAULT 0');
raw.exec(`
CREATE TABLE IF NOT EXISTS roles (
  tier INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  quota_bytes INTEGER NOT NULL,
  short_zone INTEGER NOT NULL DEFAULT 1,
  short_max_ttl INTEGER NOT NULL DEFAULT 1,      -- 天
  max_file_bytes INTEGER NOT NULL,
  upload_speed INTEGER NOT NULL,                -- KB/s，0=不限
  download_speed INTEGER NOT NULL,
  trash_days INTEGER NOT NULL DEFAULT 30,        -- 回收站保留天数（按身份组）
  image_host INTEGER NOT NULL,                  -- 图床配额（个），0=禁用
  share_limit INTEGER NOT NULL,
  can_manage INTEGER NOT NULL DEFAULT 0,
  can_activity INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT
);
CREATE TABLE IF NOT EXISTS invites (
  code TEXT PRIMARY KEY,
  created_by INTEGER,
  target_tier INTEGER NOT NULL DEFAULT 0,
  max_use INTEGER NOT NULL DEFAULT 1,
  used INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS redeem_codes (
  code TEXT PRIMARY KEY,
  target_tier INTEGER NOT NULL,
  max_use INTEGER NOT NULL DEFAULT 1,
  used INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT,
  created_by INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS uploads (
  uid TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  mime TEXT,
  total INTEGER NOT NULL,
  part_size INTEGER NOT NULL,
  parent_id INTEGER,
  zone TEXT NOT NULL DEFAULT 'long',
  ttl TEXT,
  rel_path TEXT,
  expires_at TEXT,
  received INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY(user_id) REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS upload_parts (
  uid TEXT NOT NULL,
  num INTEGER NOT NULL,
  bytes INTEGER NOT NULL,
  PRIMARY KEY(uid, num)
);
CREATE INDEX IF NOT EXISTS idx_upload_parts_uid ON upload_parts(uid);
CREATE TABLE IF NOT EXISTS images (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  file_id INTEGER NOT NULL,
  token TEXT UNIQUE NOT NULL,
  width INTEGER,
  height INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY(user_id) REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS announcements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  body TEXT,
  active_until TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS announcement_dismissed (
  user_id INTEGER NOT NULL,
  announce_id INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, announce_id)
);
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT,
  read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, read, id DESC);
CREATE TABLE IF NOT EXISTS downloads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  file_id INTEGER,
  name TEXT NOT NULL,
  size INTEGER NOT NULL DEFAULT 0,
  kind TEXT,
  from_share INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY(user_id) REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS idx_dl_user ON downloads(user_id, id DESC);
`);

// 站点联系信息默认键（幂等补齐）
const setDefaults = (k, v) => {
  raw.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)').run(k, v);
};
// P1#16: 补索引——分享 token 快查 / 图床 token 快查 / stored_name 唯一
raw.exec(`
CREATE INDEX IF NOT EXISTS idx_shares_token ON shares(token);
CREATE INDEX IF NOT EXISTS idx_images_token ON images(token);
CREATE INDEX IF NOT EXISTS idx_files_stored ON files(stored_name);
CREATE INDEX IF NOT EXISTS idx_files_deleted ON files(user_id, deleted_at);
`);
setDefaults('site_wechat', '');        // 站长微信号（文字）
setDefaults('site_wechat_qr', '');     // 微信二维码 URL（/branding/... 或外链）
setDefaults('site_qq', '');           // QQ 号（文字）
setDefaults('site_qq_qr', '');        // QQ 二维码 URL
setDefaults('site_site_notice', '');   // 登录弹窗文案

// 预置 lv0–lv10 十档身份组（缺档补齐，已有不覆盖）
// 单位：quota 单位 MB，up/dl 单位 KB/s（-1=不限）；img/share 个数（-1=不限，0=禁用）；td=回收站保留天数
// lv0 访客：防刷号，全部 0（禁上传、禁图床、禁分享、禁短存）
const TIERS = [
  { tier: 0,  name: '访客',  quota_mb: 0,    short: 0, ttl: 1,  maxf_mb: 0,    up: 0,     dl: 0,     img: 0,  share: 0,  admin: 0, act: 0, td: 3 },
  { tier: 1,  name: '新人',  quota_mb: 125,  short: 1, ttl: 7,  maxf_mb: 50,   up: 51200, dl: 51200, img: 10, share: 5,  admin: 0, act: 1, td: 7 },
  { tier: 2,  name: '成员',  quota_mb: 526,  short: 1, ttl: 30, maxf_mb: 100,  up: 51200, dl: 51200, img: 20, share: 10, admin: 0, act: 1, td: 14 },
  { tier: 3,  name: '进阶',  quota_mb: 1024, short: 1, ttl: 30, maxf_mb: 256,  up: 51200, dl: 51200, img: 50, share: 20, admin: 0, act: 1, td: 30 },
  { tier: 4,  name: '资深',  quota_mb: 5120, short: 1, ttl: 30, maxf_mb: 512,  up: 51200, dl: 51200, img: 100, share: 40, admin: 0, act: 1, td: 30 },
  { tier: 5,  name: '专家',  quota_mb: 10240, short: 1, ttl: 30, maxf_mb: 1024, up: 51200, dl: 51200, img: 300, share: 80, admin: 0, act: 1, td: 60 },
  { tier: 6,  name: '大师',  quota_mb: 20480, short: 1, ttl: 30, maxf_mb: 2048, up: 51200, dl: 51200, img: 500, share: 150, admin: 0, act: 1, td: 90 },
  { tier: 7,  name: '宗师',  quota_mb: 51200, short: 1, ttl: 30, maxf_mb: 5120, up: 51200, dl: 51200, img: 800, share: 300, admin: 0, act: 1, td: 90 },
  { tier: 8,  name: '尊者',  quota_mb: 102400, short: 1, ttl: 30, maxf_mb: 0, up: -1, dl: -1, img: -1, share: -1, admin: 1, act: 1, td: 180 },
  { tier: 9,  name: '圣者',  quota_mb: 204800, short: 1, ttl: 30, maxf_mb: 0, up: -1, dl: -1, img: -1, share: -1, admin: 1, act: 1, td: 365 },
  { tier: 10, name: '至尊',  quota_mb: 0,    short: 1, ttl: 30, maxf_mb: 0,  up: -1,  dl: -1,  img: -1, share: -1, admin: 1, act: 1, td: 365 },
];
// 新库：INSERT；老库：UPDATE 覆盖到新值
{
  const insRole = raw.prepare(
    'INSERT OR IGNORE INTO roles (tier, name, quota_bytes, short_zone, short_max_ttl, max_file_bytes, upload_speed, download_speed, trash_days, image_host, share_limit, can_manage, can_activity) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)'
  );
  for (const t of TIERS) insRole.run(t.tier, t.name, t.quota_mb * 1048576, t.short, t.ttl, t.maxf_mb * 1048576, t.up < 0 ? -1 : t.up * 1024, t.dl < 0 ? -1 : t.dl * 1024, t.td, t.img, t.share, t.admin, t.act);
}
// 迁移：更新已存在的 roles 到新值（INSERT OR IGNORE 不会覆盖）
{
  const upRole = raw.prepare(
    'UPDATE roles SET name=?, quota_bytes=?, short_zone=?, short_max_ttl=?, max_file_bytes=?, upload_speed=?, download_speed=?, trash_days=?, image_host=?, share_limit=?, can_manage=?, can_activity=? WHERE tier=?'
  );
  for (const t of TIERS) {
    const speed = (kb) => (kb < 0 ? -1 : kb * 1024); // -1=不限；KB/s → 字节/s
    upRole.run(
      t.name,
      t.quota_mb * 1048576,
      t.short,
      t.ttl,
      t.maxf_mb * 1048576,
      speed(t.up),
      speed(t.dl),
      t.td,
      t.img,
      t.share,
      t.admin,
      t.act,
      t.tier
    );
  }
}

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
