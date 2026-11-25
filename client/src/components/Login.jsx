import React, { useState } from 'react';
import { motion } from 'framer-motion';

export function Login({ onOk, api }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      const data = await api.req('POST', '/api/auth/login', { email, password });
      api.set(data.token);
      onOk(data.user);
    } catch (ex) {
      setErr(ex.message === 'unauthorized' ? '未登录或令牌失效' : ex.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-ink">
      <motion.form
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        onSubmit={submit}
        className="w-80 border border-hair bg-ink p-8"
      >
        <h1 className="mb-6 text-center text-sm font-bold tracking-[0.3em] text-amber">幻想云盘</h1>
        <label className="mb-3 block font-mono text-[11px] tracking-widest text-white/40">EMAIL</label>
        <input
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          type="email"
          required
          className="mb-4 w-full border border-hair bg-transparent px-3 py-2 font-mono text-sm text-white"
        />
        <label className="mb-3 block font-mono text-[11px] tracking-widest text-white/40">PASSWORD</label>
        <input
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          type="password"
          required
          className="mb-6 w-full border border-hair bg-transparent px-3 py-2 font-mono text-sm text-white"
        />
        {err && <p className="mb-4 font-mono text-xs text-red-400">{err}</p>}
        <button
          type="submit"
          disabled={busy}
          className="w-full border border-accent py-2 font-mono text-xs tracking-widest text-accent disabled:opacity-40"
        >
          {busy ? '验证中 ···' : '进入'}
        </button>
      </motion.form>
    </div>
  );
}
