import React from 'react';
import { Icon } from '../ui.jsx';
import { fmtSize } from '../api.js';

const fmtEta = (sec) => {
  if (sec == null || !isFinite(sec) || sec <= 0) return '';
  if (sec < 60) return Math.ceil(sec) + 's';
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  if (m < 60) return m + 'm' + (s ? ' ' + s + 's' : '');
  return Math.floor(m / 60) + 'h ' + (m % 60) + 'm';
};

export function UploadPanel({ uploads, onCancel, onRetry, onClose, net }) {
  if (!uploads.length) return null;
  const total = uploads.length;
  const done = uploads.filter((u) => u.status === 'done').length;
  const active = uploads.some((u) => u.status === 'uploading');
  const reconnecting = uploads.some((u) => u.net === 'reconnect') || net?.degraded;

  return (
    <div className="fixed bottom-5 left-1/2 z-[105] w-[420px] -translate-x-1/2 border border-hair bg-surface shadow-s2">
      <div className="flex items-center justify-between border-b border-hair px-4 py-2.5">
        <div className="flex items-center gap-2">
          <span className={active ? 'text-brass' : 'text-muted'}><Icon name="upload" size={13} /></span>
          <span className="text-[12.5px]">
            上传队列 <span className="mono text-muted">{done}/{total}</span>
          </span>
          {reconnecting && (
            <span className="flex items-center gap-1 border border-[var(--brass)] bg-[var(--brass-tint)] px-1.5 py-0.5 rounded-full text-[10px]">
              <span className="h-1 w-1 rounded-full" style={{ background: 'var(--brass)', animation: 'pulse 1s infinite' }} />网络不稳·自动续传
            </span>
          )}
        </div>
        <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="收起"><Icon name="close" size={12} /></button>
      </div>
      <div className="max-h-[220px] overflow-auto">
        {uploads.map((u) => (
          <div key={u.id} className="border-b border-hair px-4 py-2 last:border-0">
            <div className="flex items-center justify-between gap-3">
              <span className="truncate text-[12px]" title={u.name}>{u.name}</span>
              <span className="mono flex-none text-[10.5px] text-muted">
                {u.status === 'done' ? '完成' : u.status === 'error' ? '失败' : u.status === 'canceled' ? '已取消' : `${u.progress}%`}
              </span>
            </div>
            <div className="mt-1.5 h-[2px] w-full bg-hair">
              <div
                className="h-[2px] transition-all duration-200"
                style={{
                  width: `${u.status === 'done' ? 100 : u.progress}%`,
                  background: u.status === 'error' ? 'var(--danger)' : 'var(--brass)',
                }}
              />
            </div>
            <div className="mt-1 flex items-center justify-between">
              <span className="mono text-[10px] text-muted">
                {fmtSize(u.size)}
                {u.chunked && u.speed > 0 ? ` · ${(u.speed / 1024 / 1024).toFixed(1)} MB/s · 分片 ${u.part}/${u.parts}${u.eta ? ' · 剩 ' + fmtEta(u.eta) : ''}` : u.chunked ? ` · 分片 ${u.part || 0}/${u.parts}${u.eta ? ' · 剩 ' + fmtEta(u.eta) : ''}` : ''}
              </span>
              <div className="flex gap-1">
                {u.status === 'error' && (u.uid ? (
                  <button className="btn btn-ghost btn-sm" onClick={() => onRetry(u)}>断点续传</button>
                ) : (
                  <button className="btn btn-ghost btn-sm" onClick={() => onRetry(u)}>重试</button>
                ))}
                {u.status === 'uploading' && <button className="btn btn-ghost btn-sm" onClick={() => onCancel(u)}>取消</button>}
                {u.error && <span className="text-[10px]" style={{ color: 'var(--danger)' }}>{u.error}</span>}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
