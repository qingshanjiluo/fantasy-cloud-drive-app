import { useEffect, useState } from 'react';

/* 网络状态 hook：online/offline + 后端可达心跳。
   - navigator.onLine 粗粒度（断网 true）
   - 心跳：定时 ping 后端 /api/health，失败判"后端不可达"
   - 返回 { online, reachable, degraded }：
     online=浏览器有网, reachable=后端通, degraded=有网但后端断（重连中）
   断点续传逻辑据此决定"暂停等网 / 自动重连"。 */
const listeners = new Set();
let online = typeof navigator !== 'undefined' ? navigator.onLine : true;
let reachable = true; // 心跳结果
let heartbeat = null;
let hbStarted = false;

function emit() { listeners.forEach((l) => l({ online, reachable, degraded: online && !reachable })); }

function ensureHeartbeat() {
  if (hbStarted || typeof fetch === 'undefined') return;
  hbStarted = true;
  const tick = async () => {
    const prev = reachable;
    if (navigator.onLine) {
      try {
        const r = await fetch('/api/health', { method: 'GET', cache: 'no-store' });
        reachable = r.ok;
      } catch { reachable = false; }
    } else {
      reachable = false;
    }
    if (prev !== reachable) emit();
  };
  heartbeat = setInterval(tick, 8000);
  tick();
  window.addEventListener('online', () => { online = true; tick(); });
  window.addEventListener('offline', () => { online = false; emit(); });
}

export function useNetStatus() {
  const [st, setSt] = useState({ online, reachable, degraded: online && !reachable });
  useEffect(() => {
    ensureHeartbeat();
    const l = (s) => setSt(s);
    listeners.add(l);
    return () => listeners.delete(l);
  }, []);
  return st;
}

// 供非 React 逻辑（上传/下载循环）订阅网络状态 + 等恢复
export function onNetStatus(fn) {
  ensureHeartbeat();
  listeners.add(fn);
  fn({ online, reachable, degraded: online && !reachable });
  return () => listeners.delete(fn);
}
export function netSnapshot() { return { online, reachable, degraded: online && !reachable }; }
// 等待网络/后端恢复（超时则抛）
export function waitForNet(timeoutMs = 120000) {
  return new Promise((resolve, reject) => {
    if (online && reachable) return resolve();
    const timer = setTimeout(() => { un(); reject(new Error('等待网络恢复超时')); }, timeoutMs);
    const un = onNetStatus((s) => { if (s.online && s.reachable) { clearTimeout(timer); un(); resolve(); } });
  });
}
