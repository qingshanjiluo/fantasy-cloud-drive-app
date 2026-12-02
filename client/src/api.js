// API 客户端：统一 JSON 头、token、401 处理、上传进度
import { waitForNet, netSnapshot, transferBegin, transferEnd } from './netStatus.js';
const BASE = import.meta.env?.VITE_API_BASE || '';

export const token = {
  get: () => localStorage.getItem('fcd_token') || '',
  set: (t) => (t ? localStorage.setItem('fcd_token', t) : localStorage.removeItem('fcd_token')),
};

async function request(method, url, body, opts = {}) {
  const headers = { ...(opts.headers || {}) };
  const isForm = body instanceof FormData;
  if (token.get()) headers.Authorization = `Bearer ${token.get()}`;
  if (body !== undefined && body !== null && !isForm) headers['Content-Type'] = 'application/json';

  const res = await fetch(BASE + url, {
    method,
    headers,
    body: isForm ? body : body !== undefined && body !== null ? JSON.stringify(body) : undefined,
  });

  if (res.status === 401) {
    if (token.get()) token.set('');
    const msg = (await res.json().catch(() => ({}))).error || '登录已失效';
    const e = new Error(msg); e.status = 401; throw e;
  }
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    const e = new Error(data.error || `请求失败 (${res.status})`);
    e.status = res.status;
    throw e;
  }
  if (opts.raw) return res;
  const ct = res.headers.get('content-type') || '';
  return ct.includes('application/json') ? res.json() : res.text();
}

export const api = {
  get: (url, opts) => request('GET', url, null, opts),
  post: (url, body, opts) => request('POST', url, body, opts),
  patch: (url, body, opts) => request('PATCH', url, body, opts),
  del: (url, opts) => request('DELETE', url, null, opts),
  token,

  // 站长工具：全站空间 / 全站文件管理
  adminStorage: () => request('GET', '/api/admin/storage'),
  adminFiles: (q) => { const p = new URLSearchParams(); if (q?.q) p.set('q', q.q); if (q?.owner_id) p.set('owner_id', q.owner_id); if (q?.type) p.set('type', q.type); if (q?.limit) p.set('limit', q.limit); const s = p.toString(); return request('GET', '/api/admin/files' + (s ? '?' + s : '')); },
  adminForceDelete: (id) => request('POST', `/api/admin/files/${id}/force-delete`),
  adminMove: (id, user_id, rel_path) => request('POST', `/api/admin/files/${id}/move`, { user_id, rel_path }),

  // 上传：XHR 以获得进度回调
  upload(formData, { onProgress, signal } = {}) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', BASE + '/api/files');
      if (token.get()) xhr.setRequestHeader('Authorization', `Bearer ${token.get()}`);
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100));
      };
      xhr.onload = () => {
        let data = {};
        try { data = JSON.parse(xhr.responseText || '{}'); } catch { /* 非 JSON */ }
        if (xhr.status >= 200 && xhr.status < 300) resolve(data);
        else reject(new Error(data.error || `上传失败 (${xhr.status})`));
      };
      xhr.onerror = () => reject(new Error('网络错误，上传失败'));
      xhr.onabort = () => reject(new Error('已取消'));
      if (signal) signal.addEventListener('abort', () => xhr.abort());
      xhr.send(formData);
    });
  },

  // 带鉴权下载（blob）
  async download(url, filename) {
    const res = await request('GET', url, null, { raw: true });
    const blob = await res.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename || 'download';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  },

  // 断点续传下载：正常网络=一个连续流(最快,不断块)；仅断连时从已收字节 Range 续拉(不重头)。
  // 用流式 ReadableStream 边读边累计，避免整包卡死；onProgress(pct,{received,total,speed,net}) 持续回调。
  async downloadResume(url, filename, { onProgress, signal, chunk = 8 * 1024 * 1024 } = {}) {
    transferBegin();
    try {
    const u = url; // 已含 ?t= 或调用方会拼
    const mkHeaders = (range) => { const h = { 'Cache-Control': 'no-cache' }; if (token.get()) h.Authorization = `Bearer ${token.get()}`; if (range) h.Range = range; return h; };
    const total0 = (async () => { // 探测 total
      const p = await fetch(u, { headers: mkHeaders('bytes=0-0'), cache: 'no-store' });
      const cr = p.headers.get('Content-Range'); // bytes 0-0/TOTAL
      await p.body?.cancel?.().catch(() => {});
      if (cr) return Number(cr.split('/')[1]) || 0;
      return Number(p.headers.get('Content-Length') || 0);
    })();
    let total = await total0;
    let received = 0, lastT = Date.now(), lastBytes = 0;
    const parts = [];
    let netRetries = 0;
    while (true) {
      if (signal?.aborted) throw new Error('已取消');
      const range = received === 0 ? undefined : `bytes=${received}-${total ? total - 1 : ''}`;
      try {
        const r = await fetch(u, { headers: mkHeaders(range), cache: 'no-store', signal });
        if (r.status !== 200 && r.status !== 206) throw new Error(`HTTP ${r.status}`);
        if (!total) total = Number(r.headers.get('Content-Length') || (r.status === 206 ? 0 : 0)) || 0;
        const reader = r.body?.getReader();
        if (!reader) { // 无流（小文件直接 arrayBuffer）
          const buf = await r.arrayBuffer();
          parts.push(buf); received += buf.byteLength;
        } else {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (value && value.byteLength) { parts.push(value); received += value.byteLength; }
            const now = Date.now();
            if (now - lastT > 300) {
              const speed = (received - lastBytes) / Math.max(0.3, (now - lastT) / 1000);
              lastBytes = received; lastT = now;
              onProgress?.(total ? Math.min(100, Math.round((received / total) * 100)) : 0, {
                received, total, speed, net: netSnapshot().degraded ? 'reconnect' : 'online',
              });
            }
          }
        }
        // 一段流正常读完
        onProgress?.(total ? Math.min(100, Math.round((received / total) * 100)) : 100, { received, total, net: netSnapshot().degraded ? 'reconnect' : 'online' });
        if (total && received >= total) break; // 完成
        if (!total) break;
        netRetries = 0;
        // 流没读满 total（可能中途断）→ 续拉
        continue;
      } catch (e) {
        if (signal?.aborted || e.name === 'AbortError') throw new Error('已取消');
        // 断连：已收 received 字节保留，等网恢复从 received Range 续拉
        netRetries++;
        onProgress?.(total ? Math.min(100, Math.round((received / total) * 100)) : 0, { received, total, net: 'reconnect' });
        if (netRetries > 80) throw new Error('下载中断：网络持续不可用');
        await waitForNet(15000).catch(() => {}); // 短等，不挂死
        continue; // 断电接续：从已收 received 续拉
      }
    }
    const out = new Blob(parts);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(out);
    a.download = filename || 'download';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    return out;
    } finally {
      transferEnd();
    }
  },

  // 下载记录（历史）
  async downloads(limit = 100) {
    return request('GET', `/api/downloads?limit=${limit}`, null, { raw: true }).then((r) => r.json());
  },

  // 身份组管理（站长）
  manageRoles() {
    return request('GET', '/api/roles/manage', null, { raw: true }).then((r) => r.json());
  },
  saveRole(body) {
    return request('POST', '/api/roles/manage', body, { raw: true }).then((r) => r.json());
  },
  deleteRole(tier) {
    return request('DELETE', `/api/roles/manage/${tier}`, null, { raw: true }).then((r) => r.json());
  },

  // 站点联系信息（公开读 + 站长写）
  siteContact() {
    return request('GET', '/api/site/contact', null, { raw: true }).then((r) => r.json());
  },
  saveSiteContact(body) {
    return request('POST', '/api/site/contact', body, { raw: true }).then((r) => r.json());
  },

  // 公开品牌资源（favicon/大图标/背景）
  branding() {
    return request('GET', '/api/branding', null, { raw: true }).then((r) => r.json());
  },
  // 公告形式
  announceMode() {
    return request('GET', '/api/site/announce-mode', null, { raw: true }).then((r) => r.json());
  },
  setAnnounceMode(mode) {
    return request('POST', '/api/site/announce-mode', { mode }, { raw: true }).then((r) => r.json());
  },
  // 头像上传
  uploadAvatar(file) {
    const fd = new FormData();
    fd.append('file', file);
    return request('POST', '/api/auth/avatar', fd, { raw: true, form: true }).then((r) => r.json());
  },
  // 站长消息
  myMessages() {
    return request('GET', '/api/messages', null, { raw: true }).then((r) => r.json());
  },
  sendMessage(subject, body) {
    return request('POST', '/api/messages', { subject, body }, { raw: true }).then((r) => r.json());
  },

  // 预览用直连 URL（图片/视频/PDF 可直接给 <img>/<video>，带 token 查询参数）
  inlineUrl: (id) => `${BASE}/api/files/${id}/download?inline=1&t=${encodeURIComponent(token.get())}`,

  // 图床公网直链（无需登录即可 <img> 引用）
  imageHostUrl(fileId, imagesToken) {
    return `${BASE}/d/${imagesToken}?ref=1`;
  },

  // 分片断点续传：file >= 20MB 自动走分片通道
  async uploadChunked(file, { onProgress, signal, parent_id, zone = 'long', ttl, name, relPath, resumeUid } = {}) {
    transferBegin();
    try {
    const initBody = { name: name || file.name, size: file.size, mime: file.type || 'application/octet-stream', parent_id, zone, ttl, rel_path: relPath || undefined };
    // 断点重试：带 resumeUid 则查其 status 续传，否则新建 init
    let init, uid, partSize, total;
    if (resumeUid) {
      const st = await request('GET', `/api/upload/status?uid=${resumeUid}`, null, { raw: true }).then((r) => r.json()).catch(() => null);
      if (st && st.uid === resumeUid && st.total === file.size) { uid = resumeUid; partSize = st.part_size || 33554432; total = Math.ceil(file.size / partSize); init = st; }
      // uid 失效/大小不符 → uid 保持 null，下面走新建 init
    }
    if (!uid) {
      init = await request('POST', '/api/upload/init', initBody, { raw: true }).then((r) => r.json());
      if (!init || !init.uid) { throw new Error('上传初始化失败：' + ((init && (init.error || init.msg)) || '无法获取上传通道，请重试')); }
      uid = init.uid; partSize = init.part_size; total = init.parts;
      if (!partSize || !total) { throw new Error('上传参数缺失（分片大小/片数），请刷新页面重试'); }
    }
    const status = await request('GET', `/api/upload/status?uid=${uid}`, null, { raw: true }).then((r) => r.json()).catch(() => ({ received: [], done: 0, missing: Array.from({ length: total }, (_, i) => i) }));
    if (!status || !Array.isArray(status.received)) { /* init 成功但 status 异常, 视为全新 */ }
    const missing = status && status.missing && status.missing.length ? status.missing : Array.from({ length: total }, (_, i) => i);

    let uploaded = status.done || 0;
    let t0 = Date.now();

    // 单片上传（XHR）
    const sendPart = (num) => new Promise((resolve, reject) => {
      const start = num * partSize;
      const end = Math.min(start + partSize, file.size);
      const slice = file.slice(start, end);
      const fd = new FormData();
      fd.append('part', slice, `p${num}`);
      const xhr = new XMLHttpRequest();
      const p0 = { t: Date.now(), base: num * partSize };
      xhr.open('POST', `${BASE}/api/upload/part?uid=${encodeURIComponent(uid)}&num=${num}`);
      if (token.get()) xhr.setRequestHeader('Authorization', `Bearer ${token.get()}`);
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable && onProgress) {
          const cur = num * partSize + e.loaded;
          const pct = Math.min(100, Math.round((cur / file.size) * 100));
          const dt = Math.max(0.3, (Date.now() - p0.t) / 1000);
          const speed = e.loaded / dt; // 当前分片瞬时速度（并发下近似总速）
          onProgress(pct, { speed, part: num + 1, parts: total, uid, done: uploaded, net: netSnapshot().degraded ? 'reconnect' : 'online' });
        }
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) { uploaded += 1; resolve(); }
        else reject(new Error(`分片 ${num} 失败 (${xhr.status})`));
      };
      xhr.onerror = () => reject(new Error('网络错误，分片中断'));
      xhr.onabort = () => reject(new Error('已取消'));
      if (signal) signal.addEventListener('abort', () => xhr.abort());
      xhr.send(fd);
    });

    // 并发池：4 片并行，其余排队；分片因网络失败 → 等后端恢复后重查断点续传
    const CONC = Math.min(4, missing.length);
    const pool = [...missing];
    const running = [];
    for (let i = 0; i < CONC && pool.length; i++) running.push(sendPart(pool.shift()));
    let netRetries = 0;
    while (running.length) {
      let r;
      try { r = await Promise.race(running); }
      catch (e) {
        // 某片网络失败：清掉所有在跑，等后端恢复，重查断点重传
        if (signal?.aborted) { await request('POST', '/api/upload/abort', { uid }, { raw: true }).catch(() => {}); throw new Error('已取消'); }
        running.length = 0; pool.length = 0;
        if (onProgress) onProgress(undefined, { net: 'reconnect', uid, done: uploaded });
        if (netRetries++ > 50) throw new Error(e.message || '网络中断');
        await waitForNet(120000).catch(() => {}); // 等恢复（超时可继续重试下一轮）
        const st = await request('GET', `/api/upload/status?uid=${uid}`, null, { raw: true }).then((x) => x.json());
        uploaded = st.done || 0;
        pool.push(...(st.missing?.length ? st.missing : []));
        running.length = 0;
        for (let i = 0; i < CONC && pool.length; i++) running.push(sendPart(pool.shift()));
        continue;
      }
      running.splice(running.indexOf(r), 1);
      if (pool.length) { const n = pool.shift(); if (signal?.aborted) { await request('POST', '/api/upload/abort', { uid }, { raw: true }).catch(() => {}); throw new Error('已取消'); } running.push(sendPart(n)); }
    }
    t0 = Date.now();

    // v22: complete 合并若报"分片不足/缺失/读取失败"（大文件拼接偶发）→ 自动重传 missing 再 complete，最多 3 轮
    let done = await request('POST', '/api/upload/complete', { uid }, { raw: true }).then((r) => r.json()).catch((e) => ({ error: e.message }));
    for (let round = 0; round < 3 && !done.ok && /分片|缺失|读取|不足/.test(String(done.error || '')); round++) {
      const st = await request('GET', `/api/upload/status?uid=${uid}`, null, { raw: true }).then((x) => x.json()).catch(() => ({ missing: [] }));
      const miss = st.missing || [];
      if (!miss.length) break; // 没有缺片（可能是拼接本身超时），直接重试 complete
      onProgress?.(undefined, { net: 'reconnect', uid, note: `重传 ${miss.length} 个分片` });
      await (async () => {
        const pool = [...miss];
        const run = [];
        for (let i = 0; i < CONC && pool.length; i++) run.push(sendPart(pool.shift()));
        while (run.length) {
          const rr = await Promise.race(run).catch(async (e) => {
            await waitForNet(60000).catch(() => {});
            const s2 = await request('GET', `/api/upload/status?uid=${uid}`, null, { raw: true }).then((x) => x.json()).catch(() => ({ missing: [] }));
            pool.push(...(s2.missing || [])); run.length = 0;
            for (let k = 0; k < CONC && pool.length; k++) run.push(sendPart(pool.shift()));
          });
          if (rr !== undefined) { run.splice(run.indexOf(rr), 1); if (pool.length) run.push(sendPart(pool.shift())); }
        }
      })();
      done = await request('POST', '/api/upload/complete', { uid }, { raw: true }).then((r) => r.json()).catch((e) => ({ error: e.message }));
    }
    if (!done.ok) throw new Error(done.error || '合并失败');
    if (onProgress) onProgress(100, { speed: 0, part: total, parts: total, uid });
    return done;
    } finally {
      transferEnd();
    }
  },

  // 小文件直传（保持原通道）
  uploadSmall(formData, { onProgress, signal } = {}) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', BASE + '/api/files');
      if (token.get()) xhr.setRequestHeader('Authorization', `Bearer ${token.get()}`);
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100));
      };
      xhr.onload = () => {
        let data = {};
        try { data = JSON.parse(xhr.responseText || '{}'); } catch { /* 非 JSON */ }
        if (xhr.status >= 200 && xhr.status < 300) resolve(data);
        else reject(new Error(data.error || `上传失败 (${xhr.status})`));
      };
      xhr.onerror = () => reject(new Error('网络错误，上传失败'));
      xhr.onabort = () => reject(new Error('已取消'));
      if (signal) signal.addEventListener('abort', () => xhr.abort());
      xhr.send(formData);
    });
  },
};

export const fmtSize = (n) => {
  if (!n) return '0 B';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  let v = Number(n);
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i += 1; }
  return `${v >= 100 || i === 0 ? Math.round(v) : v.toFixed(1)} ${u[i]}`;
};

export const fmtTime = (s) => {
  if (!s) return '—';
  const d = new Date(String(s).replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return String(s);
  const pad = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
