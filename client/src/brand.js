// 品牌资源全局 store + 应用（favicon / 大图标 / 背景图）
// 站长保存后 dispatch 'fcd-brand' 事件即时重应用，免重新登录。
import { useEffect, useState } from 'react';
import { api } from './api.js';

export const brand = { data: null };

// 色相工具：加深/加淡 hex 色
function hexToRgb(h) {
  const m = (h || '').replace('#', '');
  const f = m.length === 3 ? m.split('').map((c) => c + c).join('') : m;
  const n = parseInt(f, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}
function rgbToHex(r, g, b) {
  const c = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return '#' + c(r) + c(g) + c(b);
}
function shade(hex, pct) { // pct -100..100（负=加深）
  const { r, g, b } = hexToRgb(hex);
  const t = pct < 0 ? 0 : 255, p = Math.abs(pct) / 100;
  return rgbToHex(r + (t - r) * p, g + (t - g) * p, b + (t - b) * p);
}
function tint(hex, a) { // 与白混合 a(0..1)
  const { r, g, b } = hexToRgb(hex);
  return rgbToHex(r + (255 - r) * a, g + (255 - g) * a, b + (255 - b) * a);
}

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
    // 网站主色（覆盖 --brass 系列，深浅主题都生效）
    if (b.site_accent) {
      r.setProperty('--brass', b.site_accent);
      r.setProperty('--brass-deep', shade(b.site_accent, -18));
      r.setProperty('--brass-tint', tint(b.site_accent, 0.12));
    } else {
      r.removeProperty('--brass'); r.removeProperty('--brass-deep'); r.removeProperty('--brass-tint');
    }
    // 背景图透明度（让 logo/卡片可见，默认 40%）
    r.setProperty('--fcd-bg-opacity', String(Math.max(0, Math.min(100, Number(b.bg_opacity) || 40))) + '%');
    // 面板半透明（开启后所有 --surface 变半透明，背景图透出）
    const el = document.documentElement;
    if (b.panel_transparent === '1') el.setAttribute('data-panel-translucent', 'true');
    else el.removeAttribute('data-panel-translucent');
    r.setProperty('--panel-opacity', String(Math.max(5, Math.min(100, Number(b.panel_opacity) || 72))) + '%');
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
