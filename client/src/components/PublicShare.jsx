import React, { useEffect, useState } from 'react';
import { api, fmtSize, fmtTime } from '../api.js';
import { Icon, ToastProvider } from '../ui.jsx';

function NodeRow({ node, depth, token, hasPassword, pwd, onPwd, kindIconName }) {
  const [open, setOpen] = useState(depth === 0);
  const dl = (f, inline) => {
    const base = `/api/public/${token}/download?file=${f.id}${inline ? '&inline=1' : ''}${hasPassword ? `&password=${encodeURIComponent(pwd)}` : ''}`;
    window.open(base, '_blank');
  };
  const needPwd = hasPassword && !pwd;
  return (
    <>
      <div className="row" style={{ gridTemplateColumns: '1fr 80px 130px 110px', paddingLeft: 12 + depth * 16, cursor: node.is_folder ? 'pointer' : 'default' }} onClick={() => node.is_folder && setOpen(!open)}>
        <div className="flex items-center gap-2.5 truncate">
          {node.is_folder && <span className="text-muted"><Icon name="chevron" size={10} className={open ? 'rotate-90 transition-transform' : 'transition-transform'} /></span>}
          <span className={node.is_folder ? 'text-brass' : 'text-muted'}><Icon name={kindIconName(node)} size={15} /></span>
          <span className="truncate text-[13px]">{node.name}</span>
        </div>
        <div className="text-right mono text-[11px] text-muted">{node.is_folder ? '目录' : fmtSize(node.size)}</div>
        <div className="text-right mono text-[10.5px] text-muted">{fmtTime(node.created_at)}</div>
        <div className="text-right" onClick={(e) => e.stopPropagation()}>
          {!node.is_folder && <button className="btn btn-ghost btn-sm" onClick={() => dl(node)} disabled={needPwd}>下载</button>}
          {node.is_folder && node.children?.length > 0 && <span className="mono text-[10px] text-muted">{node.children.length}</span>}
        </div>
      </div>
      {node.is_folder && open && (node.children || []).map((c) => (
        <NodeRow key={c.id} node={c} depth={depth + 1} token={token} hasPassword={hasPassword} pwd={pwd} onPwd={onPwd} kindIconName={kindIconName} />
      ))}
    </>
  );
}

function kindIconName(node) {
  if (node.is_folder) return 'folder';
  return { image: 'image', video: 'video', audio: 'audio', pdf: 'pdf', doc: 'doc', text: 'text', archive: 'archive' }[node.kind] || 'file';
}

function ShareInner({ token }) {
  const [meta, setMeta] = useState(null);
  const [err, setErr] = useState('');
  const [pwd, setPwd] = useState('');

  useEffect(() => {
    const q = new URLSearchParams(location.search);
    setPwd(q.get('password') || '');
    api.get(`/api/public/${token}`).then(setMeta).catch((e) => setErr(e.message || '分享不可用'));
  }, [token]);

  const submitPwd = () => {
    const q = new URLSearchParams(location.search);
    q.set('password', pwd);
    history.replaceState(null, '', `${location.pathname}?${q.toString()}`);
  };

  if (err) {
    return (
      <div className="grid min-h-screen place-items-center bg-ivory">
        <div className="card w-[320px] p-8 text-center">
          <Icon name="close" size={22} />
          <h1 className="serif mt-4 text-[18px]">分享不可用</h1>
          <p className="mt-2 text-[12.5px] text-muted">{err}</p>
        </div>
      </div>
    );
  }
  if (!meta) return <div className="grid min-h-screen place-items-center bg-ivory mono text-[12px] text-muted">载入中 ···</div>;

  const hasPassword = !!meta.has_password;
  const root = meta.target;

  return (
    <div className="min-h-screen bg-ivory">
      <header className="sticky top-0 border-b border-hair bg-surface px-6 py-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="text-brass"><Icon name="logo" size={16} /></span>
            <span className="eyebrow">Fantasy Cloud · 分享</span>
          </div>
          <div className="mono text-[10.5px] text-muted">{meta.expires_at ? `有效期至 ${fmtTime(meta.expires_at)}` : '永久有效'}</div>
        </div>
        <h1 className="serif mt-3 text-[22px]">{root.name}</h1>
      </header>

      <main className="mx-auto max-w-[900px] px-6 py-8">
        {hasPassword && (
          <div className="card mb-6 p-6">
            <h2 className="eyebrow">提取码</h2>
            <div className="mt-3 flex gap-2">
              <input className="input" value={pwd} onChange={(e) => setPwd(e.target.value)} placeholder="输入提取码" onKeyDown={(e) => e.key === 'Enter' && submitPwd()} />
              <button className="btn btn-primary" onClick={submitPwd}>使用</button>
            </div>
          </div>
        )}

        <div className="card overflow-hidden">
          <div className="row row-head" style={{ gridTemplateColumns: '1fr 80px 130px 110px', cursor: 'default' }}>
            <div>名称</div><div className="text-right">大小</div><div className="text-right">时间</div><div className="text-right">操作</div>
          </div>
          <NodeRow node={root} depth={0} token={token} hasPassword={hasPassword} pwd={pwd} onPwd={submitPwd} kindIconName={kindIconName} />
        </div>
      </main>
    </div>
  );
}

export function PublicShare({ token }) {
  return (
    <ToastProvider>
      <ShareInner token={token} />
    </ToastProvider>
  );
}
