import React, { useEffect, useState } from 'react';
import { api, fmtSize, fmtTime } from '../api.js';
import { Icon, ToastProvider } from '../ui.jsx';

function ShareInner({ token }) {
  const [meta, setMeta] = useState(null);
  const [err, setErr] = useState('');
  const [pwd, setPwd] = useState('');
  const [pwdErr, setPwdErr] = useState('');

  useEffect(() => {
    const q = new URLSearchParams(location.search);
    setPwd(q.get('password') || '');
    api.get(`/api/public/${token}`)
      .then(setMeta)
      .catch((e) => setErr(e.message));
  }, [token]);

  const needPwd = meta?.has_password && !pwd;

  const submitPwd = () => {
    const q = new URLSearchParams(location.search);
    q.set('password', pwd);
    history.replaceState(null, '', `${location.pathname}?${q.toString()}`);
    setPwdErr('');
  };

  const dl = (fileId, inline) => {
    if (meta?.has_password && !pwd) { setPwdErr('请先输入提取码'); return; }
    const base = `/api/public/${token}/download?file=${fileId}${inline ? '&inline=1' : ''}${meta?.has_password ? `&password=${encodeURIComponent(pwd)}` : ''}`;
    window.open(base, '_blank');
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

  if (!meta) {
    return <div className="grid min-h-screen place-items-center bg-ivory mono text-[12px] text-muted">载入中 ···</div>;
  }

  const list = meta.is_folder ? meta.children : [meta.target];

  return (
    <div className="min-h-screen bg-ivory">
      <header className="sticky top-0 border-b border-hair bg-surface px-6 py-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="text-brass"><Icon name="logo" size={16} /></span>
            <span className="eyebrow">Fantasy Cloud · 分享</span>
          </div>
          <div className="mono text-[10.5px] text-muted">
            {meta.expires_at ? `有效期至 ${fmtTime(meta.expires_at)}` : '永久有效'}
          </div>
        </div>
        <h1 className="serif mt-3 text-[22px]">{meta.target?.original_name || '分享内容'}</h1>
      </header>

      <main className="mx-auto max-w-[900px] px-6 py-8">
        {meta.has_password && (
          <div className="card mb-6 p-6">
            <h2 className="eyebrow">提取码</h2>
            <div className="mt-3 flex gap-2">
              <input className="input" value={pwd} onChange={(e) => setPwd(e.target.value)} placeholder="输入提取码" onKeyDown={(e) => e.key === 'Enter' && submitPwd()} />
              <button className="btn btn-primary" onClick={submitPwd}>使用</button>
            </div>
            {pwdErr && <p className="mt-2 text-[12px]" style={{ color: 'var(--danger)' }}>{pwdErr}</p>}
          </div>
        )}

        <div className="card overflow-hidden">
          <div className="row row-head" style={{ gridTemplateColumns: '1fr 80px 130px 110px', cursor: 'default' }}>
            <div>名称</div><div className="text-right">大小</div><div className="text-right">时间</div><div className="text-right">操作</div>
          </div>
          {list.map((f) => (
            <div key={f.id} className="row" style={{ gridTemplateColumns: '1fr 80px 130px 110px' }}>
              <div className="flex items-center gap-2.5 truncate">
                <span className={f.is_folder ? 'text-brass' : 'text-muted'}><Icon name={f.is_folder ? 'folder' : 'file'} size={15} /></span>
                <span className="truncate text-[13px]">{f.original_name}</span>
              </div>
              <div className="text-right mono text-[11px] text-muted">{f.is_folder ? '—' : fmtSize(f.size)}</div>
              <div className="text-right mono text-[10.5px] text-muted">{fmtTime(f.created_at)}</div>
              <div className="text-right">
                {!f.is_folder && <button className="btn btn-ghost btn-sm" onClick={() => dl(f.id)} disabled={needPwd}>下载</button>}
              </div>
            </div>
          ))}
          {!list.length && <div className="py-14 text-center text-[12.5px] text-muted">目录为空</div>}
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
