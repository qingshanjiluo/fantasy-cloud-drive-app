import React, { useEffect, useState } from 'react';
import { api, token } from '../api.js';
import { Icon } from '../ui.jsx';
import { useBrand } from '../brand.js';

export function Login({ onDone }) {
  const b = useBrand();
  const [mode, setMode] = useState('login'); // login | register
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [invite, setInvite] = useState('');
  const [display, setDisplay] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [site, setSite] = useState({});

  // 站长配置（公开读取：布局/图/注册开关）
  useEffect(() => {
    api.get('/api/announcements').catch(() => ({}));
    // 站点外观：走匿名端点 /api/roles + 本地常量；register 开关通过尝试 register 探测
    api.get('/api/roles').then((d) => setSite({ roles: d.items })).catch(() => {});
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      if (mode === 'login') {
        const data = await api.post('/api/auth/login', { email, password });
        token.set(data.token);
        if (data.pending) {
          setErr('账号待审核，请等待管理员审批（期间无法进入）');
          setBusy(false);
          return;
        }
        onDone(data.user);
      } else {
        const data = await api.post('/api/auth/register', { email, password, invite, display_name: display });
        if (data.pending) setErr('注册已提交，等待管理员审核');
        else {
          token.set('');
          setErr('注册成功，请登录');
          setMode('login');
        }
      }
    } catch (ex) {
      setErr(ex.message || '操作失败');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen bg-ivory">
      {/* 左：品牌陈述（split 布局） */}
      <aside className="hidden w-[46%] flex-col justify-between border-r border-hair bg-surface px-14 py-12 lg:flex" style={{ backgroundImage: b.bg_login ? `url(${b.bg_login})` : undefined, backgroundSize: 'cover', backgroundPosition: 'center' }}>
        <div className="flex items-center gap-2.5">
          {b.logo_lg ? <img src={b.logo_lg} alt="" className="h-[34px] w-[34px] object-contain" /> : <span className="text-brass"><Icon name="logo" size={22} /></span>}
          <span className="eyebrow">Fantasy Cloud</span>
        </div>

        <div>
          <h1 className="serif text-[46px] leading-[1.15] tracking-tight">
            你的文件,
            <br />
            安静地存放。
          </h1>
          <p className="mt-6 max-w-[380px] text-[13.5px] leading-[1.8] text-muted">
            长存与短存两区并行。分片断点上传，图床直链，身份组 lv0–lv10 权限分层。
            私有部署，账号由管理员发放或开放注册。
          </p>
          <div className="mt-12 grid grid-cols-3 gap-px border border-hair bg-hair">
            {[
              ['分片断点', '20MB+ 自动续传'],
              ['身份组', 'lv0 – lv10'],
              ['图床直链', '<img> 即贴'],
            ].map(([t, s]) => (
              <div key={t} className="bg-surface px-4 py-5">
                <div className="text-[12.5px]">{t}</div>
                <div className="mono mt-1 text-[10.5px] text-muted">{s}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="eyebrow">EST. 2026 · PRIVATE INSTANCE</div>
      </aside>

      {/* 右：表单 */}
      <main className="flex flex-1 items-center justify-center px-6">
        <form onSubmit={submit} className="w-full max-w-[352px]">
          <h2 className="serif text-[26px]">{mode === 'login' ? '进入云盘' : '注册新账号'}</h2>
          <p className="mt-1.5 text-[12.5px] text-muted">
            {mode === 'login' ? '使用管理员分配的邮箱账号登录。' : '注册成功后按站点策略开通。'}
          </p>

          {mode === 'login' ? (
            <>
              <label className="mt-8 block">
                <span className="eyebrow">邮箱</span>
                <input className="input mt-2" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" />
              </label>
              <label className="mt-4 block">
                <span className="eyebrow">密码</span>
                <input className="input mt-2" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" />
              </label>
            </>
          ) : (
            <>
              <label className="mt-6 block">
                <span className="eyebrow">邮箱</span>
                <input className="input mt-2" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
              </label>
              <label className="mt-3 block">
                <span className="eyebrow">密码（≥6 位）</span>
                <input className="input mt-2" type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} />
              </label>
              <label className="mt-3 block">
                <span className="eyebrow">显示名（可选）</span>
                <input className="input mt-2" value={display} onChange={(e) => setDisplay(e.target.value)} />
              </label>
              <label className="mt-3 block">
                <span className="eyebrow">邀请码（如站点要求）</span>
                <input className="input mt-2" value={invite} onChange={(e) => setInvite(e.target.value)} placeholder="INV-xxxxxxxx" />
              </label>
            </>
          )}

          {err && (
            <div className="mt-4 border-l-2 py-1 pl-3 text-[12px]" style={{ borderColor: 'var(--danger)', color: 'var(--danger)' }}>{err}</div>
          )}

          <button className="btn btn-primary mt-7 w-full justify-center py-2.5" disabled={busy}>
            {busy ? '处理中 ···' : mode === 'login' ? '进入' : '注册'}
          </button>

          <div className="mt-5 flex items-center justify-between text-[11px] text-muted">
            <button type="button" className="hover:text-brass" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setErr(''); }}>
              {mode === 'login' ? '注册新账号 →' : '← 返回登录'}
            </button>
            <span>忘记密码请联系管理员</span>
          </div>
        </form>
      </main>
    </div>
  );
}
