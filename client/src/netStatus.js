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
let activeTransfers = 0; // 活跃上传/下载任务数（>0 才跑心跳，空闲不 poll 不抢带宽）

function emit() { listeners.forEach((l) => l({ online, reachable, degraded: online && !reachable })); }

async function tick() {
  // 空闲（无任务）不主动 poll：避免心跳抢带宽拖慢下载；仅靠 online/offline 事件
  if (activeTransfers <= 0) return;
  const prev = reachable;
  if (navigator.onLine) {
    try {
      const ctl = new AbortController();
      const to = setTimeout(() => ctl.abort(), 5000);
      const r = await fetch('/api/health', { method: 'GET', cache: 'no-store', signal: ctl.signal });
      clearTimeout(to);
      reachable = r.ok;
    } catch { reachable = false; }
  } else {
    reachable = false;
  }
  if (prev !== reachable) emit();
}

export function setTransferActive(n) { activeTransfers = Math.max(0, n); }
export function transferBegin() { activeTransfers++; tick(); }
export function transferEnd() { activeTransfers = Math.max(0, activeTransfers - 1); if (activeTransfers === 0) reachable = true; }

function ensureHeartbeat() {
  if (hbStarted || typeof fetch === 'undefined') return;
  hbStarted = true;
  heartbeat = setInterval(tick, 4000); // 仅活跃任务时 tick 才真正 poll
  window.addEventListener('online', () => { online = true; reachable = true; emit(); });
  window.addEventListener('offline', () => { online = false; reachable = false; emit(); });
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
// 等待网络恢复：优先等 navigator.onLine 回 true（快），可达性不强求（弱网心跳慢也不挂死）
export function waitForNet(timeoutMs = 15000) {
  if (online) return Promise.resolve(); // 浏览器有网即可续传，后端可达性不阻塞
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { un(); reject(new Error('等待网络恢复超时')); }, timeoutMs);
    const un = onNetStatus((s) => { if (s.online) { clearTimeout(timer); un(); resolve(); } });
  });
}
