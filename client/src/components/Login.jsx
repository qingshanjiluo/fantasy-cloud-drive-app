import React, { useState } from 'react';
import { api, token } from '../api.js';
import { Icon } from '../ui.jsx';

export function Login({ onDone }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      const data = await api.post('/api/auth/login', { email, password });
      token.set(data.token);
      onDone(data.user);
    } catch (ex) {
      setErr(ex.message || '登录失败');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen bg-ivory">
      {/* 左：品牌陈述 */}
      <aside className="hidden w-[46%] flex-col justify-between border-r border-hair bg-surface px-14 py-12 lg:flex">
        <div className="flex items-center gap-2.5">
          <span className="text-brass"><Icon name="logo" size={18} /></span>
          <span className="eyebrow">Fantasy Cloud</span>
        </div>

        <div>
          <h1 className="serif text-[46px] leading-[1.15] tracking-tight">
            你的文件,
            <br />
            安静地存放。
          </h1>
          <p className="mt-6 max-w-[380px] text-[13.5px] leading-[1.8] text-muted">
            长存与短存两区并行。长存区永久保存；短存区按 1 小时至 30 天自动清除。
            私有部署，不开放注册，账号由管理员统一发放。
          </p>

          <div className="mt-12 grid grid-cols-3 gap-px border border-hair bg-hair">
            {[
              ['双区存储', '长存 / 短存'],
              ['指纹校验', 'JWT + bcrypt'],
              ['私有部署', '无公开注册'],
            ].map(([t, s]) => (
              <div key={t} className="bg-surface px-4 py-5">
                <div className="text-[12.5px]">{t}</div>
                <div className="mt-1 text-[11px] text-muted mono">{s}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="eyebrow">EST. 2026 · PRIVATE INSTANCE</div>
      </aside>

      {/* 右：登录表单 */}
      <main className="flex flex-1 items-center justify-center px-6">
        <form onSubmit={submit} className="w-full max-w-[352px]">
          <div className="mb-1 flex items-center gap-2 lg:hidden">
            <span className="text-brass"><Icon name="logo" size={16} /></span>
            <span className="eyebrow">Fantasy Cloud</span>
          </div>
          <h2 className="serif text-[26px]">进入云盘</h2>
          <p className="mt-1.5 text-[12.5px] text-muted">使用管理员分配的邮箱账号登录。</p>

          <label className="mt-8 block">
            <span className="eyebrow">邮箱</span>
            <input
              className="input mt-2"
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
            />
          </label>

          <label className="mt-4 block">
            <span className="eyebrow">密码</span>
            <input
              className="input mt-2"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
            />
          </label>

          {err && (
            <div className="mt-4 border-l-2 py-1 pl-3 text-[12px]" style={{ borderColor: 'var(--danger)', color: 'var(--danger)' }}>
              {err}
            </div>
          )}

          <button className="btn btn-primary mt-7 w-full justify-center py-2.5" disabled={busy}>
            {busy ? '验证中 ···' : '进入'}
          </button>

          <p className="mt-5 text-center text-[11px] text-muted">
            忘记密码请联系实例管理员重置
          </p>
        </form>
      </main>
    </div>
  );
}
