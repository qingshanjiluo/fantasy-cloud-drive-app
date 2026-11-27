import React, { useEffect, useState } from 'react';
import { Icon, Modal, useToast } from '../ui.jsx';
import { api, fmtSize } from '../api.js';

/* ---------- 新建目录 ---------- */
export function NewFolderDialog({ open, onClose, onCreate, zone, ttl, parentName }) {
  const [name, setName] = useState('');
  useEffect(() => { if (open) setName(''); }, [open]);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="新建目录"
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>取消</button>
          <button className="btn btn-primary" disabled={!name.trim()} onClick={() => onCreate(name.trim())}>创建</button>
        </>
      }
    >
      <label className="block">
        <span className="eyebrow">目录名称</span>
        <input
          className="input mt-2"
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && name.trim() && onCreate(name.trim())}
          placeholder="例如：项目资料"
        />
      </label>
      <p className="mt-3 text-[11.5px] text-muted">
        将创建在{parentName || '当前所在位置'} · {zone === 'short' ? `短存区（${ttl || '1d'} 后自动清除）` : '长存区'}
      </p>
    </Modal>
  );
}

/* ---------- 重命名 ---------- */
export function RenameDialog({ open, onClose, item, onRename }) {
  const [name, setName] = useState('');
  useEffect(() => { if (open && item) setName(item.original_name); }, [open, item]);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="重命名"
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>取消</button>
          <button className="btn btn-primary" disabled={!name.trim()} onClick={() => onRename(name.trim())}>保存</button>
        </>
      }
    >
      <input
        className="input"
        autoFocus
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && name.trim() && onRename(name.trim())}
      />
    </Modal>
  );
}

/* ---------- 移动 / 复制 ---------- */
export function MoveDialog({ open, onClose, onMove, excludeIds = [], copyMode = false }) {
  const [tree, setTree] = useState([]);
  const [target, setTarget] = useState(null);

  useEffect(() => {
    if (!open) return;
    api.get('/api/folders/tree').then((d) => setTree(d.items || [])).catch(() => setTree([]));
    setTarget(null);
  }, [open]);

  const banned = new Set(excludeIds.map(Number));
  const byParent = (pid) => tree.filter((f) => (f.parent_id ?? null) === pid && !banned.has(f.id));

  const Node = ({ node, depth }) => (
    <>
      <button
        className="flex w-full items-center gap-2 py-1.5 text-left text-[12.5px] hover:text-brass"
        style={{ paddingLeft: 8 + depth * 16, color: target === node.id ? 'var(--brass)' : 'var(--ink)' }}
        onClick={() => setTarget(node.id)}
      >
        <Icon name="folder" size={13} />
        <span className="truncate">{node.original_name}</span>
        {target === node.id && <Icon name="check" size={11} />}
      </button>
      {byParent(node.id).map((c) => <Node key={c.id} node={c} depth={depth + 1} />)}
    </>
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={copyMode ? '复制到' : '移动到'}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>取消</button>
          <button className="btn btn-primary" onClick={() => onMove(target)}>{copyMode ? '复制到这里' : '移动到此处'}</button>
        </>
      }
    >
      <div className="max-h-[300px] overflow-auto border border-hair">
        <button
          className="flex w-full items-center gap-2 border-b border-hair px-2 py-2 text-left text-[12.5px]"
          style={{ color: target === null ? 'var(--brass)' : 'var(--ink)' }}
          onClick={() => setTarget(null)}
        >
          <Icon name="logo" size={13} /> 根目录
          {target === null && <Icon name="check" size={11} />}
        </button>
        {byParent(null).map((n) => <Node key={n.id} node={n} depth={0} />)}
      </div>
    </Modal>
  );
}

/* ---------- 从链接存入 ---------- */
export function UrlImportDialog({ open, onClose, onImported, parent }) {
  const [url, setUrl] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const toast = useToast();

  useEffect(() => { if (open) { setUrl(''); setName(''); setMsg(''); } }, [open]);

  const run = async () => {
    setBusy(true); setMsg('抓取中 ···');
    try {
      const r = await api.post('/api/import', { url: url.trim(), name: name.trim() || undefined, parent_id: parent || null });
      toast.ok(`已存入 ${r.name}（${fmtSize(r.size)}）`);
      onImported?.();
      onClose();
    } catch (e) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="从链接存入网盘"
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>取消</button>
          <button className="btn btn-primary" disabled={busy || !url} onClick={run}>{busy ? '抓取中 ···' : '存入'}</button>
        </>
      }
    >
      <label className="block">
        <span className="eyebrow">公网文件链接</span>
        <input className="input mt-2" autoFocus value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://example.com/file.png" />
      </label>
      <label className="mt-3 block">
        <span className="eyebrow">保存为（可选）</span>
        <input className="input mt-2" value={name} onChange={(e) => setName(e.target.value)} placeholder="默认取链接末段" />
      </label>
      <p className="mt-3 text-[11.5px] text-muted">服务端直接抓取并入库，保留原文件；单文件上限由你的身份组决定。</p>
      {msg && <p className="mt-2 text-[12px]" style={{ color: msg === '抓取中 ···' ? 'var(--brass)' : 'var(--danger)' }}>{msg}</p>}
    </Modal>
  );
}

/* ---------- 分享 ---------- */
export function ShareDialog({ open, onClose, item, onCreated }) {
  const [hours, setHours] = useState('0');
  const [password, setPassword] = useState('');
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (open) { setResult(null); setPassword(''); setHours('0'); setErr(''); }
  }, [open]);

  const create = async () => {
    setBusy(true); setErr('');
    try {
      const r = await api.post('/api/shares', {
        target_id: item.id,
        expires_hours: Number(hours) || null,
        password: password || null,
      });
      setResult(r);
      onCreated?.(r);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const link = result ? `${window.location.origin}/s/${result.token}` : '';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="创建分享链接"
      footer={result ? (
        <>
          <button className="btn btn-ghost" onClick={onClose}>完成</button>
          <button className="btn btn-primary" onClick={() => { navigator.clipboard?.writeText(link); }}>复制链接</button>
        </>
      ) : (
        <>
          <button className="btn btn-ghost" onClick={onClose}>取消</button>
          <button className="btn btn-primary" disabled={busy} onClick={create}>{busy ? '生成中 ···' : '生成链接'}</button>
        </>
      )}
    >
      {result ? (
        <div>
          <p className="text-[12.5px] text-muted">任何人都可凭此链接访问（无需登录）：</p>
          <div className="mono mt-2 break-all border border-hair bg-surface2 px-3 py-2 text-[12px]">{link}</div>
          {result.has_password && <p className="mt-2 text-[11.5px] text-brass">已设置提取码</p>}
          {result.expires_at && <p className="mt-1 text-[11.5px] text-muted">有效期至 {result.expires_at}</p>}
        </div>
      ) : (
        <>
          <p className="text-[12.5px] text-muted">
            分享对象：<span className="text-ink">{item?.original_name}</span>
          </p>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <label className="block">
              <span className="eyebrow">有效期</span>
              <select className="select mt-2" value={hours} onChange={(e) => setHours(e.target.value)}>
                <option value="0">永久</option>
                <option value="1">1 小时</option>
                <option value="24">1 天</option>
                <option value="168">7 天</option>
                <option value="720">30 天</option>
              </select>
            </label>
            <label className="block">
              <span className="eyebrow">提取码（可选）</span>
              <input className="input mt-2" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="留空则无" />
            </label>
          </div>
          {err && <p className="mt-3 text-[12px]" style={{ color: 'var(--danger)' }}>{err}</p>}
        </>
      )}
    </Modal>
  );
}
