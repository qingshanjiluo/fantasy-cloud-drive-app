import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Login } from './components/Login.jsx';
import { DropZone } from './components/DropZone.jsx';
import { FileList } from './components/FileList.jsx';

// API 基址：同源（后端静态托管前端时为空）；跨域部署时构建期注入 VITE_API_BASE
const API_BASE = import.meta.env?.VITE_API_BASE || '';

const api = {
  token: localStorage.getItem('fcd_token') || null,
  set(token) {
    this.token = token;
    if (token) localStorage.setItem('fcd_token', token);
    else localStorage.removeItem('fcd_token');
  },
  async req(method, url, body) {
    const isForm = body instanceof FormData;
    const headers = {};
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    // 关键：JSON 必须显式声明 Content-Type，否则 fetch 默认 text/plain，express.json() 不解析 → req.body 空
    if (body !== undefined && body !== null && !isForm) headers['Content-Type'] = 'application/json';
    const res = await fetch(API_BASE + url, {
      method,
      headers,
      body: isForm ? body : body !== undefined && body !== null ? JSON.stringify(body) : undefined,
    });
    if (res.status === 401) {
      // 仅当本次请求带了 token 才清空登录态；登录接口自身的 401 是「账号或密码错误」
      if (this.token) this.set(null);
      const msg = (await res.json().catch(() => ({}))).error;
      const err = new Error(msg || '账号或密码错误');
      err.status = 401;
      throw err;
    }
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || res.statusText);
    return res.json();
  },
};

export default function App() {
  const [loggedIn, setLoggedIn] = useState(false);
  const [user, setUser] = useState(null);
  const [zone, setZone] = useState('long');
  const [ttl, setTtl] = useState('1d');
  const [uploading, setUploading] = useState(0);

  const refresh = useCallback(async () => {
    try {
      const u = await api.req('GET', '/api/auth/me');
      setUser(u.user);
      setLoggedIn(true);
    } catch {
      setLoggedIn(false);
    }
  }, []);

  useEffect(() => {
    if (api.token) refresh();
  }, [refresh]);

  if (!loggedIn) return <Login onOk={(u) => { setUser(u); setLoggedIn(true); }} api={api} />;

  const onUploaded = async (zoneSel, ttlSel, files, onProgress) => {
    const fd = new FormData();
    files.forEach((f) => fd.append('files', f));
    fd.append('zone', zoneSel);
    if (zoneSel === 'short') fd.append('ttl', ttlSel);
    setUploading((n) => n + 1);
    try {
      await api.req('POST', '/api/files', fd);
    } finally {
      setUploading((n) => n - 1);
    }
    onProgress?.(100);
    window.dispatchEvent(new Event('fcd:refresh'));
  };

  return (
    <div className="min-h-screen bg-ink text-white">
      <header className="flex items-center justify-between border-b border-hair px-6 py-4">
        <h1 className="text-sm font-bold tracking-[0.3em] text-amber">幻想云盘</h1>
        <div className="flex items-center gap-4">
          <span className="font-mono text-xs text-white/50">{user?.email}</span>
          <button
            onClick={() => { api.set(null); setLoggedIn(false); }}
            className="border border-hair px-3 py-1 font-mono text-xs text-white/60 hover:text-accent"
          >
            退出
          </button>
        </div>
      </header>

      <DropZone onUploaded={onUploaded} zone={zone} ttl={ttl} />

      <section className="mx-auto max-w-4xl px-6 py-8">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex gap-2">
            {['long', 'short'].map((z) => (
              <button
                key={z}
                onClick={() => setZone(z)}
                className={`border px-4 py-1.5 font-mono text-xs ${
                  zone === z ? 'border-accent text-accent' : 'border-hair text-white/50'
                }`}
              >
                {z === 'long' ? '长存区' : '短存区'}
              </button>
            ))}
            {zone === 'short' && (
              <select
                value={ttl}
                onChange={(e) => setTtl(e.target.value)}
                className="border border-hair bg-ink px-2 py-1 font-mono text-xs text-white/70"
              >
                <option value="1h">1小时</option>
                <option value="1d">1天</option>
                <option value="7d">7天</option>
                <option value="30d">30天</option>
              </select>
            )}
          </div>
          {uploading > 0 && (
            <span className="font-mono text-xs text-accent">
              上传中 {uploading} ···
            </span>
          )}
        </div>
        <FileList zone={zone} api={api} />
      </section>
    </div>
  );
}
