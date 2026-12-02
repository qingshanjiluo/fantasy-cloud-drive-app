import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

/* ---------------- 图标（1.4px 线性，统一 16px 网格） ---------------- */
const paths = {
  folder: 'M2 5.5A1.5 1.5 0 0 1 3.5 4h3l1.5 2h4.5A1.5 1.5 0 0 1 14 7.5v5A1.5 1.5 0 0 1 12.5 14h-9A1.5 1.5 0 0 1 2 12.5z',
  file: 'M4 2h5l3 3v9H4zM9 2v3h3',
  image: 'M2.5 3.5h11v9h-11zM2.5 10l3-3 2.5 2.5L10 7l3.5 3.5M5 6.5a.8.8 0 1 0 0-1.6.8.8 0 0 0 0 1.6',
  video: 'M2.5 3.5h7.5v9H2.5zM10 6.5l3.5-2v7l-3.5-2',
  audio: 'M6 11V4l6-1.2v7M6 11a1.6 1.6 0 1 1-1.6-1.6M12 9.8a1.6 1.6 0 1 1-1.6-1.6',
  pdf: 'M4 2h5l3 3v9H4zM9 2v3h3M5.6 11.4c1.2-.4 2-1.6 2.3-3 .2-1 .1-1.8-.3-2-.5-.2-.9.4-.7 1.4.3 1.4 1.3 2.6 2.4 3',
  archive: 'M3 4h10v9H3zM3 7h10M7 4v3M9 7v2M9 10.5v1',
  text: 'M4 2.5h8v11H4zM6 5.5h4M6 8h4M6 10.5h2.5',
  doc: 'M4 2h5l3 3v9H4zM9 2v3h3M6 8h4M6 10.5h4',
  other: 'M8 2.5 3 13h10z',
  star: 'M8 2.6l1.7 3.5 3.8.5-2.8 2.7.7 3.8L8 11.3l-3.4 1.8.7-3.8L2.5 6.6l3.8-.5z',
  trash: 'M3.5 4.5h9M6 4.5V3h4v1.5M5 4.5l.6 9h4.8l.6-9',
  refresh: 'M5.5 7.5a3.5 3.5 0 1 1 1 3.5M11.5 7.5A3.5 3.5 0 0 1 5 9M5.5 4.5v3h3M11.5 11.5v-3h-3',
  database: 'M3 5c0-1.1 2.2-2 5-2s5 .9 5 2-2.2 2-5 2-5-.9-5-2zM3 5v6c0 1.1 2.2 2 5 2s5-.9 5-2V5M3 8c0 1.1 2.2 2 5 2s5-.9 5-2',
  search: 'M7 2.5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9zM10.4 10.4L14 14',
  upload: 'M8 11V3M4.8 6.2 8 3l3.2 3.2M3 13h10',
  download: 'M8 3v8M4.8 7.8 8 11l3.2-3.2M3 13h10',
  plus: 'M8 3v10M3 8h10',
  grid: 'M3 3h4v4H3zM9 3h4v4H9zM3 9h4v4H3zM9 9h4v4H9z',
  list: 'M3 4.5h10M3 8h10M3 11.5h10',
  users: 'M6 8a2.4 2.4 0 1 0 0-4.8A2.4 2.4 0 0 0 6 8zM2 13.5c0-2.2 1.8-3.6 4-3.6s4 1.4 4 3.6M11 4.2a2.2 2.2 0 0 1 0 4.3M11.6 9.9c1.6.3 2.6 1.6 2.6 3.6',
  settings: 'M8 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM8 2.5v1.6M8 11.9v1.6M2.5 8h1.6M11.9 8h1.6M4.1 4.1l1.1 1.1M10.8 10.8l1.1 1.1M11.9 4.1l-1.1 1.1M5.2 10.8l-1.1 1.1',
  share: 'M6 8.6 10 6M6 7.4 10 10M11.5 4.4a1.7 1.7 0 1 1 0 3.4 1.7 1.7 0 0 1 0-3.4zM4.5 6.3a1.7 1.7 0 1 1 0 3.4 1.7 1.7 0 0 1 0-3.4zM11.5 8.2a1.7 1.7 0 1 1 0 3.4 1.7 1.7 0 0 1 0-3.4z',
  clock: 'M8 2.5a5.5 5.5 0 1 1 0 11 5.5 5.5 0 0 1 0-11zM8 4.8V8l2.4 1.6',
  activity: 'M2 8h3l2-5 3 10 2-5h2',
  close: 'M4 4l8 8M12 4l-8 8',
  check: 'M3 8.5 6.2 12 13 4.5',
  chevron: 'M6 4l4 4-4 4',
  move: 'M3 8h10M9.5 4.5 13 8l-3.5 3.5',
  sun: 'M8 10.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4zM8 1.8v1.4M8 12.8v1.4M1.8 8h1.4M12.8 8h1.4M3.6 3.6l1 1M11.4 11.4l1 1M12.4 3.6l-1 1M4.6 11.4l-1 1',
  moon: 'M12.5 9.5A5.5 5.5 0 0 1 6.5 3.5a5.5 5.5 0 1 0 6 6z',
  eye: 'M1.8 8S4 4.2 8 4.2 14.2 8 14.2 8S12 11.8 8 11.8 1.8 8 1.8 8zM8 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  logo: 'M3 4.5h10v8H3zM3 7h10M6 4.5V3M10 4.5V3',
  crop: 'M4 1h7v2H2v7h2V4m0 0h9v9H9v-2',
};

export function Icon({ name, size = 16, className = '', strokeWidth = 1.4, filled = false }) {
  const d = paths[name] || paths.file;
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className={className} aria-hidden="true">
      <path
        d={d}
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill={filled ? 'currentColor' : 'none'}
      />
    </svg>
  );
}

export const kindIcon = (kind, isFolder) => (isFolder ? 'folder' : {
  image: 'image', video: 'video', audio: 'audio', pdf: 'pdf', archive: 'archive', text: 'text', doc: 'doc',
}[kind] || 'file');

/* ---------------- Toast ---------------- */
const ToastCtx = createContext(null);
export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const push = useCallback((message, type = 'info') => {
    const id = Math.random().toString(36).slice(2);
    setItems((prev) => [...prev, { id, message, type }]);
    setTimeout(() => setItems((prev) => prev.filter((t) => t.id !== id)), 3600);
  }, []);
  const value = useMemo(() => ({
    info: (m) => push(m, 'info'),
    ok: (m) => push(m, 'ok'),
    err: (m) => push(m, 'err'),
  }), [push]);
  return (
    <ToastCtx.Provider value={value}>
      {children}
      <div className="fixed bottom-5 right-5 z-[120] flex flex-col gap-2">
        {items.map((t) => (
          <div
            key={t.id}
            className="fade-up flex max-w-[340px] items-start gap-2 border bg-surface px-3.5 py-2.5 text-[12.5px] shadow-s2"
            style={{
              borderColor: t.type === 'err' ? 'var(--danger)' : t.type === 'ok' ? 'var(--brass)' : 'var(--hair-strong)',
            }}
          >
            <span style={{ color: t.type === 'err' ? 'var(--danger)' : 'var(--brass)' }}>
              <Icon name={t.type === 'err' ? 'close' : 'check'} size={13} />
            </span>
            <span className="text-ink">{t.message}</span>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

/* ---------------- Confirm ---------------- */
const ConfirmCtx = createContext(null);
export function ConfirmProvider({ children }) {
  const [state, setState] = useState(null);
  const confirm = useCallback((opts) => new Promise((resolve) => setState({ ...opts, resolve })), []);
  const close = (v) => { state?.resolve(v); setState(null); };
  return (
    <ConfirmCtx.Provider value={confirm}>
      {children}
      {state && (
        <div className="fixed inset-0 z-[130] grid place-items-center bg-black/35 p-4" onClick={() => close(false)}>
          <div className="fade-up card w-full max-w-[400px] p-6 shadow-s2" onClick={(e) => e.stopPropagation()}>
            <div className="serif text-[17px]">{state.title || '确认操作'}</div>
            <p className="mt-2 text-[13px] text-muted">{state.message}</p>
            <div className="mt-6 flex justify-end gap-2">
              <button className="btn btn-ghost" onClick={() => close(false)}>取消</button>
              <button
                className={`btn ${state.danger ? 'btn-danger' : 'btn-primary'}`}
                onClick={() => close(true)}
              >
                {state.confirmText || '确认'}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmCtx.Provider>
  );
}
export const useConfirm = () => useContext(ConfirmCtx);

/* ---------------- Modal ---------------- */
export function Modal({ open, onClose, title, children, width = 460, footer }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[110] grid place-items-center bg-black/35 p-4" onClick={onClose}>
      <div className="fade-up card shadow-s2" style={{ width, maxWidth: '100%' }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-hair px-6 py-4">
          <h3 className="serif text-[16px]">{title}</h3>
          <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="关闭"><Icon name="close" size={14} /></button>
        </div>
        <div className="px-6 py-5">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-hair px-6 py-3.5">{footer}</div>}
      </div>
    </div>
  );
}

/* ---------------- 外部点击关闭 ---------------- */
export function useOutside(ref, handler) {
  useEffect(() => {
    const fn = (e) => { if (ref.current && !ref.current.contains(e.target)) handler(); };
    document.addEventListener('mousedown', fn);
    return () => document.removeEventListener('mousedown', fn);
  }, [ref, handler]);
}

/* ---------------- 菜单 ---------------- */
export function Menu({ anchor, items, onClose }) {
  const ref = useRef(null);
  useOutside(ref, onClose);
  if (!anchor) return null;
  return (
    <div
      ref={ref}
      className="fade-up fixed z-[115] min-w-[168px] border border-hair bg-surface py-1 shadow-s2"
      style={{ top: anchor.y, left: anchor.x }}
    >
      {items.map((it) => (
        <button
          key={it.label}
          className="flex w-full items-center gap-2 px-3 py-2 text-left text-[12.5px] hover:bg-brasstint"
          style={{ color: it.danger ? 'var(--danger)' : 'var(--ink)' }}
          onClick={() => { onClose(); it.onClick(); }}
          disabled={it.disabled}
        >
          <Icon name={it.icon || 'chevron'} size={13} />
          {it.label}
        </button>
      ))}
    </div>
  );
}

export { paths };
