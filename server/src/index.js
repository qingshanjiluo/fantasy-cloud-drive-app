import express from 'express';
import multer from 'multer';
import bcrypt from 'bcryptjs';
import { nanoid } from 'nanoid';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import db from './db.js';
import { buildZip } from './zip.js';
import { signToken, requireAuth, requireAdmin } from './middleware/auth.js';
import { startCleanup, lazilyPurgeUser } from './cleanup.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8000);
const STORAGE_DIR = process.env.STORAGE_DIR || path.resolve(process.cwd(), '..', 'storage');
const DEFAULT_QUOTA = Number(process.env.QUOTA_GB || 20) * 1024 * 1024 * 1024;
const TRASH_DAYS = Number(process.env.TRASH_DAYS || 30);
fs.mkdirSync(STORAGE_DIR, { recursive: true });

// ---------- 小工具 ----------
const normEmail = (v) => String(v || '').trim().toLowerCase();
const nowIso = () => new Date().toISOString().replace('T', ' ').slice(0, 19);
const safeName = (n) => String(n || 'file').replace(/[\\/<>:"|?*\x00-\x1f]/g, '_').slice(0, 200) || 'file';
const like = (s) => `%${String(s).replace(/[%_]/g, (m) => '\\' + m)}%`;

const MIME_KIND = [
  [/^image\//, 'image'],
  [/^video\//, 'video'],
  [/^audio\//, 'audio'],
  [/^application\/pdf/, 'pdf'],
  [/(zip|rar|7z|tar|gzip|x-bzip)/, 'archive'],
  [/(msword|officedocument|rtf|epub)/, 'doc'],
  [/^text\/|json|xml|javascript|x-sh/, 'text'],
];
function kindOf(mime, name) {
  for (const [re, kind] of MIME_KIND) if (re.test(mime || '')) return kind;
  const ext = path.extname(name || '').toLowerCase();
  if (/^\.(png|jpe?g|gif|webp|svg|bmp|avif|ico)$/.test(ext)) return 'image';
  if (/^\.(mp4|mov|mkv|webm|avi)$/.test(ext)) return 'video';
  if (/^\.(mp3|wav|flac|aac|m4a|ogg)$/.test(ext)) return 'audio';
  if (/^\.(pdf)$/.test(ext)) return 'pdf';
  if (/^\.(zip|rar|7z|tar|gz)$/.test(ext)) return 'archive';
  if (/^\.(docx?|xlsx?|pptx?|rtf|epub)$/.test(ext)) return 'doc';
  if (/^\.(txt|md|json|js|jsx|ts|tsx|css|html|py|go|rs|java|c|cpp|yml|yaml|log|csv)$/.test(ext)) return 'text';
  return 'other';
}

function logActivity(userId, action, target, meta) {
  try {
    db.prepare('INSERT INTO activity (user_id, action, target, meta) VALUES (?,?,?,?)').run(
      userId, action, target ? String(target).slice(0, 200) : null, meta ? JSON.stringify(meta).slice(0, 500) : null
    );
    db.prepare('DELETE FROM activity WHERE user_id=? AND id NOT IN (SELECT id FROM activity WHERE user_id=? ORDER BY id DESC LIMIT 200)').run(userId, userId);
  } catch { /* 日志失败不影响主流程 */ }
}

function userQuota(user) {
  if (user.quota_bytes) return Number(user.quota_bytes);
  return DEFAULT_QUOTA;
}
function usedBytes(userId) {
  const r = db.prepare('SELECT COALESCE(SUM(size),0) s FROM files WHERE user_id=? AND is_folder=0 AND deleted_at IS NULL').get(userId);
  return Number(r?.s || 0);
}

// ---------- 管理员引导（幂等） ----------
function bootstrapAdmin() {
  const email = normEmail(process.env.ADMIN_EMAIL || 'admin@fcd.local');
  const password = process.env.ADMIN_PASSWORD || 'Fcd@FirstRun-2026';
  const existing = db.prepare('SELECT * FROM users WHERE lower(email)=?').get(email);
  if (!existing) {
    db.prepare('INSERT INTO users (email, password_hash, is_admin, display_name, quota_bytes) VALUES (?,?,1,?,?)').run(
      email, bcrypt.hashSync(password, 10), '管理员', DEFAULT_QUOTA
    );
    console.log(`[boot] 已初始化超级管理员 ${email}`);
    return;
  }
  if (existing.email !== email) db.prepare('UPDATE users SET email=? WHERE id=?').run(email, existing.id);
  if (!bcrypt.compareSync(password, existing.password_hash)) {
    db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(bcrypt.hashSync(password, 10), existing.id);
    console.log('[boot] 已按 ADMIN_PASSWORD 重置管理员密码');
  }
}
bootstrapAdmin();

// ---------- app ----------
const app = express();
app.disable('x-powered-by');
const CORS_ORIGIN = process.env.CORS_ORIGIN || '';
if (CORS_ORIGIN) {
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', CORS_ORIGIN.includes('*') ? origin : CORS_ORIGIN);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,PUT,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    }
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });
}
app.use(express.json({ type: ['application/json', 'text/plain'], limit: '2mb' }));

// 统一鉴权 + 禁用校验
const auth = (req, res, next) => requireAuth(req, res, () => {
  const u = db.prepare('SELECT id, disabled FROM users WHERE id=?').get(req.user.sub);
  if (!u) return res.status(401).json({ error: '账号不存在' });
  if (u.disabled) return res.status(403).json({ error: '账号已停用' });
  next();
});
const admin = (req, res, next) => auth(req, res, () => requireAdmin(req, res, next));

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// ---------- 鉴权 ----------
app.post('/api/auth/login', wrap((req, res) => {
  const { email, password } = req.body || {};
  const user = db.prepare('SELECT * FROM users WHERE lower(email)=?').get(normEmail(email));
  if (!user || !bcrypt.compareSync(String(password || ''), user.password_hash)) {
    return res.status(401).json({ error: '账号或密码错误' });
  }
  if (user.disabled) return res.status(403).json({ error: '账号已停用，请联系管理员' });
  logActivity(user.id, 'login', user.email);
  res.json({
    token: signToken(user),
    user: { id: user.id, email: user.email, display_name: user.display_name, is_admin: !!user.is_admin, quota_bytes: userQuota(user) },
  });
}));

app.get('/api/auth/me', auth, wrap((req, res) => {
  const u = db.prepare('SELECT id, email, display_name, is_admin, quota_bytes, created_at FROM users WHERE id=?').get(req.user.sub);
  res.json({ user: { ...u, is_admin: !!u.is_admin, quota_bytes: userQuota(u) } });
}));

app.patch('/api/auth/profile', auth, wrap((req, res) => {
  const { display_name, password, old_password } = req.body || {};
  const me = db.prepare('SELECT * FROM users WHERE id=?').get(req.user.sub);
  if (password) {
    if (!bcrypt.compareSync(String(old_password || ''), me.password_hash)) {
      return res.status(400).json({ error: '原密码不正确' });
    }
    if (String(password).length < 6) return res.status(400).json({ error: '新密码至少 6 位' });
    db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(bcrypt.hashSync(String(password), 10), me.id);
    logActivity(me.id, 'password_change', me.email);
  }
  if (display_name !== undefined) {
    db.prepare('UPDATE users SET display_name=? WHERE id=?').run(String(display_name).slice(0, 40), me.id);
  }
  const u = db.prepare('SELECT id, email, display_name, is_admin, quota_bytes FROM users WHERE id=?').get(me.id);
  res.json({ user: { ...u, is_admin: !!u.is_admin, quota_bytes: userQuota(u) } });
}));

// ---------- 统计 ----------
app.get('/api/stats', auth, wrap((req, res) => {
  lazilyPurgeUser(req.user.sub);
  const uid = req.user.sub;
  const q = (sql, ...p) => db.prepare(sql).get(uid, ...p) || {};
  const files = q("SELECT COUNT(*) c, COALESCE(SUM(size),0) s FROM files WHERE user_id=? AND is_folder=0 AND deleted_at IS NULL");
  const folders = q('SELECT COUNT(*) c FROM files WHERE user_id=? AND is_folder=1 AND deleted_at IS NULL');
  const trash = q('SELECT COUNT(*) c, COALESCE(SUM(size),0) s FROM files WHERE user_id=? AND deleted_at IS NOT NULL');
  const starred = q('SELECT COUNT(*) c FROM files WHERE user_id=? AND starred=1 AND deleted_at IS NULL');
  const byKind = db.prepare(
    "SELECT COALESCE(kind,'other') k, COUNT(*) c, COALESCE(SUM(size),0) s FROM files WHERE user_id=? AND is_folder=0 AND deleted_at IS NULL GROUP BY k"
  ).all(uid);
  const me = db.prepare('SELECT quota_bytes FROM users WHERE id=?').get(uid);
  const quota = userQuota(me);
  res.json({
    files: files.c, folders: folders.c, bytes: files.s, quota,
    used_pct: quota ? Math.min(100, Math.round((files.s / quota) * 1000) / 10) : 0,
    trash: trash.c, trash_bytes: trash.s, starred: starred.c, by_kind: byKind,
  });
}));

// ---------- 上传 ----------
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: Number(process.env.MAX_UPLOAD_MB || 2048) * 1024 * 1024, files: 50 },
});

const TTL_MAP = { '1h': '+1 hours', '1d': '+1 days', '7d': '+7 days', '30d': '+30 days' };

function ensureFolderPath(userId, parts, zone) {
  let parent = null;
  for (const raw of parts) {
    const name = safeName(raw);
    if (!name || name === '.') continue;
    const found = db.prepare(
      'SELECT id FROM files WHERE user_id=? AND is_folder=1 AND deleted_at IS NULL AND original_name=? AND ' +
      (parent === null ? 'parent_id IS NULL' : 'parent_id=?')
    ).get(...(parent === null ? [userId, name] : [userId, name, parent]));
    if (found) { parent = found.id; continue; }
    const r = db.prepare(
      'INSERT INTO files (user_id, zone, original_name, stored_name, size, parent_id, is_folder, kind, created_at, updated_at) VALUES (?,?,?,?,0,?,1,?,?,?)'
    ).run(userId, zone, name, '', parent, 'folder', nowIso(), nowIso());
    parent = Number(r.lastInsertRowid);
  }
  return parent;
}

app.post('/api/files', auth, upload.array('files', 50), wrap((req, res) => {
  lazilyPurgeUser(req.user.sub);
  const uid = req.user.sub;
  const zone = req.body.zone === 'short' ? 'short' : 'long';
  const ttl = req.body.ttl;
  const files = req.files || [];
  if (!files.length) return res.status(400).json({ error: '没有收到文件' });

  const parentRaw = req.body.parent_id;
  let parent = parentRaw === '' || parentRaw === 'null' || parentRaw === undefined ? null : Number(parentRaw);
  if (parent !== null) {
    const p = db.prepare('SELECT id FROM files WHERE id=? AND user_id=? AND is_folder=1 AND deleted_at IS NULL').get(parent, uid);
    if (!p) return res.status(400).json({ error: '目标目录不存在' });
  }
  // 文件夹上传：paths[] 与 files[] 对齐，形如 "photos/2024/a.jpg"
  let paths = [];
  if (req.body.paths) {
    try { paths = JSON.parse(req.body.paths); } catch { paths = []; }
  }

  const expiresAt = zone === 'short' && TTL_MAP[ttl]
    ? db.prepare("SELECT datetime('now', ?) t").get(TTL_MAP[ttl]).t
    : null;

  const me = db.prepare('SELECT quota_bytes FROM users WHERE id=?').get(uid);
  const quota = userQuota(me);
  const used = usedBytes(uid);
  const incoming = files.reduce((s, f) => s + f.size, 0);
  if (used + incoming > quota) {
    return res.status(413).json({ error: `存储空间不足（剩余 ${((quota - used) / 1048576).toFixed(1)} MB）` });
  }

  const insert = db.prepare(
    `INSERT INTO files (user_id, zone, original_name, stored_name, size, expires_at, parent_id, is_folder, mime, kind, created_at, updated_at, rel_path)
     VALUES (?,?,?,?,?,?,?,0,?,?,?,?,?)`
  );
  const ids = [];
  files.forEach((f, i) => {
    const rel = paths[i] ? String(paths[i]) : f.originalname;
    const norm = rel.replace(/\\/g, '/');
    const dirParts = norm.split('/').slice(0, -1);
    const targetParent = dirParts.length ? ensureFolderPath(uid, dirParts, zone) : parent;
    const cleanName = safeName(f.originalname);
    const stored = `${nanoid(16)}-${cleanName}`;
    fs.writeFileSync(path.join(STORAGE_DIR, stored), f.buffer);
    const mime = f.mimetype || 'application/octet-stream';
    const r = insert.run(uid, zone, cleanName, stored, f.size, expiresAt, targetParent, mime, kindOf(mime, cleanName), nowIso(), nowIso(), norm);
    ids.push(Number(r.lastInsertRowid));
  });
  logActivity(uid, 'upload', `${files.length} 个文件`, { zone });
  const rows = ids.map((id) => db.prepare('SELECT * FROM files WHERE id=?').get(id));
  res.json(rows);
}));

// ---------- 列表 / 搜索 ----------
app.get('/api/files', auth, wrap((req, res) => {
  const purged = lazilyPurgeUser(req.user.sub);
  if (purged) console.log(`[lazy] 清理到期文件 ${purged} 个`);
  const uid = req.user.sub;
  const { q, zone, type, starred, trash, parent, sort = 'created_at', dir = 'desc' } = req.query;
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(200, Math.max(1, Number(req.query.limit || 100)));

  const where = ['user_id = ?'];
  const args = [uid];
  where.push(trash === '1' ? 'deleted_at IS NOT NULL' : 'deleted_at IS NULL');

  // 收藏视图跨目录汇总：starred=1 时不默认限制 root（否则移动过目录的收藏项会消失）
  if (trash !== '1' && starred !== '1') {
    if (parent === undefined || parent === '' || parent === 'root') where.push('parent_id IS NULL');
    else if (parent !== 'all') { where.push('parent_id = ?'); args.push(Number(parent)); }
  }
  if (zone === 'long' || zone === 'short') { where.push('zone = ?'); args.push(zone); }
  if (type && type !== 'all') { where.push("COALESCE(kind,'other') = ?"); args.push(type); }
  if (starred === '1') where.push('starred = 1');
  if (q) { where.push("original_name LIKE ? ESCAPE '\\'"); args.push(like(q)); }

  const sortable = { name: 'original_name', size: 'size', created_at: 'created_at', updated_at: 'updated_at', kind: 'kind' };
  const orderBy = sortable[sort] || 'created_at';
  const direction = String(dir).toLowerCase() === 'asc' ? 'ASC' : 'DESC';

  const sql = `SELECT * FROM files WHERE ${where.join(' AND ')}
    ORDER BY is_folder DESC, ${orderBy} ${direction} LIMIT ? OFFSET ?`;
  const rows = db.prepare(sql).all(...args, limit, (page - 1) * limit);
  const total = db.prepare(`SELECT COUNT(*) c FROM files WHERE ${where.join(' AND ')}`).get(...args).c;

  // 面包屑
  const crumbs = [];
  if (parent && parent !== 'all' && parent !== 'root' && trash !== '1') {
    let cur = db.prepare('SELECT id, original_name, parent_id FROM files WHERE id=? AND user_id=?').get(Number(parent), uid);
    const guard = new Set();
    while (cur && !guard.has(cur.id)) {
      guard.add(cur.id);
      crumbs.unshift({ id: cur.id, name: cur.original_name });
      cur = cur.parent_id ? db.prepare('SELECT id, original_name, parent_id FROM files WHERE id=? AND user_id=?').get(cur.parent_id, uid) : null;
    }
  }

  res.json({ items: rows, total, page, limit, crumbs });
}));

// ---------- 单条操作 ----------
function getOwned(uid, id) {
  return db.prepare('SELECT * FROM files WHERE id=? AND user_id=?').get(Number(id), uid);
}

app.patch('/api/files/:id', auth, wrap((req, res) => {
  const uid = req.user.sub;
  const row = getOwned(uid, req.params.id);
  if (!row) return res.status(404).json({ error: '文件不存在' });
  const { name, parent_id, starred, extend_ttl } = req.body || {};

  if (name !== undefined) {
    const clean = safeName(name);
    if (!clean) return res.status(400).json({ error: '名称不能为空' });
    const dup = db.prepare(
      'SELECT id FROM files WHERE user_id=? AND original_name=? AND deleted_at IS NULL AND ' +
      (row.parent_id === null ? 'parent_id IS NULL' : 'parent_id=?') + ' AND id<>?'
    ).get(...(row.parent_id === null ? [uid, clean, row.id] : [uid, clean, row.parent_id, row.id]));
    if (dup) return res.status(409).json({ error: '同级已存在同名项' });
    db.prepare('UPDATE files SET original_name=?, updated_at=? WHERE id=?').run(clean, nowIso(), row.id);
  }
  if (parent_id !== undefined) {
    const target = parent_id === null || parent_id === '' ? null : Number(parent_id);
    if (target === row.id) return res.status(400).json({ error: '不能移动到自身' });
    // 防止移动到自己的子目录
    let cur = target;
    while (cur) {
      const p = db.prepare('SELECT id, parent_id FROM files WHERE id=? AND user_id=?').get(cur, uid);
      if (!p) return res.status(400).json({ error: '目标目录不存在' });
      if (p.id === row.id) return res.status(400).json({ error: '不能移动到子目录' });
      cur = p.parent_id;
    }
    db.prepare('UPDATE files SET parent_id=?, updated_at=? WHERE id=?').run(target, nowIso(), row.id);
  }
  if (starred !== undefined) {
    db.prepare('UPDATE files SET starred=? WHERE id=?').run(starred ? 1 : 0, row.id);
  }
  if (extend_ttl) {
    const add = TTL_MAP[extend_ttl];
    if (!add) return res.status(400).json({ error: '不支持的续期时长' });
    db.prepare("UPDATE files SET expires_at=datetime(COALESCE(expires_at, 'now'), ?), zone='short' WHERE id=?").run(add, row.id);
  }
  res.json(db.prepare('SELECT * FROM files WHERE id=?').get(row.id));
}));

function collectSubtree(uid, rootId) {
  const out = [rootId];
  const stack = [rootId];
  while (stack.length) {
    const cur = stack.pop();
    const kids = db.prepare('SELECT id FROM files WHERE user_id=? AND parent_id=? AND deleted_at IS NULL').all(uid, cur);
    for (const k of kids) { out.push(k.id); stack.push(k.id); }
  }
  return out;
}

function hardDelete(uid, ids) {
  let freed = 0;
  for (const id of ids) {
    const f = db.prepare('SELECT * FROM files WHERE id=? AND user_id=?').get(id, uid);
    if (!f) continue;
    if (!f.is_folder && f.stored_name) {
      try { fs.unlinkSync(path.join(STORAGE_DIR, f.stored_name)); } catch { /* 已不存在 */ }
      freed += f.size || 0;
    }
    db.prepare('DELETE FROM shares WHERE target_id=? AND user_id=?').run(id, uid);
    db.prepare('DELETE FROM files WHERE id=?').run(id);
  }
  return freed;
}

app.delete('/api/files/:id', auth, wrap((req, res) => {
  const uid = req.user.sub;
  const row = getOwned(uid, req.params.id);
  if (!row) return res.status(404).json({ error: '文件不存在' });
  const ids = row.is_folder ? collectSubtree(uid, row.id) : [row.id];
  if (req.query.hard === '1') {
    hardDelete(uid, ids);
    logActivity(uid, 'purge', row.original_name);
  } else {
    const ts = nowIso();
    for (const id of ids) db.prepare('UPDATE files SET deleted_at=? WHERE id=?').run(ts, id);
    logActivity(uid, 'trash', row.original_name, { count: ids.length });
  }
  res.json({ ok: true, count: ids.length });
}));

app.post('/api/files/batch', auth, wrap((req, res) => {
  const uid = req.user.sub;
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(Number).filter(Boolean) : [];
  const op = req.body?.op;
  if (!ids.length) return res.status(400).json({ error: '未选择条目' });
  const rows = ids.map((id) => getOwned(uid, id)).filter(Boolean);
  if (!rows.length) return res.status(404).json({ error: '条目不存在' });

  if (op === 'delete' || op === 'restore' || op === 'purge') {
    const all = new Set();
    for (const r of rows) (r.is_folder ? collectSubtree(uid, r.id) : [r.id]).forEach((x) => all.add(x));
    const list = [...all];
    if (op === 'delete') {
      const ts = nowIso();
      for (const id of list) db.prepare('UPDATE files SET deleted_at=? WHERE id=?').run(ts, id);
    } else if (op === 'restore') {
      for (const id of list) db.prepare('UPDATE files SET deleted_at=NULL WHERE id=?').run(id);
    } else {
      hardDelete(uid, list);
    }
    logActivity(uid, op, `${rows.length} 项`, { count: list.length });
    return res.json({ ok: true, count: list.length });
  }

  if (op === 'move') {
    const target = req.body.parent_id === null || req.body.parent_id === '' ? null : Number(req.body.parent_id);
    for (const r of rows) {
      if (target === r.id) return res.status(400).json({ error: '不能移动到自身' });
      let cur = target;
      while (cur) {
        const p = db.prepare('SELECT id, parent_id FROM files WHERE id=? AND user_id=?').get(cur, uid);
        if (p && p.id === r.id) return res.status(400).json({ error: '不能移动到子目录' });
        cur = p ? p.parent_id : null;
      }
      db.prepare('UPDATE files SET parent_id=?, updated_at=? WHERE id=?').run(target, nowIso(), r.id);
    }
    logActivity(uid, 'move', `${rows.length} 项`);
    return res.json({ ok: true, count: rows.length });
  }

  if (op === 'star' || op === 'unstar') {
    const v = op === 'star' ? 1 : 0;
    for (const r of rows) db.prepare('UPDATE files SET starred=? WHERE id=?').run(v, r.id);
    return res.json({ ok: true, count: rows.length });
  }

  res.status(400).json({ error: '未知操作' });
}));

// ---------- 下载 / 预览 ----------
app.get('/api/files/:id/download', auth, wrap((req, res) => {
  const row = getOwned(req.user.sub, req.params.id);
  if (!row || row.is_folder) return res.status(404).json({ error: '文件不存在' });
  const abs = path.join(STORAGE_DIR, row.stored_name);
  if (!fs.existsSync(abs)) return res.status(410).json({ error: '实体文件已丢失' });
  if (req.query.inline === '1') {
    res.setHeader('Content-Type', row.mime || 'application/octet-stream');
    res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(row.original_name)}`);
    return res.sendFile(abs);
  }
  res.download(abs, row.original_name);
}));

// 打包下载：?ids=1,2,3 或 ?parent=ID（整目录递归）
app.get('/api/zip', auth, wrap((req, res) => {
  const uid = req.user.sub;
  let roots = [];
  if (req.query.ids) roots = String(req.query.ids).split(',').map(Number).filter(Boolean);
  else if (req.query.parent) {
    const p = Number(req.query.parent);
    roots = db.prepare('SELECT id FROM files WHERE user_id=? AND parent_id=? AND deleted_at IS NULL').all(uid, p).map((r) => r.id);
  }
  if (!roots.length) return res.status(400).json({ error: '没有可打包的内容' });

  // 递归收集，记录相对路径
  const entries = [];
  const walk = (id, prefix) => {
    const f = db.prepare('SELECT * FROM files WHERE id=? AND user_id=? AND deleted_at IS NULL').get(id, uid);
    if (!f) return;
    const name = prefix ? `${prefix}/${f.original_name}` : f.original_name;
    if (f.is_folder) {
      const kids = db.prepare('SELECT id FROM files WHERE user_id=? AND parent_id=? AND deleted_at IS NULL').all(uid, f.id);
      if (!kids.length) { entries.push({ name: `${name}/.keep`, data: Buffer.alloc(0) }); return; }
      for (const k of kids) walk(k.id, name);
    } else {
      const abs = path.join(STORAGE_DIR, f.stored_name);
      if (fs.existsSync(abs)) entries.push({ name, data: fs.readFileSync(abs) });
    }
  };
  for (const id of roots) walk(id, '');
  if (!entries.length) return res.status(404).json({ error: '内容为空' });

  const buf = buildZip(entries);
  logActivity(uid, 'zip', `${entries.length} 个文件`);
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="fcd-${Date.now()}.zip"`);
  res.send(buf);
}));

// ---------- 目录 ----------
app.post('/api/folders', auth, wrap((req, res) => {
  const uid = req.user.sub;
  const { name, parent_id, zone = 'long', ttl } = req.body || {};
  const clean = safeName(name);
  if (!clean) return res.status(400).json({ error: '目录名不能为空' });
  const parent = parent_id === null || parent_id === '' || parent_id === undefined ? null : Number(parent_id);
  if (parent !== null) {
    const p = db.prepare('SELECT id FROM files WHERE id=? AND user_id=? AND is_folder=1 AND deleted_at IS NULL').get(parent, uid);
    if (!p) return res.status(400).json({ error: '父目录不存在' });
  }
  const dup = db.prepare(
    'SELECT id FROM files WHERE user_id=? AND is_folder=1 AND original_name=? AND deleted_at IS NULL AND ' +
    (parent === null ? 'parent_id IS NULL' : 'parent_id=?')
  ).get(...(parent === null ? [uid, clean] : [uid, clean, parent]));
  if (dup) return res.status(409).json({ error: '同级已存在同名目录' });
  const expiresAt = ttl && TTL_MAP[ttl] ? db.prepare("SELECT datetime('now', ?) t").get(TTL_MAP[ttl]).t : null;
  const r = db.prepare(
    'INSERT INTO files (user_id, zone, original_name, stored_name, size, expires_at, parent_id, is_folder, kind, created_at, updated_at) VALUES (?,?,?,?,0,?,?,1,?,?,?)'
  ).run(uid, zone === 'short' ? 'short' : 'long', clean, '', expiresAt, parent, 'folder', nowIso(), nowIso());
  logActivity(uid, 'mkdir', clean);
  res.json(db.prepare('SELECT * FROM files WHERE id=?').get(Number(r.lastInsertRowid)));
}));

app.get('/api/folders/tree', auth, wrap((req, res) => {
  const rows = db.prepare(
    "SELECT id, original_name, parent_id FROM files WHERE user_id=? AND is_folder=1 AND deleted_at IS NULL ORDER BY original_name"
  ).all(req.user.sub);
  res.json({ items: rows });
}));

// ---------- 分享 ----------
app.post('/api/shares', auth, wrap((req, res) => {
  const uid = req.user.sub;
  const { target_id, expires_hours, password } = req.body || {};
  const row = getOwned(uid, target_id);
  if (!row) return res.status(404).json({ error: '目标不存在' });
  const token = nanoid(14);
  const expiresAt = expires_hours ? db.prepare("SELECT datetime('now', ?) t").get(`+${Number(expires_hours)} hours`).t : null;
  db.prepare('INSERT INTO shares (token, user_id, target_id, is_folder, password_hash, expires_at) VALUES (?,?,?,?,?,?)').run(
    token, uid, row.id, row.is_folder ? 1 : 0, password ? bcrypt.hashSync(String(password), 8) : null, expiresAt
  );
  db.prepare('UPDATE files SET share_count = COALESCE(share_count,0)+1 WHERE id=?').run(row.id);
  logActivity(uid, 'share', row.original_name);
  res.json({ token, url: `/s/${token}`, expires_at: expiresAt, has_password: !!password });
}));

app.get('/api/shares', auth, wrap((req, res) => {
  const rows = db.prepare(
    `SELECT s.*, f.original_name, f.size, f.kind, f.is_folder FROM shares s
     LEFT JOIN files f ON f.id = s.target_id WHERE s.user_id=? ORDER BY s.id DESC`
  ).all(req.user.sub);
  res.json({ items: rows.map((r) => ({ ...r, password_hash: undefined })) });
}));

app.delete('/api/shares/:id', auth, wrap((req, res) => {
  db.prepare('DELETE FROM shares WHERE id=? AND user_id=?').run(Number(req.params.id), req.user.sub);
  res.json({ ok: true });
}));

// ---------- 公开分享 ----------
function publicShare(token) {
  const s = db.prepare('SELECT * FROM shares WHERE token=?').get(token);
  if (!s) return { error: 404 };
  if (s.expires_at && new Date(s.expires_at.replace(' ', 'T') + 'Z') < new Date()) return { error: 410 };
  return { share: s };
}

app.get('/api/public/:token', wrap((req, res) => {
  const { share, error } = publicShare(req.params.token);
  if (error) return res.status(error).json({ error: error === 410 ? '分享已过期' : '分享不存在' });
  const meta = db.prepare('SELECT id, original_name, size, mime, kind, is_folder, created_at FROM files WHERE id=?').get(share.target_id);
  if (!meta) return res.status(404).json({ error: '内容已删除' });
  let children = [];
  if (meta.is_folder) {
    children = db.prepare('SELECT id, original_name, size, mime, kind, is_folder FROM files WHERE parent_id=? AND deleted_at IS NULL ORDER BY is_folder DESC, original_name').all(meta.id);
  }
  res.json({ target: meta, children, has_password: !!share.password_hash, expires_at: share.expires_at });
}));

app.get('/api/public/:token/download', wrap((req, res) => {
  const { share, error } = publicShare(req.params.token);
  if (error) return res.status(error).json({ error: error === 410 ? '分享已过期' : '分享不存在' });
  if (share.password_hash) {
    const pwd = String(req.query.password || '');
    if (!bcrypt.compareSync(pwd, share.password_hash)) return res.status(401).json({ error: '提取码不正确' });
  }
  const fileId = Number(req.query.file || share.target_id);
  const f = db.prepare('SELECT * FROM files WHERE id=? AND deleted_at IS NULL').get(fileId);
  if (!f || f.is_folder) return res.status(404).json({ error: '文件不存在' });
  const abs = path.join(STORAGE_DIR, f.stored_name);
  if (!fs.existsSync(abs)) return res.status(410).json({ error: '实体文件已丢失' });
  if (req.query.inline === '1') {
    res.setHeader('Content-Type', f.mime || 'application/octet-stream');
    return res.sendFile(abs);
  }
  res.download(abs, f.original_name);
}));

// ---------- 活动 ----------
app.get('/api/activity', auth, wrap((req, res) => {
  const rows = db.prepare('SELECT id, action, target, meta, created_at FROM activity WHERE user_id=? ORDER BY id DESC LIMIT 50').all(req.user.sub);
  res.json({ items: rows });
}));

// ---------- 用户管理（管理员） ----------
app.get('/api/users', admin, wrap((req, res) => {
  const rows = db.prepare('SELECT id, email, display_name, is_admin, disabled, quota_bytes, created_at FROM users ORDER BY id').all();
  const out = rows.map((u) => ({
    ...u,
    is_admin: !!u.is_admin,
    disabled: !!u.disabled,
    used_bytes: usedBytes(u.id),
  }));
  res.json({ items: out });
}));

app.post('/api/users', admin, wrap((req, res) => {
  const { email, password, display_name, is_admin, quota_gb } = req.body || {};
  const mail = normEmail(email);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) return res.status(400).json({ error: '邮箱格式不正确' });
  if (!password || String(password).length < 6) return res.status(400).json({ error: '密码至少 6 位' });
  if (db.prepare('SELECT id FROM users WHERE lower(email)=?').get(mail)) return res.status(409).json({ error: '该邮箱已存在' });
  const r = db.prepare('INSERT INTO users (email, password_hash, is_admin, display_name, quota_bytes) VALUES (?,?,?,?,?)').run(
    mail, bcrypt.hashSync(String(password), 10), is_admin ? 1 : 0, display_name ? String(display_name).slice(0, 40) : null,
    quota_gb ? Number(quota_gb) * 1024 * 1024 * 1024 : DEFAULT_QUOTA
  );
  logActivity(req.user.sub, 'user_create', mail);
  res.json(db.prepare('SELECT id, email, display_name, is_admin, disabled, quota_bytes, created_at FROM users WHERE id=?').get(Number(r.lastInsertRowid)));
}));

app.patch('/api/users/:id', admin, wrap((req, res) => {
  const id = Number(req.params.id);
  const target = db.prepare('SELECT * FROM users WHERE id=?').get(id);
  if (!target) return res.status(404).json({ error: '用户不存在' });
  const { password, disabled, is_admin, display_name, quota_gb } = req.body || {};
  if (target.id === req.user.sub && disabled) return res.status(400).json({ error: '不能停用自己' });
  if (target.id === req.user.sub && is_admin === false) return res.status(400).json({ error: '不能撤销自己的管理员身份' });
  if (password) db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(bcrypt.hashSync(String(password), 10), id);
  if (disabled !== undefined) db.prepare('UPDATE users SET disabled=? WHERE id=?').run(disabled ? 1 : 0, id);
  if (is_admin !== undefined) db.prepare('UPDATE users SET is_admin=? WHERE id=?').run(is_admin ? 1 : 0, id);
  if (display_name !== undefined) db.prepare('UPDATE users SET display_name=? WHERE id=?').run(String(display_name).slice(0, 40), id);
  if (quota_gb !== undefined) db.prepare('UPDATE users SET quota_bytes=? WHERE id=?').run(Number(quota_gb) * 1024 * 1024 * 1024, id);
  logActivity(req.user.sub, 'user_update', target.email);
  res.json({ ok: true });
}));

app.delete('/api/users/:id', admin, wrap((req, res) => {
  const id = Number(req.params.id);
  if (id === req.user.sub) return res.status(400).json({ error: '不能删除自己' });
  const files = db.prepare('SELECT id FROM files WHERE user_id=?').all(id).map((r) => r.id);
  hardDelete(id, files);
  db.prepare('DELETE FROM activity WHERE user_id=?').run(id);
  db.prepare('DELETE FROM users WHERE id=?').run(id);
  res.json({ ok: true });
}));

app.get('/api/health', (req, res) => res.json({ ok: true, uptime: process.uptime(), version: '2.0.0' }));

// ---------- 静态托管 ----------
const distCandidates = [path.resolve(__dirname, '..', '..', 'client', 'dist'), '/app/client/dist'];
const dist = distCandidates.find((p) => fs.existsSync(path.join(p, 'index.html')));
if (dist) {
  const noStore = (res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
  };
  app.use(express.static(dist, {
    setHeaders(res, filePath) {
      if (filePath.endsWith('index.html')) noStore(res);
      else if (/[\\/]assets[\\/]/.test(filePath)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    },
  }));
  app.get(/^\/(?!api\/).*/, (_req, res) => {
    noStore(res);
    res.sendFile(path.join(dist, 'index.html'));
  });
  console.log(`[fcd] 前端静态目录: ${dist}`);
}

// 统一错误处理（multer 超限等）
app.use((err, req, res, _next) => {
  const msg = err?.code === 'LIMIT_FILE_SIZE' ? '单个文件超出大小限制' : err?.message || '服务器错误';
  console.error('[error]', msg);
  res.status(err?.status || 500).json({ error: msg });
});

startCleanup(Number(process.env.CLEANUP_INTERVAL_MIN || 30) * 60 * 1000, TRASH_DAYS);
app.listen(PORT, () => console.log(`[fcd] 幻想云盘 v2 已启动 :${PORT}`));
