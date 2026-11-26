// API 客户端：统一 JSON 头、token、401 处理、上传进度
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

  // 预览用直连 URL（图片/视频/PDF 可直接给 <img>/<video>，带 token 查询参数）
  inlineUrl: (id) => `${BASE}/api/files/${id}/download?inline=1&t=${encodeURIComponent(token.get())}`,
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
