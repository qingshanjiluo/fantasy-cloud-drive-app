import express from 'express';
import multer from 'multer';
import bcrypt from 'bcryptjs';
import { nanoid } from 'nanoid';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import db from './db.js';
import { buildZip } from './zip.js';
import { signToken, requireAuth, requireAdmin, getJwtSecret } from './middleware/auth.js';
import jwt from 'jsonwebtoken';
import { startCleanup, lazilyPurgeUser } from './cleanup.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8000);
const STORAGE_DIR = process.env.STORAGE_DIR || path.resolve(process.cwd(), '..', 'storage');
const PARTS_DIR = process.env.PARTS_DIR || path.join(STORAGE_DIR, 'parts');
// v24: 分片临时目录默认放本机盘（webdav FUSE 不支持分片快速 mkdir），最终合并落盘才走 STORAGE_DIR
const PARTS_LOCAL = process.env.FCD_PARTS_LOCAL || PARTS_DIR;
const DEFAULT_QUOTA = Number(process.env.QUOTA_GB || 20) * 1024 * 1024 * 1024;
const TRASH_DAYS = Number(process.env.TRASH_DAYS || 30);
fs.mkdirSync(STORAGE_DIR, { recursive: true });
fs.mkdirSync(PARTS_DIR, { recursive: true });
fs.mkdirSync(PARTS_LOCAL, { recursive: true });

// ---------- 小工具 ----------
const normEmail = (v) => String(v || '').trim().toLowerCase();
const nowIso = () => new Date().toISOString().replace('T', ' ').slice(0, 19);
const safeName = (n) => String(n || 'file').replace(/[\\/<>:"|?*\x00-\x1f]/g, '_').slice(0, 200) || 'file';
const like = (s) => `%${String(s).replace(/[%_]/g, (m) => '\\' + m)}%`;

// 危险 MIME / 扩展名：下载时强制 attachment，禁 inline（防自动执行/渲染）
const DANGEROUS_MIME = new Set([
  'application/x-msdownload', 'application/x-shockwave-flash', 'application/java-archive',
  'application/x-executable', 'application/x-ole-object', 'application/octet-stream',
  'text/html', 'application/javascript', 'application/vnd.microsoft.portable-executable',
]);
const DANGEROUS_EXT = /\.(exe|com|bat|cmd|scr|pif|ps1|vbs|vbe|jse|wsh|wsf|msi|dll|ocx|sh|app|jar|py|pyw|pl|cgi|php|asp|aspx|jsp|gadget|cpl|html?|svg|xml|js)$/i;

// 按身份组 download_speed 限速（0/-1=不限，交 sendFile）：真令牌桶节流（highWaterMark 对 readStream 不生效）。
// 返回 true 表示已接管流。displayName 用于 Content-Disposition。
function applySpeedLimitStart(res, uid, abs, mime, displayName) {
  try {
    const user = db.prepare('SELECT * FROM users WHERE id=?').get(uid);
    const role = roleOf(user);
    const kb = role ? role.download_speed : 0;
    if (!kb || kb <= 0) return false; // 不限速，交给 sendFile（带 ETag/Range/缓存，最快）
    const size = fs.statSync(abs).size;
    const bytesPerSec = kb * 1024;
    res.writeHead(200, {
      'Content-Type': mime,
      'Content-Length': size,
      'Content-Disposition': contentDisposition('inline', displayName || path.basename(abs)),
    });
    const rs = fs.createReadStream(abs, { highWaterMark: 64 * 1024 });
    let ended = false;
    let last = Date.now();
    let lastTick = Date.now();
    let buf = Buffer.alloc(0);
    rs.on('data', (chunk) => {
      // 令牌桶：按 bytesPerSec 平滑写，超出则攒到 buf 待下次（背压）
      const now = Date.now();
      const want = Math.floor(((now - last) / 1000) * bytesPerSec);
      if (want >= buf.length) { buf = chunk; last = now; res.write(buf); }
      else { buf = Buffer.concat([buf, chunk]); }
    });
    // 定时器把攒下的 buf 按速率吐完
    const timer = setInterval(() => {
      const now = Date.now();
      const budget = Math.max(0, Math.floor(((now - lastTick) / 1000) * bytesPerSec));
      lastTick = now;
      if (budget > 0 && buf.length > 0) { const c = buf.subarray(0, Math.min(budget, buf.length)); res.write(c); buf = buf.subarray(c.length); }
      if (ended && buf.length === 0) { clearInterval(timer); res.end(); }
    }, 50);
    rs.on('end', () => { ended = true; });
    rs.on('error', () => { clearInterval(timer); res.end(); });
    res.on('close', () => { clearInterval(timer); rs.destroy(); });
    return true;
  } catch { return false; }
}

// 统一 Content-Disposition：ASCII 回退 filename + UTF-8 filename*（RFC5987）双写，中文文件名不乱码
function contentDisposition(disposition, name) {
  const enc = encodeURIComponent(String(name || 'download'));
  const ascii = String(name || 'download').replace(/[^\x20-\x7e]/g, '_'); // 非 ASCII 回退下划线
  return `${disposition}; filename="${ascii}"; filename*=UTF-8''${enc}`;
}

// multer multipart 的 filename 默认按 Latin-1 解码 → 中文变 mojibake（Ã. å æ ä ¼ ...）。
// 判据：字符串含任何 U+0080–U+00FF（latin1 高位字节，真中文文件名不会出现这些孤字节）
// 就按 latin1→utf8 round-trip 还原；结果不含替换字符 U+FFFD 才采信，否则保留原值。
function fixMojibake(s) {
  const str = String(s || '');
  if (!str) return str;
  if (!/[\u0080-\u00FF]/.test(str)) return str; // 无 latin1 高位字节（正常中文/ASCII），原样
  try {
    const buf = Buffer.from(str, 'latin1');
    const fixed = buf.toString('utf8');
    if (fixed && !fixed.includes('\uFFFD')) return fixed;
    return str;
  } catch { return str; }
}


function fmtBytes(n) {
  if (!n || n < 0) return '不限';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0; let v = Number(n);
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i += 1; }
  return `${v >= 100 || i === 0 ? Math.round(v) : v.toFixed(1)} ${u[i]}`;
}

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
  // 优先级：用户级配额 > 组配额；0 表示不限
  const role = roleOf(user);
  const explicit = user.quota_bytes;
  const fromRole = role ? role.quota_bytes : 0;
  if (explicit) return Number(explicit);
  if (fromRole > 0) return fromRole;
  // lv0 访客：防刷号，0 存储（不可上传）
  if (role && Number(role.tier) === 0 && fromRole === 0) return 0;
  // 其余全 0 = 不限
  return Number.MAX_SAFE_INTEGER;
}
function usedBytes(userId) {
  const r = db.prepare('SELECT COALESCE(SUM(size),0) s FROM files WHERE user_id=? AND is_folder=0 AND deleted_at IS NULL').get(userId);
  return Number(r?.s || 0);
}

// ---------- v3：身份组 / 站点配置 ----------
function roleOf(user) {
  const tier = Number(user?.tier ?? 0);
  return db.prepare('SELECT * FROM roles WHERE tier=?').get(tier) || null;
}
function setting(key, dflt) {
  const r = db.prepare('SELECT value FROM settings WHERE key=?').get(key);
  return r?.value === undefined || r.value === '' ? dflt : r.value;
}
function setSetting(key, value) {
  db.prepare('INSERT INTO settings (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, String(value));
}
function notify(userId, kind, title, body) {
  try { db.prepare('INSERT INTO notifications (user_id, kind, title, body) VALUES (?,?,?,?)').run(userId, kind, title, body || null); } catch { /* ignore */ }
}

// ---------- 管理员引导（幂等）：管理员 = lv10 ----------
function bootstrapAdmin() {
  const email = normEmail(process.env.ADMIN_EMAIL || 'admin@fcd.local');
  const password = process.env.ADMIN_PASSWORD || 'Fcd@FirstRun-2026';
  const existing = db.prepare('SELECT * FROM users WHERE lower(email)=?').get(email);
  if (!existing) {
    db.prepare('INSERT INTO users (email, password_hash, is_admin, display_name, quota_bytes, tier, status) VALUES (?,?,1,?,NULL,10,?)').run(
      email, bcrypt.hashSync(password, 10), '管理员', 'active'
    );
    console.log(`[boot] 已初始化超级管理员 ${email}`);
    return;
  }
  if (existing.email !== email) db.prepare('UPDATE users SET email=? WHERE id=?').run(email, existing.id);
  if (!bcrypt.compareSync(password, existing.password_hash)) {
    db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(bcrypt.hashSync(password, 10), existing.id);
    console.log('[boot] 已按 ADMIN_PASSWORD 重置管理员密码');
  }
  if (existing.tier !== 10) db.prepare("UPDATE users SET tier=10, status='active', is_admin=1 WHERE id=?").run(existing.id);
}
bootstrapAdmin();

// ---------- app ----------
const app = express();
app.disable('x-powered-by');
// P0#5: nginx 反代后取真实客户端 IP（限流/日志按真实 IP 而非全 127.0.0.1 聚合）
app.set('trust proxy', 1);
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

// 全站安全响应头（XSS/点击劫持/MIME 嗅探/CSRF）
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Content-Security-Policy',
    "default-src 'self'; img-src 'self' data: blob: https: http:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'self'");
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});
// API 简易限流（滑动窗口，防爆破/资源滥用）
const RATE = Number(process.env.API_RATE_PER_MIN || 1200);
const rateWindows = new Map();
if (RATE > 0) {
  app.use('/api', (req, res, next) => {
    const key = req.ip || req.socket.remoteAddress || 'anon';
    const now = Date.now();
    let win = rateWindows.get(key);
    if (!win || now - win.start > 60000) { win = { start: now, n: 0 }; rateWindows.set(key, win); }
    win.n += 1;
    if (win.n > RATE) return res.status(429).json({ error: '请求过于频繁，请稍后再试' });
    next();
  });
  setInterval(() => { rateWindows.clear(); }, 5 * 60000).unref?.();
}

// 通用限流器（滑动 60s 窗口，按任意 key：token/IP）
const limitedWindows = new Map();
function makeLimiter(maxPerMin, key, res) {
  const now = Date.now();
  let win = limitedWindows.get(key);
  if (!win || now - win.start > 60000) { win = { start: now, n: 0 }; limitedWindows.set(key, win); }
  win.n += 1;
  return win.n > maxPerMin;
}
setInterval(() => { limitedWindows.clear(); }, 5 * 60000).unref?.();

// 统一鉴权 + 状态校验（disabled / pending）
const auth = (req, res, next) => requireAuth(req, res, () => {
  const u = db.prepare('SELECT id, disabled, status FROM users WHERE id=?').get(req.user.sub);
  if (!u) return res.status(401).json({ error: '账号不存在' });
  if (u.disabled || u.status === 'deactivated') return res.status(403).json({ error: '账号已停用' });
  if (u.status === 'pending') return res.status(403).json({ error: '账号待审核，请等待管理员审批' });
  next();
});
const admin = (req, res, next) => auth(req, res, () => requireAdmin(req, res, next));

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function userBrief(u) {
  const role = roleOf(u);
  return {
    id: u.id, email: u.email, display_name: u.display_name, is_admin: !!u.is_admin,
    tier: Number(u.tier ?? 0), role_name: role?.name || '访客', status: u.status || 'active',
    quota_bytes: userQuota(u),
    avatar: u.avatar || null, bio: u.bio || '', real_name: u.real_name || '', website: u.website || '',
  };
}

// ---------- 鉴权 ----------
app.post('/api/auth/login', wrap((req, res) => {
  const { email, password } = req.body || {};
  const user = db.prepare('SELECT * FROM users WHERE lower(email)=?').get(normEmail(email));
  if (!user || !bcrypt.compareSync(String(password || ''), user.password_hash)) {
    return res.status(401).json({ error: '账号或密码错误' });
  }
  if (user.disabled || user.status === 'deactivated') return res.status(403).json({ error: '账号已停用，请联系管理员' });
  if (user.status === 'pending') return res.status(403).json({ error: '账号待审核，请等待管理员审批' });
  db.prepare("UPDATE users SET last_login_at=? WHERE id=?").run(nowIso(), user.id);
  logActivity(user.id, 'login', user.email);
  res.json({ token: signToken(user), user: userBrief(user), pending: user.status === 'pending' });
}));

// 注册通道（由站长开关控制；邀请码模式 / 开放模式）
app.post('/api/auth/register', wrap((req, res) => {
  const open = setting('register_open', '1') === '1';
  if (!open) return res.status(403).json({ error: '注册通道已关闭' });
  const { email, password, invite, display_name } = req.body || {};
  const mail = normEmail(email);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) return res.status(400).json({ error: '邮箱格式不正确' });
  if (!password || String(password).length < 6) return res.status(400).json({ error: '密码至少 6 位' });
  let invTier = null;
  if (setting('register_invite', '0') === '1') {
    const inv = db.prepare('SELECT * FROM invites WHERE code=?').get(String(invite || '').trim());
    if (!inv || inv.used >= inv.max_use || (inv.expires_at && new Date(inv.expires_at.replace(' ', 'T') + 'Z') < new Date())) {
      return res.status(403).json({ error: '邀请码无效或已用尽' });
    }
    db.prepare('UPDATE invites SET used=used+1 WHERE code=?').run(inv.code);
    invTier = Number(inv.target_tier ?? 0); // 邀请码权限
  }
  if (db.prepare('SELECT id FROM users WHERE lower(email)=?').get(mail)) return res.status(409).json({ error: '该邮箱已注册' });
  const review = setting('register_review', '0') === '1';
  const status = review ? 'pending' : 'active';
  const tier = invTier !== null ? invTier : Number(setting('register_tier', '0'));
  const r = db.prepare('INSERT INTO users (email, password_hash, display_name, tier, status) VALUES (?,?,?,?,?)').run(
    mail, bcrypt.hashSync(String(password), 10), display_name ? String(display_name).slice(0, 40) : null, tier, status
  );
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(Number(r.lastInsertRowid));
  notify(u.id, 'system', review ? '注册已提交' : '注册成功', review ? '等待管理员审核后开通' : '欢迎使用幻想云盘');
  logActivity(u.id, 'register', mail);
  res.json({ user: userBrief(u), pending: review });
}));

app.get('/api/auth/me', auth, wrap((req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(req.user.sub);
  const role = roleOf(u);
  res.json({
    user: { ...userBrief(u), created_at: u.created_at, role },
    pending: u.status === 'pending',
  });
}));

// 身份组目录（公开只读，供前端展示权限矩阵）
app.get('/api/roles', (req, res) => {
  const rows = db.prepare('SELECT * FROM roles ORDER BY tier').all();
  res.json({ items: rows });
});

app.patch('/api/auth/profile', auth, wrap((req, res) => {
  const { display_name, password, old_password, redeem, avatar, bio, real_name, website } = req.body || {};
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
  // v5：头像 / 个性签名 / 基础信息
  if (avatar !== undefined) db.prepare('UPDATE users SET avatar=? WHERE id=?').run(avatar ? String(avatar) : null, me.id);
  if (bio !== undefined) db.prepare('UPDATE users SET bio=? WHERE id=?').run(String(bio).slice(0, 200), me.id);
  if (real_name !== undefined) db.prepare('UPDATE users SET real_name=? WHERE id=?').run(String(real_name).slice(0, 40) || null, me.id);
  if (website !== undefined) db.prepare('UPDATE users SET website=? WHERE id=?').run(String(website).slice(0, 120) || null, me.id);
  let redeemResult = null;
  if (redeem) {
    const code = db.prepare('SELECT * FROM redeem_codes WHERE code=?').get(String(redeem).trim().toUpperCase());
    if (!code) return res.status(400).json({ error: '兑换码不存在' });
    if (code.used >= code.max_use) return res.status(400).json({ error: '兑换码已用完' });
    if (code.expires_at && new Date(code.expires_at.replace(' ', 'T') + 'Z') < new Date()) return res.status(410).json({ error: '兑换码已过期' });
    db.prepare('UPDATE redeem_codes SET used=used+1 WHERE code=?').run(code.code);
    db.prepare('UPDATE users SET tier=? WHERE id=?').run(code.target_tier, me.id);
    const role = db.prepare('SELECT name FROM roles WHERE tier=?').get(code.target_tier);
    notify(me.id, 'system', `已升至 ${role?.name || 'lv' + code.target_tier}`, `兑换码 ${code.code} 生效`);
    redeemResult = { tier: code.target_tier, role: role?.name };
  }
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(me.id);
  res.json({ user: userBrief(u), redeem: redeemResult });
}));

// ---------- 兑换 / 通知 / 公告（用户侧） ----------
app.get('/api/notifications', auth, wrap((req, res) => {
  const rows = db.prepare('SELECT id, kind, title, body, read, created_at FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 50').all(req.user.sub);
  const unread = db.prepare('SELECT COUNT(*) c FROM notifications WHERE user_id=? AND read=0').get(req.user.sub).c;
  res.json({ items: rows, unread });
}));
app.post('/api/notifications/read', auth, wrap((req, res) => {
  db.prepare('UPDATE notifications SET read=1 WHERE user_id=? AND read=0').run(req.user.sub);
  res.json({ ok: true });
}));

app.get('/api/announcements', wrap((req, res) => {
  const rows = db.prepare(
    "SELECT id, title, body, active_until FROM announcements WHERE (active_until IS NULL OR active_until > datetime('now')) ORDER BY id DESC LIMIT 10"
  ).all();
  // 若带 token，排除该用户已关闭的公告
  let items = rows;
  const authH = req.headers.authorization || '';
  const tk = authH.startsWith('Bearer ') ? authH.slice(7) : null;
  if (tk) {
    let sub = null;
    try { sub = jwt.verify(tk, getJwtSecret()).sub; } catch { /* 匿名不过滤 */ }
    if (sub) {
      const dismissed = db.prepare('SELECT announce_id FROM announcement_dismissed WHERE user_id=?').all(sub).map((d) => d.announce_id);
      if (dismissed.length) items = items.filter((a) => !dismissed.includes(a.id));
    }
  }
  res.json({ items, mode: setting('announcement_mode', 'bar') });
}));
app.post('/api/announcements/:id/dismiss', auth, wrap((req, res) => {
  const id = Number(req.params.id);
  db.prepare('INSERT OR IGNORE INTO announcement_dismissed (user_id, announce_id) VALUES (?,?)').run(req.user.sub, id);
  res.json({ ok: true });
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
  const me = db.prepare('SELECT * FROM users WHERE id=?').get(uid);
  const quotaRaw = userQuota(me);
  const quota = quotaRaw === Number.MAX_SAFE_INTEGER ? 0 : quotaRaw;
  res.json({
    files: files.c, folders: folders.c, bytes: files.s, quota,
    used_pct: quota ? Math.min(100, Math.round((files.s / quota) * 1000) / 10) : 0,
    trash: trash.c, trash_bytes: trash.s, starred: starred.c, by_kind: byKind,
  });
}));

// ---------- 分片断点续传 ----------
const CHUNKED = multer({
  storage: multer.diskStorage({
    destination: (req, _file, cb) => {
      const dir = path.join(PARTS_LOCAL, req.query.uid || 'anon');
      fs.mkdirSync(dir, { recursive: true });
      cb(null, dir);
    },
    filename: (req, _file, cb) => cb(null, `p${req.query.num}.bin`),
  }),
  limits: { fileSize: 64 * 1024 * 1024, files: 1 },
});

function chunkRoleLimits(uid) {
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(uid);
  const role = roleOf(u);
  return {
    maxFile: role?.max_file_bytes || Number(process.env.MAX_UPLOAD_MB || 2048) * 1048576,
    shortMaxTtl: role?.short_max_ttl || 30,
  };
}

// v23: 过期断点（uploads.expires_at 早于 now）清理：删 parts + 表行，防占满磁盘
function purgeExpiredUploads() {
  try {
    const stale = db.prepare("SELECT uid FROM uploads WHERE expires_at IS NOT NULL AND expires_at < datetime('now')").all();
    for (const s of stale) {
      db.prepare('DELETE FROM upload_parts WHERE uid=?').run(s.uid);
      db.prepare('DELETE FROM uploads WHERE uid=?').run(s.uid);
      try { fs.rmSync(path.join(PARTS_LOCAL, s.uid), { recursive: true, force: true }); } catch {}
    }
    if (stale.length) console.log(`[fcd] 清理过期上传断点 ${stale.length} 个`);
  } catch { /* ignore */ }
}

// 取 upload 行并校验过期（过期即 purge + 返回 null）
function liveUpload(uid, userId) {
  purgeExpiredUploads();
  return db.prepare('SELECT * FROM uploads WHERE uid=? AND user_id=?').get(uid, userId);
}

app.post('/api/upload/init', auth, wrap((req, res) => {
  const uid = req.user.sub;
  const { name, size, mime, parent_id, zone = 'long', ttl = null, rel_path } = req.body || {};
  const lim = chunkRoleLimits(uid);
  const total = Number(size || 0);
  if (total <= 0) return res.status(400).json({ error: 'size 必须大于 0' });
  if (lim.maxFile > 0 && total > lim.maxFile) return res.status(413).json({ error: `超出本组单文件上限 ${fmtBytes(lim.maxFile)}` });
  const partSize = 32 * 1024 * 1024;
  // v22: rel_path（文件夹上传的大文件带目录）→ ensureFolderPath 解析出真实父目录
  let finalParent = parent_id === null || parent_id === '' ? null : Number(parent_id);
  let rel = String(rel_path || '').replace(/\\/g, '/');
  if (rel) {
    const dirParts = rel.split('/').slice(0, -1);
    finalParent = dirParts.length ? ensureFolderPath(uid, dirParts, zone) : (finalParent || null);
  }
  const uidStr = nanoid(16);
  // v23: uploads 24h 过期（未 complete 的断点自动作废，防 parts 占满磁盘）
  const upExpires = db.prepare("SELECT datetime('now', '+24 hours') t").get().t;
  db.prepare('INSERT INTO uploads (uid, user_id, name, mime, total, part_size, parent_id, zone, ttl, rel_path, expires_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
    uidStr, uid, safeName(fixMojibake(name)), mime || 'application/octet-stream', total, partSize,
    finalParent, zone === 'short' ? 'short' : 'long', ttl, rel || null, upExpires
  );
  const parts = Math.ceil(total / partSize);
  res.json({ uid: uidStr, part_size: partSize, parts, received: [], done: 0, total });
}));

app.post('/api/upload/part', auth, (req, res, next) => {
  CHUNKED.single('part')(req, res, (err) => {
    if (err) return next(err);
    wrap((req, res) => {
      const uid = req.user.sub;
      const up = liveUpload(String(req.query.uid), uid);
      if (!up) return res.status(404).json({ error: '上传任务不存在或已过期（请重新上传）' });
      const num = Number(req.query.num);
      const bytes = req.file ? req.file.size : 0;
      // P0: 分片号范围 + 每片字节上限校验（防 num=0 重发造假 / 超大单片）
      const expected = Math.ceil(up.total / up.part_size);
      if (!Number.isInteger(num) || num < 0 || num >= expected) return res.status(400).json({ error: '分片号越界' });
      const partCap = num === expected - 1 ? up.total - (expected - 1) * up.part_size : up.part_size;
      if (bytes > partCap + 1) return res.status(400).json({ error: '分片字节超出上限' });
      db.prepare('INSERT OR REPLACE INTO upload_parts (uid, num, bytes) VALUES (?,?,?)').run(up.uid, num, bytes);
      const rec = db.prepare('SELECT num FROM upload_parts WHERE uid=?').all(up.uid).map((r) => r.num).sort((a, b) => a - b);
      res.json({ num, bytes, received: rec, done: rec.length });
    })(req, res, next);
  });
});

app.get('/api/upload/status', auth, wrap((req, res) => {
  const up = liveUpload(String(req.query.uid), req.user.sub);
  if (!up) return res.status(404).json({ error: '任务不存在或已过期', missing: [] });
  const rec = db.prepare('SELECT num FROM upload_parts WHERE uid=?').all(up.uid).map((r) => r.num);
  res.json({
    uid: up.uid, total: up.total, part_size: up.part_size,
    parts: Math.ceil(up.total / up.part_size),
    received: rec.sort((a, b) => a - b),
    done: rec.length,
    missing: Array.from({ length: Math.ceil(up.total / up.part_size) }, (_, i) => i).filter((i) => !rec.includes(i)),
  });
}));

app.post('/api/upload/complete', auth, wrap((req, res) => {
  const uid = req.user.sub;
  const up = liveUpload(String(req.body?.uid), uid);
  if (!up) return res.status(400).json({ error: '任务不存在或已过期（超过 24h 未合并），请重新上传' });
  const expected = Math.ceil(up.total / up.part_size);
  const have = db.prepare('SELECT COUNT(*) c FROM upload_parts WHERE uid=?').get(up.uid).c;
  if (have < expected) return res.status(400).json({ error: `分片不齐：${have}/${expected}` });
  // P0: 分片字节和必须 == total（防 num=0 重发小字节造假）
  const sumBytes = Number(db.prepare('SELECT COALESCE(SUM(bytes),0) s FROM upload_parts WHERE uid=?').get(up.uid).s);
  if (sumBytes < up.total) return res.status(400).json({ error: `分片字节不足：${sumBytes}/${up.total}，请重传缺失分片` });

  const lim = chunkRoleLimits(uid);
  const role = roleOf(db.prepare('SELECT * FROM users WHERE id=?').get(uid));
  if (up.zone === 'short') {
    const ttlDays = up.ttl ? { '1h': 1, '1d': 1, '7d': 7, '30d': 30 }[up.ttl] || 1 : 1;
    if (ttlDays > (role?.short_max_ttl || 30)) return res.status(403).json({ error: '短存时长超出本组权限' });
  }

  const me = db.prepare('SELECT * FROM users WHERE id=?').get(uid);
  const quota = userQuota(me);
  if (usedBytes(uid) + up.total > quota) return res.status(413).json({ error: `存储空间不足（超出配额 ${fmtBytes(up.total - (quota - usedBytes(uid)))}）` });

  // 顺序拼接（v22: 防挂死——任一片读失败立即 400 返回，不静默 destroy；大文件放宽超时）
  res.setTimeout?.(300000); // 5min，防 1GB 拼接被 nginx/前端默认超时掐断
  const parentDir = path.join(STORAGE_DIR);
  const dest = `${nanoid(16)}-${safeName(up.name)}`;
  const out = fs.createWriteStream(path.join(parentDir, dest));
  out.on('error', (e) => { try { fs.unlinkSync(path.join(parentDir, dest)); } catch {} res.status(500).json({ error: `合并失败：${e.message}` }); });
  const partDir = path.join(PARTS_LOCAL, up.uid);
  const nums = Array.from({ length: expected }, (_, i) => i);
  let failed = false;
  (function pump(i) {
    if (failed) return;
    if (i >= nums.length) {
      out.end(() => { if (!failed) finish(); });
      return;
    }
    const pfile = path.join(partDir, `p${nums[i]}.bin`);
    if (!fs.existsSync(pfile)) { // 缺片：明确 400 让前端重传，不挂死；清半成品
      failed = true; out.destroy(); try { fs.unlinkSync(path.join(parentDir, dest)); } catch {}
      res.status(400).json({ error: `分片 ${i} 缺失（p${i}.bin 不在），请重传该分片` });
      return;
    }
    const rs = fs.createReadStream(pfile, { highWaterMark: 1024 * 1024 });
    rs.on('error', () => { if (failed) return; failed = true; out.destroy(); try { fs.unlinkSync(path.join(parentDir, dest)); } catch {} res.status(400).json({ error: `分片 ${i} 读取失败，请重传` }); });
    rs.pipe(out, { end: false });
    rs.on('end', () => pump(i + 1));
  })(0);

  let finished = false;
  function finish() {
    if (finished) return;
    finished = true;
    const rows = db.prepare(
      `INSERT INTO files (user_id, zone, original_name, stored_name, size, expires_at, parent_id, is_folder, mime, kind, created_at, updated_at, rel_path)
       VALUES (?,?,?,?,?,?,?,0,?,?,?,?,?)`
    );
    const expiresAt = up.zone === 'short'
      ? db.prepare("SELECT datetime('now', ?) t").get(TTL_MAP[up.ttl] || '+1 days').t
      : null;
    const parent = up.parent_id;
    const r = rows.run(uid, up.zone, safeName(up.name), dest, up.total, expiresAt, parent, up.mime, kindOf(up.mime, up.name), nowIso(), nowIso(), up.rel_path || up.name);
    const fileId = Number(r.lastInsertRowid);
    if (kindOf(up.mime, up.name) === 'image') {
      const t2 = nanoid(14);
      db.prepare('INSERT INTO images (user_id, file_id, token) VALUES (?,?,?)').run(uid, fileId, t2);
    }
    db.prepare('DELETE FROM upload_parts WHERE uid=?').run(up.uid);
    db.prepare('DELETE FROM uploads WHERE uid=?').run(up.uid);
    try { fs.rmSync(partDir, { recursive: true, force: true }); } catch { /* ignore */ }
    logActivity(uid, 'upload_chunked', up.name, { size: up.total });
    res.json({ ok: true, file_id: fileId, name: up.name, size: up.total });
  }
}));

app.post('/api/upload/abort', auth, wrap((req, res) => {
  const up = db.prepare('SELECT * FROM uploads WHERE uid=? AND user_id=?').get(String(req.body?.uid), req.user.sub);
  if (up) {
    db.prepare('DELETE FROM upload_parts WHERE uid=?').run(up.uid);
    db.prepare('DELETE FROM uploads WHERE uid=?').run(up.uid);
    try { fs.rmSync(path.join(PARTS_LOCAL, up.uid), { recursive: true, force: true }); } catch { /* ignore */ }
  }
  res.json({ ok: true });
}));

// ---------- 上传 ----------
// P0: 小文件改 diskStorage（原 memoryStorage 2GB×50 会 OOM）；按 uid 临时目录，落盘即删
const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _f, cb) => {
      const d = path.join(PARTS_LOCAL, 'tmp-' + nanoid(8));
      fs.mkdirSync(d, { recursive: true });
      cb(null, d);
    },
    filename: (_req, f, cb) => cb(null, `${Date.now()}-${nanoid(8)}-${safeName(fixMojibake(f.originalname))}`),
  }),
  limits: { fileSize: Number(process.env.MAX_UPLOAD_MB || 2048) * 1024 * 1024, files: 50 },
});

const TTL_MAP = { '1h': '+1 hours', '1d': '+1 days', '7d': '+7 days', '30d': '+30 days' };

function ensureFolderPath(userId, parts, zone) {
  let parent = null;
  for (const raw of parts) {
    const name = safeName(fixMojibake(raw));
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

  const me = db.prepare('SELECT * FROM users WHERE id=?').get(uid);
  const role = roleOf(me);
  // lv0 访客：防刷号，禁止上传（分片）
  if (Number(role?.tier ?? me.tier) === 0) return res.status(403).json({ error: '访客身份组不可上传，请联系站长提升身份组' });
  const quota = userQuota(me);
  const used = usedBytes(uid);
  const incoming = files.reduce((s, f) => s + f.size, 0);
  // lv0 访客：防刷号，禁止上传
  if (Number(role?.tier ?? me.tier) === 0) return res.status(403).json({ error: '访客身份组不可上传，请联系站长提升身份组' });
  if (used + incoming > quota) {
    return res.status(413).json({ error: `存储空间不足（剩余 ${fmtBytes(Math.max(0, quota - used))}）` });
  }
  if (role?.max_file_bytes > 0) {
    const tooBig = files.filter((f) => f.size > role.max_file_bytes);
    if (tooBig.length) return res.status(413).json({ error: `单文件超出本组上限 ${fmtBytes(role.max_file_bytes)}：${tooBig.map((f) => f.originalname).join(', ')}` });
  }
  // 短存 TTL 组限制
  if (zone === 'short' && ttl) {
    const days = { '1h': 1, '1d': 1, '7d': 7, '30d': 30 }[ttl] || 1;
    const maxDays = role?.short_max_ttl || 30;
    if (days > maxDays) return res.status(403).json({ error: `短存时长超出本组上限 ${maxDays} 天` });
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
    const cleanName = safeName(fixMojibake(f.originalname));
    const stored = `${nanoid(16)}-${cleanName}`;
    // P0: diskStorage → 从临时文件 copy 到存储（不占内存），用真实字节数
    const src = f.path;
    fs.copyFileSync(src, path.join(STORAGE_DIR, stored));
    const size = fs.statSync(path.join(STORAGE_DIR, stored)).size;
    try { fs.unlinkSync(src); } catch {}
    const mime = f.mimetype || 'application/octet-stream';
    const kind = kindOf(mime, cleanName);
    const r = insert.run(uid, zone, cleanName, stored, size, expiresAt, targetParent, mime, kind, nowIso(), nowIso(), norm);
    const fileId = Number(r.lastInsertRowid);
    ids.push(fileId);
    if (kind === 'image' && role?.image_host !== 0) {
      db.prepare('INSERT INTO images (user_id, file_id, token) VALUES (?,?,?)').run(uid, fileId, nanoid(14));
    }
  });
  // 清临时目录
  for (const d of files) { try { if (d.path) { const dir = path.dirname(d.path); fs.rmSync(dir, { recursive: true, force: true }); } } catch {} }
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
    ORDER BY starred DESC, is_folder DESC, ${orderBy} ${direction}, starred DESC, original_name ASC LIMIT ? OFFSET ?`;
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
    recomputeRelPath(uid, row.id);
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

// P1#9: 含已删子项的子树（用于 restore 恢复整棵）
function collectSubtreeAll(uid, rootId) {
  const out = [rootId];
  const stack = [rootId];
  while (stack.length) {
    const cur = stack.pop();
    const kids = db.prepare('SELECT id FROM files WHERE user_id=? AND parent_id=?').all(uid, cur);
    for (const k of kids) { out.push(k.id); stack.push(k.id); }
  }
  return out;
}

// P1#10: 移动后重算 rel_path（面包屑/搜索用），从文件向上拼目录名
function recomputeRelPath(uid, fileId) {
  let cur = db.prepare('SELECT * FROM files WHERE id=? AND user_id=?').get(fileId, uid);
  if (!cur) return;
  const names = [cur.original_name];
  let p = cur.parent_id;
  while (p) {
    const par = db.prepare('SELECT * FROM files WHERE id=?').get(p);
    if (!par) break;
    names.unshift(par.original_name);
    p = par.parent_id;
  }
  db.prepare('UPDATE files SET rel_path=? WHERE id=?').run(names.join('/'), fileId);
  // 子项
  const kids = db.prepare('SELECT id FROM files WHERE parent_id=?').all(fileId);
  for (const k of kids) recomputeRelPath(uid, k.id);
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
    db.prepare('DELETE FROM images WHERE file_id=?').run(id);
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
    for (const r of rows) (r.is_folder ? (op === 'restore' ? collectSubtreeAll(uid, r.id) : collectSubtree(uid, r.id)) : [r.id]).forEach((x) => all.add(x));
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
      recomputeRelPath(uid, r.id);
    }
    logActivity(uid, 'move', `${rows.length} 项`);
    return res.json({ ok: true, count: rows.length });
  }

  if (op === 'star' || op === 'unstar') {
    const v = op === 'star' ? 1 : 0;
    for (const r of rows) db.prepare('UPDATE files SET starred=? WHERE id=?').run(v, r.id);
    return res.json({ ok: true, count: rows.length });
  }

  if (op === 'copy') {
    const target = req.body.parent_id === null || req.body.parent_id === '' ? null : Number(req.body.parent_id);
    const ins = db.prepare(
      'INSERT INTO files (user_id, zone, original_name, stored_name, size, expires_at, parent_id, is_folder, mime, kind, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)'
    );
    let count = 0;
    const copyOne = (id, targetParent) => {
      const f = db.prepare('SELECT * FROM files WHERE id=? AND user_id=? AND deleted_at IS NULL').get(id, uid);
      if (!f) return;
      if (f.is_folder) {
        const r = ins.run(uid, f.zone, f.original_name, '', 0, null, targetParent, 1, f.mime, 'folder', nowIso(), nowIso());
        const kids = db.prepare('SELECT id FROM files WHERE user_id=? AND parent_id=? AND deleted_at IS NULL').all(uid, f.id);
        for (const k of kids) copyOne(k.id, Number(r.lastInsertRowid));
        count += 1;
        return;
      }
      const newStored = `${nanoid(16)}-${safeName(f.original_name)}`;
      fs.copyFileSync(path.join(STORAGE_DIR, f.stored_name), path.join(STORAGE_DIR, newStored));
      ins.run(uid, f.zone, f.original_name, newStored, f.size, null, targetParent, 0, f.mime, f.kind, nowIso(), nowIso());
      count += 1;
    };
    for (const r of rows) copyOne(r.id, target);
    logActivity(uid, 'copy', `${rows.length} 项`, { count });
    return res.json({ ok: true, count });
  }

  res.status(400).json({ error: '未知操作' });
}));

// ---------- 图床（公网直链，/d/:token） ----------
app.get('/d/:token', wrap((req, res) => {
  // P2: 图床 token 按 IP 限流（防单 token 被高频拉/爆破）
  const lk = `img:${req.ip}`;
  if (makeLimiter(600, lk, res)) return res.status(429).json({ error: '请求过于频繁' });
  const img = db.prepare('SELECT i.*, f.stored_name, f.mime, f.original_name, f.deleted_at, u.tier FROM images i JOIN files f ON f.id=i.file_id JOIN users u ON u.id=i.user_id WHERE i.token=?').get(req.params.token);
  if (!img || img.deleted_at) return res.status(404).json({ error: '不存在或已删除' });
  const role = roleOf(img);
  if (role?.image_host === 0) return res.status(403).json({ error: '该用户组未开通图床' });
  const abs = path.join(STORAGE_DIR, img.stored_name);
  if (!fs.existsSync(abs)) return res.status(410).json({ error: '实体已丢失' });
  res.setHeader('Content-Type', img.mime || 'application/octet-stream');
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  if (req.query.ref !== undefined) res.setHeader('Access-Control-Allow-Origin', '*');
  res.sendFile(abs);
}));

// 图床信息（尺寸等）
app.get('/api/images', auth, wrap((req, res) => {
  const rows = db.prepare(
    `SELECT i.id, i.file_id, i.token, i.width, i.height, i.created_at, f.original_name, f.size, f.deleted_at
     FROM images i JOIN files f ON f.id=i.file_id WHERE i.user_id=? ORDER BY i.id DESC LIMIT 200`
  ).all(req.user.sub);
  res.json({ items: rows.filter((r) => !r.deleted_at), public_base: process.env.PUBLIC_BASE || `${req.protocol}://${req.get('host')}` });
}));

// ---------- URL 导入 ----------
app.post('/api/import', auth, wrap(async (req, res) => {
  const uid = req.user.sub;
  const { url, name, parent_id, zone = 'long' } = req.body || {};
  const target = String(url || '').trim();
  if (!/^https?:\/\//i.test(target)) return res.status(400).json({ error: '仅支持 http/https 链接' });
  // P0: 防 SSRF——拒内网/环回/链路本地/云元数据段（含 redirect 后重查）
  const blockSSRF = (u) => {
    try {
      const p = new URL(u);
      const h = p.hostname;
      if (/^127\./.test(h) || h === 'localhost' || h === '[::1]' || h === '::1' || h.endsWith('.local') || h.endsWith('.internal')) return true;
      const ip = h.replace(/^\[|\]$/g, '');
      const isPrivate = (s) => /^10\./.test(s) || /^192\.168\./.test(s) || /^172\.(1[6-9]|2\d|3[01])\./.test(s) || /^169\.254\./.test(s) || /^0\./.test(s) || /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(s);
      if (isPrivate(ip)) return true;
    } catch { return false; }
    return false;
  };
  if (blockSSRF(target)) return res.status(400).json({ error: '不允许抓取内网/本地地址' });
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(uid);
  const role = roleOf(u);
  const maxFile = role?.max_file_bytes || 0;
  // P0: 限量抓取（默认 1GB），流式写盘不进内存
  const cap = maxFile > 0 ? maxFile : 1024 * 1024 * 1024;
  const r = await fetch(target, { redirect: 'follow', signal: AbortSignal.timeout(300000) }).catch((e) => ({ error: e.message }));
  if (r.error || !r.ok) return res.status(502).json({ error: `抓取失败：${r.error || r.status}` });
  const loc = r.headers.get('location');
  if (loc) { const fu = new URL(loc, target).href; if (blockSSRF(fu)) return res.status(400).json({ error: '重定向到内网地址被拒' }); }
  // 流式限量写盘（不进内存 OOM）
  const me = db.prepare('SELECT * FROM users WHERE id=?').get(uid);
  const mime = r.headers.get('content-type') || 'application/octet-stream';
  const fname = safeName(name || target.split('/').filter(Boolean).pop() || 'imported');
  const stored = `${nanoid(16)}-${fname}`;
  const outPath = path.join(STORAGE_DIR, stored);
  const ws = fs.createWriteStream(outPath);
  let written = 0;
  try {
    for await (const chunk of r.body) {
      written += chunk.length;
      if (written > cap) { await new Promise((rej) => ws.destroy(new Error('cap'))); throw new Error('超限'); }
      ws.write(chunk);
    }
    await new Promise((res, rej) => { ws.end(() => res()); ws.on('error', rej); });
  } catch (e) {
    try { fs.unlinkSync(outPath); } catch {}
    if (written > cap) return res.status(413).json({ error: `超出本组单文件上限 ${fmtBytes(cap)}` });
    return res.status(502).json({ error: `抓取中断：${e.message}` });
  }
  if (usedBytes(uid) + written > userQuota(me)) { try { fs.unlinkSync(outPath); } catch {} return res.status(413).json({ error: '存储空间不足' }); }
  const pBind = (parent_id == null || parent_id === '') ? null : Number(parent_id);
  const ins = db.prepare(
    'INSERT INTO files (user_id, zone, original_name, stored_name, size, parent_id, is_folder, mime, kind, created_at, updated_at, rel_path) VALUES (?,?,?,?,?,?,0,?,?,?,?,?)'
  );
  const ir = ins.run(uid, zone === 'short' ? 'short' : 'long', fname, stored, written,
    pBind, mime, kindOf(mime, fname), nowIso(), nowIso(), fname);
  const fileId = Number(ir.lastInsertRowid);
  if (kindOf(mime, fname) === 'image') db.prepare('INSERT INTO images (user_id, file_id, token) VALUES (?,?,?)').run(uid, fileId, nanoid(14));
  logActivity(uid, 'import', fname, { url: target.slice(0, 160) });
  res.json({ file_id: fileId, name: fname, size: written, mime });
}));

// ---------- 下载 / 预览 ----------
app.get('/api/files/:id/download', auth, wrap((req, res) => {
  const uid = req.user.sub;
  const row = getOwned(uid, req.params.id);
  if (!row || row.is_folder) return res.status(404).json({ error: '文件不存在' });
  // P0#4: 防路径穿越——resolve 后必须仍在 STORAGE_DIR 内
  const abs = path.resolve(path.join(STORAGE_DIR, row.stored_name));
  if (!abs.startsWith(path.resolve(STORAGE_DIR) + path.sep)) return res.status(403).json({ error: '非法路径' });
  if (!fs.existsSync(abs)) return res.status(410).json({ error: '实体文件已丢失' });
  const mime = row.mime || 'application/octet-stream';
  const dangerous = DANGEROUS_MIME.has(mime) || DANGEROUS_EXT.test(row.original_name);
  // P1#7: 下载历史先记录（原在 return 后 = 死代码）
  try {
    db.prepare('INSERT INTO downloads (user_id, file_id, name, size, kind, from_share) VALUES (?,?,?,?,?,0)')
      .run(uid, row.id, row.original_name, row.size || 0, row.kind);
  } catch { /* 记录失败不阻断下载 */ }
  // P1#6: 危险/可执行类禁 inline（防浏览器自动渲染/执行），强制 attachment
  if (req.query.inline === '1' && !dangerous) {
    const limited = applySpeedLimitStart(res, uid, abs, mime, row.original_name);
    if (limited) return; // 限速流已接管
    res.setHeader('Content-Type', mime);
    res.setHeader('Content-Disposition', contentDisposition('inline', row.original_name));
    return res.sendFile(abs);
  }
  res.setHeader('Content-Type', dangerous ? 'application/octet-stream' : mime);
  res.setHeader('Content-Disposition', contentDisposition('attachment', row.original_name));
  const limited2 = applySpeedLimitStart(res, uid, abs, dangerous ? 'application/octet-stream' : mime, row.original_name);
  if (limited2) return;
  return res.sendFile(abs);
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

  // 递归收集，记录相对路径（P1#12: 限量防 OOM——最多 5000 文件 / 总 5GB）
  const MAX_ZIP_FILES = 5000, MAX_ZIP_BYTES = 5 * 1024 * 1024 * 1024;
  const entries = [];
  let zipBytes = 0;
  const walk = (id, prefix) => {
    if (entries.length >= MAX_ZIP_FILES) return;
    const f = db.prepare('SELECT * FROM files WHERE id=? AND user_id=? AND deleted_at IS NULL').get(id, uid);
    if (!f) return;
    const name = prefix ? `${prefix}/${f.original_name}` : f.original_name;
    if (f.is_folder) {
      const kids = db.prepare('SELECT id FROM files WHERE user_id=? AND parent_id=? AND deleted_at IS NULL').all(uid, f.id);
      if (!kids.length) { entries.push({ name: `${name}/.keep`, data: Buffer.alloc(0) }); return; }
      for (const k of kids) { if (entries.length < MAX_ZIP_FILES) walk(k.id, name); }
    } else {
      const abs = path.resolve(path.join(STORAGE_DIR, f.stored_name));
      if (abs.startsWith(path.resolve(STORAGE_DIR) + path.sep) && fs.existsSync(abs)) {
        const size = fs.statSync(abs).size;
        if (zipBytes + size > MAX_ZIP_BYTES) return; // 超总量截断
        zipBytes += size;
        entries.push({ name, data: fs.readFileSync(abs) });
      }
    }
  };
  for (const id of roots) walk(id, '');
  if (!entries.length) return res.status(404).json({ error: '内容为空' });
  if (zipBytes > MAX_ZIP_BYTES) return res.status(413).json({ error: '打包内容超过 5GB 上限，请分批下载' });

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
  const { target_id, expires_hours, password, max_saves, max_pwd_attempts } = req.body || {};
  const row = getOwned(uid, target_id);
  if (!row) return res.status(404).json({ error: '目标不存在' });
  const token = nanoid(14);
  const expiresAt = expires_hours ? db.prepare("SELECT datetime('now', ?) t").get(`+${Number(expires_hours)} hours`).t : null;
  db.prepare(
    'INSERT INTO shares (token, user_id, target_id, is_folder, password_hash, expires_at, max_saves, max_pwd_attempts) VALUES (?,?,?,?,?,?,?,?)'
  ).run(token, uid, row.id, row.is_folder ? 1 : 0, password ? bcrypt.hashSync(String(password), 8) : null,
    expiresAt, Math.max(0, Number(max_saves) || 0), Math.max(0, Number(max_pwd_attempts) || 0));
  db.prepare('UPDATE files SET share_count = COALESCE(share_count,0)+1 WHERE id=?').run(row.id);
  logActivity(uid, 'share', row.original_name);
  res.json({ token, url: `/s/${token}${password ? `?pwd=${encodeURIComponent(String(password))}` : ''}`, expires_at: expiresAt, has_password: !!password });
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
function shareOwner(share) {
  const u = db.prepare('SELECT id, display_name, email, tier, avatar, bio FROM users WHERE id=?').get(share.user_id);
  if (!u) return null;
  const role = db.prepare('SELECT name FROM roles WHERE tier=?').get(Number(u.tier ?? 0));
  return {
    name: u.display_name || u.email, avatar: u.avatar || null, bio: u.bio || '',
    tier: Number(u.tier ?? 0), role_name: role?.name || null,
  };
}

function publicShare(token) {
  const s = db.prepare('SELECT * FROM shares WHERE token=?').get(token);
  if (!s) return { error: 404 };
  if (s.expires_at && new Date(s.expires_at.replace(' ', 'T') + 'Z') < new Date()) return { error: 410, reason: '已过期' };
  // 保存次数失效
  if (s.max_saves > 0 && s.save_count >= s.max_saves) return { error: 410, reason: '保存次数已用完' };
  // 提取码校验次数失效
  if (s.max_pwd_attempts > 0 && s.pwd_attempts >= s.max_pwd_attempts) return { error: 410, reason: '提取码校验次数已用完' };
  return { share: s };
}

// 记录一次保存（下载/另存）
function recordShareSave(share) {
  db.prepare('UPDATE shares SET save_count = save_count + 1 WHERE id=?').run(share.id);
}
// 提取码校验失败计数
function recordPwdAttempt(share) {
  db.prepare('UPDATE shares SET pwd_attempts = pwd_attempts + 1 WHERE id=?').run(share.id);
}

// 公开目录树：递归生成（限 2000 节点），保留相对路径，与站内结构一致
function publicTree(share) {
  const meta = db.prepare('SELECT * FROM files WHERE id=?').get(share.target_id);
  if (!meta) return null;
  const out = {
    name: meta.original_name, is_folder: !!meta.is_folder, id: meta.id,
    size: meta.is_folder ? null : meta.size, mime: meta.mime, kind: meta.kind, created_at: meta.created_at,
    path: meta.original_name, children: meta.is_folder ? [] : undefined,
  };
  if (meta.is_folder) {
    const limit = { n: 0 };
    const walk = (parentId, prefix) => {
      const kids = db.prepare(
        "SELECT * FROM files WHERE parent_id=? AND user_id=? AND deleted_at IS NULL ORDER BY is_folder DESC, original_name"
      ).all(parentId, share.user_id);
      const arr = [];
      for (const k of kids) {
        if (limit.n >= 2000) break;
        limit.n += 1;
        const node = {
          name: k.original_name, is_folder: !!k.is_folder, id: k.id,
          size: k.is_folder ? null : k.size, mime: k.mime, kind: k.kind, created_at: k.created_at,
          path: `${prefix}/${k.original_name}`,
        };
        if (k.is_folder) node.children = walk(k.id, node.path);
        arr.push(node);
      }
      return arr;
    };
    out.children = walk(meta.id, meta.original_name);
  }
  return out;
}

app.get('/api/public/:token', wrap((req, res) => {
  // P2: 公开分享按 IP 限流（防爆破 token）
  const pk = `pub:${req.ip}`;
  if (makeLimiter(300, pk, res)) return res.status(429).json({ error: '请求过于频繁，请稍后再试' });
  const { share, error, reason } = publicShare(req.params.token);
  if (error) return res.status(error).json({ error: reason || (error === 410 ? '分享已失效' : '分享不存在') });
  const tree = publicTree(share);
  if (!tree) return res.status(404).json({ error: '内容已删除' });
  res.json({
    target: tree,
    is_folder: !!share.is_folder,
    has_password: !!share.password_hash,
    expires_at: share.expires_at,
    owner: shareOwner(share),
  });
}));

app.get('/api/public/:token/download', wrap((req, res) => {
  const { share, error, reason } = publicShare(req.params.token);
  if (error) return res.status(error).json({ error: reason || (error === 410 ? '分享已失效' : '分享不存在') });
  if (share.password_hash) {
    const pwd = String(req.query.password || '');
    if (!bcrypt.compareSync(pwd, share.password_hash)) {
      recordPwdAttempt(share);
      return res.status(401).json({ error: '提取码不正确' });
    }
  }
  let fileId = Number(req.query.file || share.target_id);
  // 目录分享：file 可以是子目录内文件 id，校验必须是 target 的后代
  if (share.is_folder && fileId !== Number(share.target_id)) {
    let cur = db.prepare('SELECT id, parent_id FROM files WHERE id=?').get(fileId);
    let ok = false;
    while (cur && cur.id !== Number(share.target_id)) {
      if (cur.parent_id === null) break;
      cur = db.prepare('SELECT id, parent_id FROM files WHERE id=?').get(cur.parent_id);
      if (cur && cur.id === Number(share.target_id)) ok = true;
    }
    if (!ok) return res.status(404).json({ error: '该文件不在分享范围内' });
  }
  const f = db.prepare('SELECT * FROM files WHERE id=? AND deleted_at IS NULL').get(fileId);
  if (!f || f.is_folder) return res.status(404).json({ error: '文件不存在' });
  const abs = path.join(STORAGE_DIR, f.stored_name);
  // P0: 防路径穿越——resolve 后必须仍在 STORAGE_DIR 内
  const resolved = path.resolve(abs);
  if (!resolved.startsWith(path.resolve(STORAGE_DIR) + path.sep) && resolved !== path.resolve(STORAGE_DIR)) return res.status(403).json({ error: '非法路径' });
  if (!fs.existsSync(resolved)) return res.status(410).json({ error: '实体文件已丢失' });
  recordShareSave(share); // 记录保存/下载次数
  // P0#1: 危险/可执行类禁 inline（公开下载与私有同防护），强制 attachment + octet-stream
  const pDangerous = DANGEROUS_MIME.has(f.mime) || DANGEROUS_EXT.test(f.original_name);
  if (req.query.inline === '1' && !pDangerous) {
    res.setHeader('Content-Type', f.mime || 'application/octet-stream');
    res.setHeader('Content-Disposition', contentDisposition('inline', f.original_name));
    return res.sendFile(resolved);
  }
  res.setHeader('Content-Type', pDangerous ? 'application/octet-stream' : (f.mime || 'application/octet-stream'));
  res.setHeader('Content-Disposition', contentDisposition('attachment', f.original_name));
  return res.sendFile(resolved);
}));

// ---------- 活动 ----------
app.get('/api/activity', auth, wrap((req, res) => {
  const rows = db.prepare('SELECT id, action, target, meta, created_at FROM activity WHERE user_id=? ORDER BY id DESC LIMIT 50').all(req.user.sub);
  res.json({ items: rows });
}));

// ---------- 公告形式（顶栏条 / 弹窗，可切换） ----------
app.get('/api/site/announce-mode', admin, wrap((req, res) => {
  res.json({ mode: setting('announcement_mode', 'bar') });
}));
app.post('/api/site/announce-mode', admin, wrap((req, res) => {
  const mode = (req.body || {}).mode === 'modal' ? 'modal' : 'bar';
  setSetting('announcement_mode', mode);
  res.json({ ok: true, mode });
}));

// ---------- 用户管理（管理员） ----------
app.post('/api/users', admin, wrap((req, res) => {
  const { email, password, display_name, is_admin, quota_gb, tier } = req.body || {};
  const mail = normEmail(email);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) return res.status(400).json({ error: '邮箱格式不正确' });
  if (!password || String(password).length < 6) return res.status(400).json({ error: '密码至少 6 位' });
  if (db.prepare('SELECT id FROM users WHERE lower(email)=?').get(mail)) return res.status(409).json({ error: '该邮箱已存在' });
  const r = db.prepare('INSERT INTO users (email, password_hash, is_admin, display_name, quota_bytes, tier) VALUES (?,?,?,?,?,?)').run(
    mail, bcrypt.hashSync(String(password), 10), is_admin ? 1 : 0, display_name ? String(display_name).slice(0, 40) : null,
    quota_gb ? Number(quota_gb) * 1024 * 1024 * 1024 : null, Number(tier ?? 1)
  );
  logActivity(req.user.sub, 'user_create', mail);
  notify(Number(r.lastInsertRowid), 'system', '账号已创建', '管理员为你开通了幻想云盘');
  res.json(db.prepare('SELECT id, email, display_name, is_admin, disabled, status, tier, quota_bytes, created_at FROM users WHERE id=?').get(Number(r.lastInsertRowid)));
}));

app.patch('/api/users/:id', admin, wrap((req, res) => {
  const id = Number(req.params.id);
  const target = db.prepare('SELECT * FROM users WHERE id=?').get(id);
  if (!target) return res.status(404).json({ error: '用户不存在' });
  const { password, disabled, is_admin, display_name, quota_gb, tier } = req.body || {};
  if (target.id === req.user.sub && disabled) return res.status(400).json({ error: '不能停用自己' });
  if (target.id === req.user.sub && is_admin === false) return res.status(400).json({ error: '不能撤销自己的管理员身份' });
  if (password) db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(bcrypt.hashSync(String(password), 10), id);
  if (disabled !== undefined) db.prepare('UPDATE users SET disabled=?, status=? WHERE id=?').run(disabled ? 1 : 0, disabled ? 'deactivated' : 'active', id);
  if (is_admin !== undefined) db.prepare('UPDATE users SET is_admin=? WHERE id=?').run(is_admin ? 1 : 0, id);
  if (display_name !== undefined) db.prepare('UPDATE users SET display_name=? WHERE id=?').run(String(display_name).slice(0, 40), id);
  if (quota_gb !== undefined) db.prepare('UPDATE users SET quota_bytes=? WHERE id=?').run(Number(quota_gb) * 1024 * 1024 * 1024, id);
  if (tier !== undefined) {
    if (!db.prepare('SELECT tier FROM roles WHERE tier=?').get(Number(tier))) return res.status(400).json({ error: '等级不存在' });
    db.prepare('UPDATE users SET tier=? WHERE id=?').run(Number(tier), id);
    notify(id, 'system', '身份组调整', `当前等级 lv${tier}`);
  }
  logActivity(req.user.sub, 'user_update', target.email);
  res.json({ ok: true });
}));

// ---------- 站长工具 ----------
app.get('/api/site', admin, wrap((req, res) => {
  res.json({
    settings: {
      register_open: setting('register_open', '1'),
      register_invite: setting('register_invite', '0'),
      register_review: setting('register_review', '0'),
      register_tier: setting('register_tier', '1'),
      cleanup_inactive_days: setting('cleanup_inactive_days', '0'),
      login_layout: setting('login_layout', 'split'),
      login_image: setting('login_image', ''),
      logo: setting('logo', ''),
      theme_default: setting('theme_default', 'light'),
      radius: setting('radius', '2'),
      background: setting('background', ''),
      announcement_text: setting('announcement_text', ''),
      modal_notice: setting('modal_notice', ''),
      // v8：品牌/背景多尺寸
      favicon: setting('favicon', ''),
      logo_lg: setting('logo_lg', ''),
      bg_global: setting('bg_global', ''),
      bg_files: setting('bg_files', ''),
      bg_login: setting('bg_login', ''),
      site_accent: setting('site_accent', ''),
      bg_opacity: setting('bg_opacity', '40'),
      panel_transparent: setting('panel_transparent', '0'),
      panel_opacity: setting('panel_opacity', '72'),
    },
    pending: db.prepare("SELECT id, email, display_name, tier, created_at FROM users WHERE status='pending' ORDER BY id").all(),
    invites: db.prepare('SELECT * FROM invites ORDER BY created_at DESC LIMIT 50').all(),
    redeems: db.prepare('SELECT * FROM redeem_codes ORDER BY created_at DESC LIMIT 50').all(),
    announcements: db.prepare('SELECT * FROM announcements ORDER BY id DESC LIMIT 20').all(),
  });
}));

app.post('/api/site/settings', admin, wrap((req, res) => {
  // P0#3: key 白名单，防任意 settings 写入
  const ALLOWED = new Set(['register_open','register_invite','register_review','register_tier','cleanup_inactive_days',
    'login_layout','login_image','logo','theme_default','radius','background','announcement_text','modal_notice',
    'favicon','logo_lg','bg_global','bg_files','bg_login','site_accent','bg_opacity','panel_transparent','panel_opacity']);
  for (const k of Object.keys(req.body || {})) {
    if (!ALLOWED.has(k)) continue;
    setSetting(k, (req.body)[k]);
  }
  res.json({ ok: true });
}));

app.post('/api/site/invites', admin, wrap((req, res) => {
  const { count = 1, max_use = 1, expires_hours = 0, target_tier = 0 } = req.body || {};
  const tier = Math.max(0, Math.min(10, Number(target_tier) || 0));
  const expiresAt = expires_hours ? db.prepare("SELECT datetime('now', ?) t").get(`+${Number(expires_hours)} hours`).t : null;
  const out = [];
  for (let i = 0; i < Math.min(50, Number(count)); i++) {
    const code = 'INV-' + nanoid(8).toUpperCase();
    db.prepare('INSERT INTO invites (code, created_by, target_tier, max_use, expires_at) VALUES (?,?,?,?,?)').run(code, req.user.sub, tier, Number(max_use), expiresAt);
    out.push(code);
  }
  res.json({ codes: out, target_tier: tier });
}));

app.post('/api/site/redeems', admin, wrap((req, res) => {
  const { count = 1, target_tier, max_use = 1, expires_hours = 0 } = req.body || {};
  const tier = Number(target_tier);
  if (!db.prepare('SELECT tier FROM roles WHERE tier=?').get(tier)) return res.status(400).json({ error: '目标等级不存在' });
  const expiresAt = expires_hours ? db.prepare("SELECT datetime('now', ?) t").get(`+${Number(expires_hours)} hours`).t : null;
  const out = [];
  for (let i = 0; i < Math.min(50, Number(count)); i++) {
    const code = 'RV-' + nanoid(8).toUpperCase();
    db.prepare('INSERT INTO redeem_codes (code, target_tier, max_use, expires_at, created_by) VALUES (?,?,?,?,?)').run(code, tier, Number(max_use), expiresAt, req.user.sub);
    out.push({ code, target_tier: tier });
  }
  res.json({ codes: out });
}));

app.post('/api/site/announce', admin, wrap((req, res) => {
  const { title, body, active_until } = req.body || {};
  if (!title) return res.status(400).json({ error: '缺少标题' });
  db.prepare('INSERT INTO announcements (title, body, active_until) VALUES (?,?,?)').run(String(title).slice(0, 80), String(body || '').slice(0, 2000), active_until || null);
  const users = db.prepare("SELECT id FROM users WHERE status='active'").all();
  for (const u of users) notify(u.id, 'announce', title, String(body || '').slice(0, 200));
  res.json({ ok: true });
}));

app.post('/api/site/review', admin, wrap((req, res) => {
  const { user_id, approve, tier } = req.body || {};
  const u = db.prepare("SELECT * FROM users WHERE id=? AND status='pending'").get(Number(user_id));
  if (!u) return res.status(404).json({ error: '用户不在待审状态' });
  if (approve) {
    db.prepare('UPDATE users SET status=?, tier=? WHERE id=?').run('active', Number(tier ?? u.tier), u.id);
    notify(u.id, 'review', '账号审核通过', `已开通 ${db.prepare('SELECT name FROM roles WHERE tier=?').get(Number(tier ?? u.tier))?.name || '账号'}`);
  } else {
    db.prepare("UPDATE users SET status='deactivated', disabled=1 WHERE id=?").run(u.id);
  }
  res.json({ ok: true });
}));

app.post('/api/site/silence', admin, wrap((req, res) => {
  const days = Number(setting('cleanup_inactive_days', '0'));
  if (!days) return res.json({ ok: true, deactivated: 0, note: '未开启静默清除' });
  const rows = db.prepare(
    "SELECT id FROM users WHERE status='active' AND is_admin=0 AND (last_login_at IS NULL OR last_login_at <= datetime('now', ?))"
  ).all(`-${days} days`);
  for (const r of rows) {
    db.prepare("UPDATE users SET status='deactivated', disabled=1 WHERE id=?").run(r.id);
    notify(r.id, 'system', '账号静默停用', `超过 ${days} 天未登录`);
  }
  res.json({ ok: true, deactivated: rows.length });
}));

const brandUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => { fs.mkdirSync(path.join(STORAGE_DIR, 'branding'), { recursive: true }); cb(null, path.join(STORAGE_DIR, 'branding')); },
    filename: (_req, file, cb) => cb(null, `brand-${Date.now()}-${safeName(file.originalname).replace(/[^\w.-]/g, '_')}`),
  }),
  limits: { fileSize: 8 * 1024 * 1024 },
});
app.post('/api/site/branding', admin, brandUpload.single('file'), wrap((req, res) => {
  const key = req.body?.key || 'logo';
  if (!req.file) return res.status(400).json({ error: '未收到文件' });
  setSetting(key, `/branding/${req.file.filename}`);
  res.json({ ok: true, url: `/branding/${req.file.filename}` });
}));
app.get('/branding/:file', (req, res) => {
  res.sendFile(path.join(STORAGE_DIR, 'branding', path.basename(req.params.file)));
});
// 公开：品牌资源（favicon/大图标/背景）——登录页与全站注入
app.get('/api/branding', (req, res) => {
  res.json({
    logo: setting('logo', ''),
    logo_lg: setting('logo_lg', ''),
    favicon: setting('favicon', ''),
    bg_global: setting('bg_global', ''),
    bg_files: setting('bg_files', ''),
    bg_login: setting('bg_login', ''),
    login_image: setting('login_image', ''),
    background: setting('background', ''),
    site_accent: setting('site_accent', ''),
    bg_opacity: Number(setting('bg_opacity', '40')),
    panel_transparent: setting('panel_transparent', '0'),
    panel_opacity: Number(setting('panel_opacity', '72')),
  });
});

// 用户列表带身份组
app.get('/api/users', admin, wrap((req, res) => {
  const rows = db.prepare('SELECT id, email, display_name, is_admin, disabled, status, tier, quota_bytes, created_at, last_login_at FROM users ORDER BY id').all();
  const out = rows.map((u) => ({
    ...u, is_admin: !!u.is_admin, disabled: !!u.disabled,
    role: db.prepare('SELECT name FROM roles WHERE tier=?').get(u.tier)?.name || '访客',
    used_bytes: usedBytes(u.id),
  }));
  res.json({ items: out });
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

// ---------- 全站空间查看（站长工具） ----------
app.get('/api/admin/storage', admin, wrap((req, res) => {
  // 磁盘总量（storage 所在文件系统）
  let disk = { total: 0, free: 0 };
  try { const st = fs.statfsSync ? fs.statfsSync(path.dirname(STORAGE_DIR)) : null; if (st) disk = { total: st.bsize * st.blocks, free: st.bsize * st.bavail }; } catch { /* 非 linux 忽略 */ }
  // 每用户占用 + 配额
  const users = db.prepare(`
    SELECT u.id, u.email, u.display_name, u.tier, u.quota_bytes,
      COALESCE((SELECT COUNT(*) FROM files f WHERE f.user_id=u.id AND f.is_folder=0 AND f.deleted_at IS NULL),0) file_cnt,
      COALESCE((SELECT SUM(f.size) FROM files f WHERE f.user_id=u.id AND f.is_folder=0 AND f.deleted_at IS NULL),0) used,
      COALESCE((SELECT SUM(f.size) FROM files f WHERE f.user_id=u.id AND f.deleted_at IS NOT NULL),0) trash
    FROM users u ORDER BY u.id
  `).all();
  const perUser = users.map((u) => {
    const q = u.quota_bytes || userQuota(db.prepare('SELECT * FROM users WHERE id=?').get(u.id));
    const quota = q === Number.MAX_SAFE_INTEGER ? 0 : q;
    return { ...u, quota, used_pct: quota ? Math.min(100, Math.round((u.used / quota) * 1000) / 10) : 0 };
  });
  // 全站按类型
  const byKind = db.prepare("SELECT COALESCE(kind,'other') k, COUNT(*) c, COALESCE(SUM(size),0) s FROM files WHERE is_folder=0 AND deleted_at IS NULL GROUP BY k ORDER BY s DESC").all();
  const totalUsed = db.prepare('SELECT COALESCE(SUM(size),0) s, COUNT(*) c FROM files WHERE is_folder=0 AND deleted_at IS NULL').get();
  const totalTrash = db.prepare('SELECT COALESCE(SUM(size),0) s FROM files WHERE deleted_at IS NOT NULL').get();
  res.json({ disk, total_used: totalUsed.s, total_files: totalUsed.c, total_trash_bytes: totalTrash.s, by_kind: byKind, users: perUser });
}));

// ---------- 全站文件管理（站长工具：跨用户列/删/移） ----------
app.get('/api/admin/files', admin, wrap((req, res) => {
  const limit = Math.min(500, Number(req.query.limit || 100));
  const q = String(req.query.q || '').trim();
  const owner = Number(req.query.owner_id) || 0;
  const type = String(req.query.type || ''); // file|folder|trash
  let where = 'f.is_folder=0';
  const params = [];
  if (type === 'folder') where = 'f.is_folder=1';
  if (type === 'trash') where = 'f.deleted_at IS NOT NULL';
  if (q) { where += ' AND f.original_name LIKE ?'; params.push('%' + q + '%'); }
  if (owner) { where += ' AND f.user_id=?'; params.push(owner); }
  const rows = db.prepare(`
    SELECT f.id, f.user_id, u.email, u.display_name, f.original_name, f.size, f.kind, f.rel_path, f.stored_name, f.deleted_at, f.created_at, f.is_folder
    FROM files f LEFT JOIN users u ON u.id=f.user_id
    WHERE ${where} ORDER BY f.id DESC LIMIT ?
  `).all(...params, limit);
  const cnt = db.prepare(`SELECT COUNT(*) c FROM files f LEFT JOIN users u ON u.id=f.user_id WHERE ${where.replace('f.is_folder=0','f.is_folder=0')}`).get(...params);
  res.json({ items: rows, total: q || owner || type !== 'file' ? cnt.c : null, limit });
}));

app.post('/api/admin/files/:id/force-delete', admin, wrap((req, res) => {
  const id = Number(req.params.id);
  const row = db.prepare('SELECT * FROM files WHERE id=?').get(id);
  if (!row) return res.status(404).json({ error: '文件不存在' });
  const ids = row.is_folder ? collectSubtree(row.user_id, id) : [id];
  hardDelete(row.user_id, ids);
  db.prepare('DELETE FROM activity WHERE user_id=? AND ref=?').run(row.user_id, String(id));
  logActivity(req.user.sub, 'admin_purge', row.original_name, { target_user: row.user_id, count: ids.length });
  res.json({ ok: true, deleted: ids.length });
}));

app.post('/api/admin/files/:id/move', admin, wrap((req, res) => {
  const id = Number(req.params.id);
  const row = db.prepare('SELECT * FROM files WHERE id=?').get(id);
  if (!row) return res.status(404).json({ error: '文件不存在' });
  const toUser = Number(req.body.user_id);
  if (!toUser) return res.status(400).json({ error: '目标用户无效' });
  const target = db.prepare('SELECT * FROM users WHERE id=?').get(toUser);
  if (!target) return res.status(400).json({ error: '目标用户不存在' });
  // 目标用户配额检查（移入）
  const quota = target.quota_bytes || userQuota(target);
  if (quota !== Number.MAX_SAFE_INTEGER) {
    const used = usedBytes(toUser);
    const ids = row.is_folder ? collectSubtree(row.user_id, id) : [id];
    const moveBytes = ids.reduce((a, i) => a + (db.prepare('SELECT size FROM files WHERE id=?').get(i)?.size || 0), 0);
    if (used + moveBytes > quota) return res.status(400).json({ error: `目标用户配额不足（缺 ${(moveBytes - (quota - used)) / 1048576 | 0} MB）` });
  }
  const ids = row.is_folder ? collectSubtree(row.user_id, id) : [id];
  const tx = db.transaction(() => {
    for (const i of ids) {
      db.prepare('UPDATE files SET user_id=?, rel_path=? WHERE id=?').run(toUser, req.body.rel_path || row.rel_path, i);
      db.prepare('UPDATE images SET user_id=? WHERE file_id=?').run(toUser, i);
    }
  });
  tx();
  logActivity(req.user.sub, 'admin_move', row.original_name, { from: row.user_id, to: toUser, count: ids.length });
  res.json({ ok: true, moved: ids.length });
}));

// ---------- 下载历史 ----------
app.get('/api/downloads', auth, wrap((req, res) => {
  const uid = req.user.sub;
  const limit = Math.min(200, Number(req.query.limit || 100));
  const rows = db.prepare('SELECT * FROM downloads WHERE user_id=? ORDER BY id DESC LIMIT ?').all(uid, limit);
  res.json({ items: rows });
}));

// ---------- 身份组管理（站长） ----------
app.get('/api/roles/manage', admin, wrap((req, res) => {
  const rows = db.prepare('SELECT * FROM roles ORDER BY tier').all();
  res.json({ items: rows });
}));
app.post('/api/roles/manage', admin, wrap((req, res) => {
  const b = req.body || {};
  const tier = Number(b.tier);
  if (!Number.isInteger(tier) || tier < 0 || tier > 99) return res.status(400).json({ error: '等级须为 0-99 的整数' });
  const quotaBytes = b.quota_gb === 0 ? 0 : Number(b.quota_gb || 0) * 1073741824;
  const maxfBytes = Number(b.max_file_mb || 0) * 1048576;
  const trashDays = b.trash_days === undefined ? 30 : Number(b.trash_days);
  db.prepare(`INSERT INTO roles (tier, name, quota_bytes, short_zone, short_max_ttl, max_file_bytes, upload_speed, download_speed, trash_days, image_host, share_limit, can_manage, can_activity)
             VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
             ON CONFLICT(tier) DO UPDATE SET name=excluded.name, quota_bytes=excluded.quota_bytes, short_zone=excluded.short_zone, short_max_ttl=excluded.short_max_ttl,
             max_file_bytes=excluded.max_file_bytes, upload_speed=excluded.upload_speed, download_speed=excluded.download_speed, trash_days=excluded.trash_days, image_host=excluded.image_host, share_limit=excluded.share_limit, can_manage=excluded.can_manage, can_activity=excluded.can_activity`)
    .run(tier, b.name || `lv${tier}`, quotaBytes, b.short_zone ? 1 : 0, Number(b.short_max_ttl || 30),
      maxfBytes, Number(b.upload_speed || 0), Number(b.download_speed || 0), trashDays,
      b.image_host === undefined ? 0 : Number(b.image_host), b.share_limit === undefined ? 0 : Number(b.share_limit),
      b.can_manage ? 1 : 0, b.can_activity ? 1 : 0);
  res.json({ ok: true, tier });
}));
app.delete('/api/roles/manage/:tier', admin, wrap((req, res) => {
  const tier = Number(req.params.tier);
  if (tier <= 10) return res.status(400).json({ error: '预置档（lv0-10）不可删除' });
  const used = db.prepare('SELECT COUNT(*) c FROM users WHERE tier=?').get(tier).c;
  if (used) return res.status(400).json({ error: `该组有 ${used} 个用户，请先调整用户等级` });
  db.prepare('DELETE FROM roles WHERE tier=?').run(tier);
  res.json({ ok: true });
}));

// ---------- 站点联系信息（站长设置 / 公开读取） ----------
app.get('/api/site/contact', (req, res) => {
  res.json({
    wechat: setting('site_wechat', ''),
    wechat_qr: setting('site_wechat_qr', ''),
    qq: setting('site_qq', ''),
    qq_qr: setting('site_qq_qr', ''),
    notice: setting('site_site_notice', ''),
  });
});
app.post('/api/site/contact', admin, wrap((req, res) => {
  const b = req.body || {};
  for (const k of ['site_wechat', 'site_wechat_qr', 'site_qq', 'site_qq_qr', 'site_site_notice']) {
    if (b[k] !== undefined) setSetting(k, String(b[k]));
  }
  res.json({ ok: true });
}));

// ---------- 头像上传（用户资料） ----------
const avatarUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => { fs.mkdirSync(path.join(STORAGE_DIR, 'avatars'), { recursive: true }); cb(null, path.join(STORAGE_DIR, 'avatars')); },
    filename: (_req, _file, cb) => cb(null, `av-${Date.now()}-${nanoid(6)}.jpg`),
  }),
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => (/^image\//.test(file.mimetype) ? cb(null, true) : cb(new Error('仅图片'))),
});
app.post('/api/auth/avatar', auth, avatarUpload.single('file'), wrap((req, res) => {
  if (!req.file) return res.status(400).json({ error: '未收到图片' });
  const url = `/avatars/${req.file.filename}`;
  db.prepare('UPDATE users SET avatar=? WHERE id=?').run(url, req.user.sub);
  res.json({ ok: true, avatar: url });
}));
app.get('/avatars/:file', (req, res) => {
  res.sendFile(path.join(STORAGE_DIR, 'avatars', path.basename(req.params.file)));
});

// ---------- 站长消息（用户→站长 / 站长回复） ----------
app.post('/api/messages', auth, wrap((req, res) => {
  const { subject, body } = req.body || {};
  if (!body || !String(body).trim()) return res.status(400).json({ error: '内容不能为空' });
  const r = db.prepare('INSERT INTO messages (user_id, subject, body) VALUES (?,?,?)').run(req.user.sub, String(subject || '').slice(0, 80), String(body).slice(0, 2000));
  notify(req.user.sub, 'site', '消息已提交站长', `「${subject || '反馈'}」已送达，等待回复`);
  res.json({ ok: true, id: Number(r.lastInsertRowid) });
}));
app.get('/api/messages', auth, wrap((req, res) => {
  const uid = req.user.sub;
  const mine = db.prepare('SELECT id, subject, body, read, reply, reply_at, created_at FROM messages WHERE user_id=? ORDER BY id DESC LIMIT 50').all(uid);
  const unread = db.prepare("SELECT COUNT(*) c FROM messages WHERE user_id=? AND (reply IS NULL OR reply='')").get(uid).c;
  res.json({ items: mine, unread });
}));
// 站长侧：查看全部用户消息 + 回复
app.get('/api/site/messages', admin, wrap((req, res) => {
  const rows = db.prepare(
    'SELECT m.*, u.display_name, u.email FROM messages m JOIN users u ON u.id=m.user_id ORDER BY m.id DESC LIMIT 200'
  ).all();
  res.json({ items: rows });
}));
app.post('/api/site/messages/:id/reply', admin, wrap((req, res) => {
  const id = Number(req.params.id);
  const m = db.prepare('SELECT * FROM messages WHERE id=?').get(id);
  if (!m) return res.status(404).json({ error: '消息不存在' });
  const reply = String((req.body || {}).reply || '');
  db.prepare('UPDATE messages SET reply=?, reply_at=?, read=1 WHERE id=?').run(reply, nowIso(), id);
  notify(m.user_id, 'site', '站长已回复你的消息', reply.slice(0, 80));
  res.json({ ok: true });
}));

app.get('/api/health', (req, res) => res.json({ ok: true, uptime: process.uptime(), version: '3.1.0' }));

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
