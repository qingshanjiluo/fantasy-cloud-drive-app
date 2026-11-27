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
  const [q, setQ] = useState(() => new URLSearchParams(location.search));
  const [pwd, setPwd] = useState(q.get('pwd') || q.get('password') || '');

  useEffect(() => {
    api.get(`/api/public/${token}`).then(setMeta).catch((e) => setErr(e.message || '分享不可用'));
  }, [token]);

  const hasPassword = !!meta?.has_password;
  const pwdOk = !hasPassword || !pwd; // 未设提取码或已填则放行
  const root = meta?.target;

  if (err) {
    return (
      <div className="grid min-h-screen place-items-center bg-ivory">
        <div className="card w-[340px] p-8 text-center">
          <Icon name="close" size={22} />
          <h1 className="serif mt-4 text-[18px]">分享不可用</h1>
          <p className="mt-2 text-[12.5px] text-muted">{err}</p>
        </div>
      </div>
    );
  }
  if (!meta) return <div className="grid min-h-screen place-items-center bg-ivory mono text-[12px] text-muted">载入中 ···</div>;

  // 分享人信息头
  const owner = meta.owner || {};
  const submitPwd = () => {
    const nq = new URLSearchParams(location.search);
    nq.set('pwd', pwd);
    history.replaceState(null, '', `${location.pathname}?${nq.toString()}`);
  };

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
      </header>

      <main className="mx-auto max-w-[900px] px-6 py-8">
        {/* 分享人信息 + 提取框（百度网盘式） */}
        <div className="card mb-6 p-6">
          <div className="flex items-center gap-4">
            {owner.avatar
              ? <img src={owner.avatar} alt="" className="h-[56px] w-[56px] rounded-full border border-hair object-cover" />
              : <div className="grid h-[56px] w-[56px] place-items-center rounded-full border border-hair bg-brasstint text-brass"><Icon name="users" size={22} /></div>}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="serif text-[16px]">{owner.name || '匿名分享'}</span>
                {owner.role_name && <span className="mono text-[10px] text-brass">lv{owner.tier} · {owner.role_name}</span>}
              </div>
              {owner.bio && <p className="mt-1 truncate text-[11.5px] text-muted">{owner.bio}</p>}
            </div>
            <div className="flex-none text-right">
              <div className="serif text-[20px]">{root?.name}</div>
              <div className="mono text-[10px] text-muted">{meta.is_folder ? '目录' : fmtSize(root?.size)}</div>
            </div>
          </div>

          {hasPassword && !pwdOk && (
            <div className="mt-5 border-t border-hair pt-4">
              <div className="eyebrow">提取码</div>
              <div className="mt-2 flex gap-2">
                <input className="input" value={pwd} onChange={(e) => setPwd(e.target.value)} placeholder="输入提取码" autoFocus
                  onKeyDown={(e) => e.key === 'Enter' && submitPwd()} />
                <button className="btn btn-primary" onClick={submitPwd}>提取</button>
              </div>
              <p className="mt-1.5 text-[11px] text-muted">输入提取码后才能查看与下载分享内容。</p>
            </div>
          )}
        </div>

        {(!hasPassword || pwdOk) && (
          <div className="card overflow-hidden">
            <div className="row row-head" style={{ gridTemplateColumns: '1fr 80px 130px 110px', cursor: 'default' }}>
              <div>名称</div><div className="text-right">大小</div><div className="text-right">时间</div><div className="text-right">操作</div>
            </div>
            {root && <NodeRow node={root} depth={0} token={token} hasPassword={hasPassword} pwd={pwd} kindIconName={kindIconName} />}
          </div>
        )}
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
