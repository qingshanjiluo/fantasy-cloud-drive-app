// 定时清理：短存到期物理删除 + 回收站超期清空（惰性删除之外的 Cron 兜底）
import db from './db.js';
import fs from 'node:fs';
import path from 'node:path';

const STORAGE_DIR = process.env.STORAGE_DIR || path.resolve(process.cwd(), '..', 'storage');

function unlinkStored(stored) {
  if (!stored) return;
  const p = path.join(STORAGE_DIR, stored);
  try { if (fs.existsSync(p)) fs.unlinkSync(p); } catch { /* 忽略 */ }
}

function purgeExpired() {
  const rows = db.prepare(
    `SELECT id, stored_name FROM files WHERE zone='short' AND expires_at IS NOT NULL AND expires_at <= datetime('now')`
  ).all();
  for (const r of rows) {
    db.prepare('DELETE FROM files WHERE id=?').run(r.id);
    unlinkStored(r.stored_name);
  }
  if (rows.length) console.log(`[cleanup] 到期短存已清理 ${rows.length} 个`);
  return rows.length;
}

function purgeTrash(days) {
  const rows = db.prepare(
    `SELECT id, stored_name FROM files WHERE deleted_at IS NOT NULL AND deleted_at <= datetime('now', ?)`
  ).all(`-${Number(days) || 30} days`);
  for (const r of rows) {
    db.prepare('DELETE FROM shares WHERE target_id=?').run(r.id);
    db.prepare('DELETE FROM files WHERE id=?').run(r.id);
    unlinkStored(r.stored_name);
  }
  if (rows.length) console.log(`[cleanup] 回收站超期已清理 ${rows.length} 项`);
  return rows.length;
}

let timer = null;
export function startCleanup(intervalMs = 60 * 60 * 1000, trashDays = 30) {
  const run = () => { purgeExpired(); purgeTrash(trashDays); };
  run();
  timer = setInterval(run, intervalMs);
  timer.unref?.();
  console.log(`[cleanup] 定时清理已启动（${Math.round(intervalMs / 60000)} 分钟一次，回收站保留 ${trashDays} 天）`);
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
    db.prepare('DELETE FROM files WHERE id = ?').run(r.id);
    unlinkStored(r.stored_name);
  }
  return rows.length;
}
