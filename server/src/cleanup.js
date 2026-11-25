// 定时清理任务：物理删除到期短存文件（惰性删除之外的 Cron 兜底）
import db from './db.js';
import fs from 'node:fs';
import path from 'node:path';

const STORAGE_DIR = process.env.STORAGE_DIR || path.resolve(process.cwd(), '..', 'storage');

function purgeExpired() {
  const rows = db.prepare(
    `SELECT id, stored_name FROM files WHERE zone='short' AND expires_at IS NOT NULL AND expires_at <= datetime('now')`
  ).all();
  for (const r of rows) {
    const p = path.join(STORAGE_DIR, r.stored_name);
    db.prepare('DELETE FROM files WHERE id = ?').run(r.id);
    if (fs.existsSync(p)) fs.unlinkSync(p);
    console.log(`[cleanup] 已物理删除到期文件 id=${r.id} ${r.stored_name}`);
  }
  if (rows.length) console.log(`[cleanup] 本轮清理 ${rows.length} 个文件`);
}

let timer = null;
export function startCleanup(intervalMs = 60 * 60 * 1000) {
  purgeExpired(); // 启动时立即跑一次
  timer = setInterval(purgeExpired, intervalMs);
  timer.unref?.();
  console.log(`[cleanup] Cron 定时清理已启动（${intervalMs / 60000} 分钟一次）`);
}

export function stopCleanup() {
  if (timer) clearInterval(timer);
}

// 惰性删除：查询/下载时校验过期
export function lazilyPurgeUser(userId) {
  const rows = db.prepare(
    `SELECT id, stored_name FROM files WHERE user_id = ? AND zone='short' AND expires_at IS NOT NULL AND expires_at <= datetime('now')`
  ).all(userId);
  for (const r of rows) {
    const p = path.join(STORAGE_DIR, r.stored_name);
    db.prepare('DELETE FROM files WHERE id = ?').run(r.id);
    if (fs.existsSync(p)) fs.unlinkSync(p);
  }
  return rows.length;
}
