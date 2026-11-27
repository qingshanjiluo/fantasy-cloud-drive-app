import React, { useEffect, useRef, useState } from 'react';
import { Icon } from '../ui.jsx';
import { api, fmtSize, fmtTime, token } from '../api.js';

export function Preview({ item, items, onClose, onNavigate, onShare, onDownload, onHost }) {
  const [text, setText] = useState('');
  const [loadingText, setLoadingText] = useState(false);
  const boxRef = useRef(null);

  useEffect(() => {
    if (!item) return;
    let alive = true;
    const isText = ['text', 'doc'].includes(item.kind);
    if (isText && !item.is_folder) {
      setLoadingText(true);
      api.get(`/api/files/${item.id}/download?inline=1`)
        .then((t) => alive && setText(String(t).slice(0, 200000)))
        .catch(() => alive && setText('（无法预览此文件）'))
        .finally(() => alive && setLoadingText(false));
    } else {
      setText('');
    }
    return () => { alive = false; };
  }, [item]);

  useEffect(() => {
    if (!item) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') onNavigate(1);
      if (e.key === 'ArrowLeft') onNavigate(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [item, onClose, onNavigate]);

  if (!item) return null;
  const url = `/api/files/${item.id}/download?inline=1&t=${encodeURIComponent(token.get())}`;
  const idx = items.findIndex((x) => x.id === item.id);

  return (
    <div className="fixed inset-0 z-[100] flex bg-black/55" onClick={onClose}>
      <div
        className="slide-in ml-auto flex h-full w-full max-w-[880px] flex-col bg-surface shadow-s2"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 头部 */}
        <div className="flex items-start justify-between gap-4 border-b border-hair px-6 py-4">
          <div className="min-w-0">
            <div className="eyebrow">预览 · {idx + 1} / {items.length}</div>
            <h3 className="mt-1 truncate serif text-[17px]" title={item.original_name}>{item.original_name}</h3>
            <div className="mt-1 flex gap-3 mono text-[10.5px] text-muted">
              <span>{fmtSize(item.size)}</span>
              <span>{fmtTime(item.created_at)}</span>
              <span>{item.mime || '未知类型'}</span>
            </div>
          </div>
          <div className="flex flex-none items-center gap-1">
            <button className="btn btn-ghost btn-sm" title="上一项" onClick={() => onNavigate(-1)}>←</button>
            <button className="btn btn-ghost btn-sm" title="下一项" onClick={() => onNavigate(1)}>→</button>
            {item.kind === 'image' && item.image_token && (
              <button className="btn btn-sm" onClick={() => onHost?.(item)}><Icon name="share" size={12} />复制图床</button>
            )}
            <button className="btn btn-sm" onClick={() => onShare(item)}><Icon name="share" size={12} />分享</button>
            <button className="btn btn-sm" onClick={() => onDownload(item)}><Icon name="download" size={12} />下载</button>
            <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="关闭"><Icon name="close" size={14} /></button>
          </div>
        </div>

        {/* 内容 */}
        <div ref={boxRef} className="flex flex-1 items-center justify-center overflow-auto bg-surface2 p-6">
          {item.kind === 'image' && <img src={url} alt={item.original_name} className="max-h-full max-w-full object-contain shadow-s1" />}
          {item.kind === 'video' && <video src={url} controls className="max-h-full max-w-full bg-black" />}
          {item.kind === 'audio' && (
            <div className="w-full max-w-[420px] text-center">
              <span className="text-brass"><Icon name="audio" size={40} strokeWidth={1} /></span>
              <audio src={url} controls className="mt-6 w-full" />
            </div>
          )}
          {item.kind === 'pdf' && <iframe title="pdf" src={url} className="h-full w-full border border-hair bg-white" />}
          {(item.kind === 'text' || item.kind === 'doc') && (
            <pre className="mono h-full w-full overflow-auto whitespace-pre-wrap break-words border border-hair bg-surface p-5 text-[12px] leading-[1.7]">
              {loadingText ? '载入中 ···' : text || '（空文件）'}
            </pre>
          )}
          {['archive', 'other'].includes(item.kind) && (
            <div className="text-center">
              <span className="text-muted"><Icon name="archive" size={44} strokeWidth={1} /></span>
              <p className="mt-5 text-[13px]">此类型不支持在线预览</p>
              <button className="btn btn-primary mt-4" onClick={() => onDownload(item)}>下载查看</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
