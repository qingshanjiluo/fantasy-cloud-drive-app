import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export function getJwtSecret() {
  let secret = process.env.JWT_SECRET;
  if (!secret) {
    // 自愈：缺失时生成随机强密钥并写入 .env（本地开发）
    secret = crypto.randomBytes(48).toString('hex');
    const envPath = path.resolve(process.cwd(), '.env');
    let env = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : '';
    env = env.replace(/^JWT_SECRET=.*\n?/m, '');
    fs.writeFileSync(envPath, env + `JWT_SECRET=${secret}\n`);
    process.env.JWT_SECRET = secret;
    console.log('[auth] JWT_SECRET 缺失，已生成随机强密钥并写入 .env');
  }
  return secret;
}

export function signToken(user) {
  return jwt.sign({ sub: user.id, email: user.email, is_admin: !!user.is_admin }, getJwtSecret(), {
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  });
}

export function requireAuth(req, res, next) {
  const h = req.headers.authorization || '';
  // 浏览器直连预览（<img>/<video>/<iframe>）无法带自定义头，允许 ?t= 传递
  const token = h.startsWith('Bearer ') ? h.slice(7) : req.query?.t || null;
  if (!token) return res.status(401).json({ error: 'unauthorized' });
  try {
    req.user = jwt.verify(token, getJwtSecret());
    next();
  } catch {
    res.status(401).json({ error: 'token invalid or expired' });
  }
}

export function requireAdmin(req, res, next) {
  if (!req.user || !req.user.is_admin) return res.status(403).json({ error: 'admin only' });
  next();
}
