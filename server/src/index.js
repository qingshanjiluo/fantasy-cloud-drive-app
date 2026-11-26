import express from 'express';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import { nanoid } from 'nanoid';
import bcrypt from 'bcryptjs';
import db from './db.js';
import { signToken, requireAuth, requireAdmin } from './middleware/auth.js';
import { startCleanup, lazilyPurgeUser } from './cleanup.js';

const PORT = Number(process.env.PORT || 8000);
const STORAGE_DIR = process.env.STORAGE_DIR || path.resolve(process.cwd(), '..', 'storage');
fs.mkdirSync(STORAGE_DIR, { recursive: true });

// 首次启动：通过环境变量初始化超级管理员（无公开注册入口）
function bootstrapAdmin() {
  const email = String(process.env.ADMIN_EMAIL || 'admin@fcd.local').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || 'Fcd@FirstRun-2026';
  const existing = db.prepare('SELECT id, password_hash FROM users WHERE lower(email) = ?').get(email);
  if (!existing) {
    db.prepare('INSERT INTO users (email, password_hash, is_admin) VALUES (?, ?, 1)').run(
      email,
      bcrypt.hashSync(password, 10)
    );
    console.log(`[boot] 已初始化超级管理员 ${email}`);
  } else {
    // 幂等修正：邮箱统一小写存库
    if (db.prepare('SELECT email FROM users WHERE id = ?').get(existing.id).email !== email) {
      db.prepare('UPDATE users SET email = ? WHERE id = ?').run(email, existing.id);
      console.log(`[boot] 已归一邮箱大小写 -> ${email}`);
    }
    // 环境变量改了密码则同步（运维口径：ADMIN_PASSWORD 为准）
    if (!bcrypt.compareSync(password, existing.password_hash)) {
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(password, 10), existing.id);
      console.log('[boot] 已按 ADMIN_PASSWORD 重置管理员密码');
    }
  }
}
bootstrapAdmin();

const app = express();
// CORS：同源部署（前端 dist 由本服务托管）时不跨域，CORS_ORIGIN 缺省 = 不注入头
const CORS_ORIGIN = process.env.CORS_ORIGIN || '';
if (CORS_ORIGIN) {
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', CORS_ORIGIN.includes('*') ? origin : CORS_ORIGIN);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    }
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });
}
// 兼容：部分浏览器/旧前端把 JSON 用 text/plain 发（fetch 未设 Content-Type 的默认行为）
app.use(express.json({ type: ['application/json', 'text/plain'] }));

// ---------- 鉴权 ----------
// 邮箱归一：去空格 + 小写（避免 Sifangzhiji@qq.com 这类大小写差异导致查不到用户）
const normEmail = (v) => String(v || '').trim().toLowerCase();

app.post('/api/auth/login', (req, res) => {
  const body = req.body || {};
  const email = normEmail(body.email);
  const password = body.password;
  const user = db.prepare('SELECT * FROM users WHERE lower(email) = ?').get(email);
  if (!user || !bcrypt.compareSync(String(password || ''), user.password_hash)) {
    return res.status(401).json({ error: '账号或密码错误' });
  }
  res.json({ token: signToken(user), user: { email: user.email, is_admin: !!user.is_admin } });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

// ---------- 上传（全区域拖拽上传） ----------
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: Number(process.env.MAX_UPLOAD_MB || 500) * 1024 * 1024 },
});

app.post('/api/files', requireAuth, upload.array('files', 20), (req, res) => {
  const zone = req.body.zone === 'short' ? 'short' : 'long';
  const ttl = req.body.ttl; // short 区：1h / 1d / 7d / 30d
  const files = req.files || [];
  if (!files.length) {
    return res.status(400).json({ error: 'no files received' });
  }
  const ttlMap = { '1h': '+1 hours', '1d': '+1 days', '7d': '+7 days', '30d': '+30 days' };
  const expiresAt =
    zone === 'short' && ttlMap[ttl] ? db.prepare("SELECT datetime('now', ?) AS t").get(ttlMap[ttl]).t : null;

  const insert = db.prepare(
    `INSERT INTO files (user_id, zone, original_name, stored_name, size, expires_at) VALUES (?, ?, ?, ?, ?, ?)`
  );
  const insertedIds = [];
  for (const f of req.files) {
    const storedName = `${nanoid(16)}-${f.originalname.replace(/[\/\\<>:"|?*]/g, '_')}`;
    fs.writeFileSync(path.join(STORAGE_DIR, storedName), f.buffer);
    const r = insert.run(req.user.sub, zone, f.originalname, storedName, f.size, expiresAt);
    insertedIds.push(Number(r.lastInsertRowid));
  }
  const rows = insertedIds.map((id) => db.prepare('SELECT * FROM files WHERE id = ?').get(id)).filter(Boolean);
  res.json(rows);
});

// ---------- 列表（惰性删除：查询时校验过期） ----------
app.get('/api/files', requireAuth, (req, res) => {
  const purged = lazilyPurgeUser(req.user.sub);
  if (purged) console.log(`[lazy] 用户 ${req.user.sub} 惰性删除 ${purged} 个到期文件`);
  const zone = req.query.zone;
  const rows = zone
    ? db.prepare('SELECT id, zone, original_name, size, expires_at, created_at FROM files WHERE user_id=? AND zone=? ORDER BY created_at DESC').all(req.user.sub, zone)
    : db.prepare('SELECT id, zone, original_name, size, expires_at, created_at FROM files WHERE user_id=? ORDER BY created_at DESC').all(req.user.sub);
  res.json(rows);
});

// ---------- 下载 ----------
app.get('/api/files/:id/download', requireAuth, (req, res) => {
  lazilyPurgeUser(req.user.sub);
  const row = db.prepare('SELECT * FROM files WHERE id=? AND user_id=?').get(req.params.id, req.user.sub);
  if (!row) return res.status(404).json({ error: 'file not found or expired' });
  const p = path.join(STORAGE_DIR, row.stored_name);
  if (!fs.existsSync(p)) return res.status(410).json({ error: '物理文件已清理' });
  res.download(p, row.original_name, (err) => {
    if (err) res.status(500).json({ error: 'download failed' });
  });
});

// ---------- 重命名 / 删除 ----------
app.patch('/api/files/:id', requireAuth, (req, res) => {
  const { name } = req.body || {};
  db.prepare('UPDATE files SET original_name=? WHERE id=? AND user_id=?').run(name, req.params.id, req.user.sub);
  res.json(db.prepare('SELECT * FROM files WHERE id=? AND user_id=?').get(req.params.id, req.user.sub));
});

app.delete('/api/files/:id', requireAuth, (req, res) => {
  const row = db.prepare('SELECT * FROM files WHERE id=? AND user_id=?').get(req.params.id, req.user.sub);
  if (!row) return res.status(404).json({ error: 'not found' });
  db.prepare('DELETE FROM files WHERE id=?').run(row.id);
  const p = path.join(STORAGE_DIR, row.stored_name);
  if (fs.existsSync(p)) fs.unlinkSync(p);
  res.json({ ok: true });
});

// ---------- 管理面（查看全量用户，私有制审计用） ----------
app.get('/api/admin/users', requireAuth, requireAdmin, (_req, res) => {
  res.json(db.prepare('SELECT id, email, is_admin, created_at FROM users').all());
});

// ---------- 静态托管前端构建产物（本地: client/dist；容器: /app/client/dist） ----------
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distCandidates = [
  path.resolve(__dirname, '..', '..', 'client', 'dist'),
  '/app/client/dist',
];
const dist = distCandidates.find((p) => fs.existsSync(path.join(p, 'index.html')));
if (dist) {
  // 缓存策略：index.html 永不缓存（否则旧 bundle 哈希会一直命中，前端改了看不到）
  const noStore = (res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
  };
  app.use(
    express.static(dist, {
      setHeaders(res, filePath) {
        if (filePath.endsWith('index.html')) noStore(res);
        else if (/[\\/]assets[\\/]/.test(filePath)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      },
    })
  );
  app.get(/^\/(?!api\/).*/, (_req, res) => {
    noStore(res);
    res.sendFile(path.join(dist, 'index.html'));
  });
  console.log(`[fcd] 前端静态目录: ${dist}`);
}

startCleanup(Number(process.env.CLEANUP_INTERVAL_MIN || 60) * 60 * 1000);
app.listen(PORT, () => console.log(`[fcd] 幻想云盘已启动 :${PORT}`));
