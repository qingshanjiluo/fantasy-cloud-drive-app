// 品牌资源全局 store + 应用（favicon / 大图标 / 背景图）
// 站长保存后 dispatch 'fcd-brand' 事件即时重应用，免重新登录。
import { useEffect, useState } from 'react';
import { api } from './api.js';

export const brand = { data: null };

export async function applyBrand() {
  try {
    const b = await api.branding();
    brand.data = b;
    if (b.favicon) {
      const link = document.getElementById('fcd-favicon');
      if (link) link.href = b.favicon;
    }
    const r = document.documentElement.style;
    r.setProperty('--fcd-logo', b.logo || '');
    r.setProperty('--fcd-logo-lg', b.logo_lg || b.logo || '');
    r.setProperty('--fcd-bg-global', b.bg_global ? `url(${b.bg_global})` : '');
    r.setProperty('--fcd-bg-login', b.bg_login ? `url(${b.bg_login})` : '');
    r.setProperty('--fcd-bg-files', b.bg_files ? `url(${b.bg_files})` : '');
    r.setProperty('--fcd-login-img', b.login_image || '');
    r.setProperty('--fcd-background', b.background ? `url(${b.background})` : '');
  } catch { /* 忽略 */ }
}

// 监听 fcd-brand 事件（站长保存后 dispatch）→ 重新拉取应用。幂等。
let _wired = false;
export function wireBrandEvents() {
  if (_wired) return;
  _wired = true;
  window.addEventListener('fcd-brand', () => applyBrand());
}

export function useBrand() {
  const [, force] = useState(0);
  useEffect(() => {
    const h = () => force((n) => n + 1);
    window.addEventListener('fcd-brand', h);
    return () => window.removeEventListener('fcd-brand', h);
  }, []);
  return brand.data || {};
}

export function dispatchBrand() {
  window.dispatchEvent(new Event('fcd-brand'));
}
