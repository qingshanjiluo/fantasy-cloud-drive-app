import React, { useEffect, useRef, useState } from 'react';
import { useToast } from '../ui.jsx';

/* 图片裁剪对话框：拖框 + 角手柄 + 比例预设 + 旋转/翻转 + 九宫格。
   移动端友好：Pointer Events（鼠标+触摸统一）+ setPointerCapture 拖拽，
   canvas 区 touch-action:none 防误滚动，对话框自适应宽度，触控目标加大。 */
export function CropDialog({ file, onDone, onCancel, title = '裁剪图片', okText = '裁剪并上传', skipText = '跳过裁剪' }) {
  const toast = useToast();
  const imgRef = useRef(null);
  const wrapRef = useRef(null);
  const [imgSize, setImgSize] = useState(null);
  const [sel, setSel] = useState(null);
  const [drag, setDrag] = useState(null);        // {mode:'new'|'move'|'se'|..., start, orig}
  const [ratio, setRatio] = useState('free');
  const [angle, setAngle] = useState(0);
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);
  const [loading, setLoading] = useState(true);
  const [url, setUrl] = useState('');
  const [vw, setVw] = useState(360);

  // 自适应框宽：桌面 360，手机 = 屏宽-32
  useEffect(() => {
    setVw(Math.min(380, Math.max(240, (window.innerWidth || 380) - 32)));
    const h = () => setVw(Math.min(380, Math.max(240, (window.innerWidth || 380) - 32)));
    window.addEventListener('resize', h);
    return () => window.removeEventListener('resize', h);
  }, []);

  useEffect(() => {
    const u = URL.createObjectURL(file);
    setUrl(u);
    const im = new Image();
    im.onload = () => { setImgSize({ w: im.naturalWidth, h: im.naturalHeight }); setLoading(false); };
    im.src = u;
    return () => URL.revokeObjectURL(u);
  }, [file]);

  const disp = imgSize ? (() => {
    const s = Math.min(vw / imgSize.w, vw / imgSize.h);
    return { dw: imgSize.w * s, dh: imgSize.h * s };
  })() : { dw: 0, dh: 0 };
  const shownW = angle % 180 ? disp.dh : disp.dw;
  const shownH = angle % 180 ? disp.dw : disp.dh;

  const clampSel = (s) => {
    const min = 16;
    const w = Math.min(Math.max(s.w, min), shownW), h = Math.min(Math.max(s.h, min), shownH);
    const x = Math.min(Math.max(s.x, 0), Math.max(0, shownW - w));
    const y = Math.min(Math.max(s.y, 0), Math.max(0, shownH - h));
    return { x, y, w, h };
  };

  const applyRatio = (r) => {
    setRatio(r);
    if (r === 'free') return;
    const [a, b] = r.split(':').map(Number);
    const ar = a / b;
    let w = shownW, h = w / ar;
    if (h > shownH) { h = shownH; w = h * ar; }
    setSel(clampSel({ x: (shownW - w) / 2, y: (shownH - h) / 2, w, h }));
  };

  const startSel = () => setSel(clampSel({ x: shownW * 0.1, y: shownH * 0.1, w: shownW * 0.8, h: shownH * 0.8 }));

  const doCrop = async () => {
    const c = document.createElement('canvas');
    const c2 = document.createElement('canvas');
    const img = imgRef.current;
    if (!img || !sel) { toast.err('请先框选裁剪区域'); return; }
    const iw = img.naturalWidth, ih = img.naturalHeight;
    c2.width = angle % 180 ? ih : iw;
    c2.height = angle % 180 ? iw : ih;
    const ctx2 = c2.getContext('2d');
    ctx2.translate(c2.width / 2, c2.height / 2);
    ctx2.rotate(angle * Math.PI / 180);
    ctx2.scale(flipH ? -1 : 1, flipV ? -1 : 1);
    ctx2.drawImage(img, -iw / 2, -ih / 2);
    const sx = sel.x / shownW * c2.width;
    const sy = sel.y / shownH * c2.height;
    const sw = sel.w / shownW * c2.width;
    const sh = sel.h / shownH * c2.height;
    c.width = Math.round(sw); c.height = Math.round(sh);
    c.getContext('2d').drawImage(c2, sx, sy, sw, sh, 0, 0, Math.round(sw), Math.round(sh));
    const blob = await new Promise((res) => c.toBlob(res, 'image/png', 1.0));
    if (!blob) { toast.err('裁剪失败'); return; }
    const ext = file.name.replace(/\.[^.]+$/, '');
    onDone(new File([blob], `${ext}-crop.png`, { type: 'image/png' }));
  };

  // ---- Pointer Events（鼠标+触摸统一）----
  const pt = (e) => {
    const r = wrapRef.current.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const onPointerDown = (e) => {
    if (!shownW) return;
    e.preventDefault();
    const p = pt(e);
    wrapRef.current.setPointerCapture?.(e.pointerId);
    // 点在框内 → 移动；点在 SE 手柄区 → 调整 SE；否则 新建
    const cur = sel || { x: shownW * 0.1, y: shownH * 0.1, w: shownW * 0.8, h: shownH * 0.8 };
    const inSE = p.x >= cur.x + cur.w - 22 && p.x <= cur.x + cur.w + 22 && p.y >= cur.y + cur.h - 22 && p.y <= cur.y + cur.h + 22;
    const inBox = p.x >= cur.x && p.x <= cur.x + cur.w && p.y >= cur.y && p.y <= cur.y + cur.h && !inSE;
    setDrag(inSE ? { mode: 'se', start: p, orig: cur } : inBox ? { mode: 'move', start: p, orig: cur } : { mode: 'new', start: p, orig: null });
  };
  const onPointerMove = (e) => {
    if (!drag) return;
    const p = pt(e);
    if (drag.mode === 'new') {
      const x = Math.min(drag.start.x, p.x), y = Math.min(drag.start.y, p.y);
      let w = Math.abs(p.x - drag.start.x), h = Math.abs(p.y - drag.start.y);
      if (ratio !== 'free') { const [a, b] = ratio.split(':').map(Number); h = w / (a / b); if (h > shownH) { h = shownH; w = h * (a / b); } }
      setSel(clampSel({ x: p.x >= drag.start.x ? x : x - w + (p.x >= drag.start.x ? 0 : 0), y: p.y >= drag.start.y ? y : y - h, w, h }));
    } else if (drag.mode === 'move') {
      const nx = drag.orig.x + (p.x - drag.start.x), ny = drag.orig.y + (p.y - drag.start.y);
      setSel(clampSel({ ...drag.orig, x: nx, y: ny }));
    } else if (drag.mode === 'se') {
      let w = p.x - drag.orig.x, h = p.y - drag.orig.y;
      if (w < 16) w = 16; if (h < 16) h = 16;
      if (w > shownW - drag.orig.x) w = shownW - drag.orig.x;
      if (h > shownH - drag.orig.y) h = shownH - drag.orig.y;
      if (ratio !== 'free') { const [a, b] = ratio.split(':').map(Number); h = w / (a / b); if (h > shownH - drag.orig.y) { h = shownH - drag.orig.y; w = h * (a / b); } }
      setSel({ ...drag.orig, w, h });
    }
  };
  const onPointerUp = (e) => {
    if (drag?.mode === 'new' && !sel) { /* 点了一下没拖 → 保持原框 */ }
    setDrag(null);
  };

  const selNow = sel || { x: shownW * 0.1, y: shownH * 0.1, w: shownW * 0.8, h: shownH * 0.8 };
  const handle = (x, y, cls) => (
    <div className={`absolute ${cls}`} style={{ left: x, top: y, width: 20, height: 20, margin: -10, borderRadius: 4, background: 'var(--brass)', touchAction: 'none', cursor: 'nwse-resize' }} />
  );

  if (loading || !imgSize) {
    return <div className="fixed inset-0 z-[100] bg-black/50 grid place-items-center"><div className="text-[12px] text-muted">加载图片 ···</div></div>;
  }

  return (
    <div className="fixed inset-0 z-[100] bg-black/60 grid place-items-center p-2 sm:p-4 overflow-auto">
      <div className="card w-full max-w-[400px] p-3 sm:p-5 bg-surface my-auto">
        <div className="flex items-center justify-between">
          <h3 className="serif text-[16px]">{title}</h3>
          <button className="btn btn-ghost btn-sm" onClick={onCancel}>{skipText}</button>
        </div>

        <div ref={wrapRef}
          className="relative mx-auto mt-3 border border-hair bg-black/10 select-none"
          style={{ width: shownW, height: shownH, touchAction: 'none', cursor: 'crosshair' }}
          onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
          <img ref={imgRef} src={url} alt="" draggable={false} style={{
            width: shownW, height: shownH,
            transform: `rotate(${angle}deg) ${flipH ? 'scaleX(-1)' : ''} ${flipV ? 'scaleY(-1)' : ''}`,
          }} />
          <div className="absolute pointer-events-none" style={{ inset: 0, backgroundImage: 'linear-gradient(to right, rgba(0,0,0,.1) 1px, transparent 1px), linear-gradient(to bottom, rgba(0,0,0,.1) 1px, transparent 1px)', backgroundSize: '33.3% 33.3%' }} />
          <div className="absolute" style={{ left: selNow.x, top: selNow.y, width: selNow.w, height: selNow.h, border: '2px solid var(--brass)', boxShadow: 'inset 0 0 0 9999px rgba(0,0,0,.4)', touchAction: 'none' }}>
            {handle('0%', '0%', '')}
            {handle('100%', '0%', '')}
            {handle('0%', '100%', '')}
            <div style={{ position: 'absolute', right: -10, bottom: -10, width: 20, height: 20, background: 'var(--brass)', borderRadius: 4, cursor: 'nwse-resize', touchAction: 'none' }} />
          </div>
        </div>

        <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1" style={{ scrollbarWidth: 'thin' }}>
          {['free', '1:1', '4:3', '16:9', '3:4', '2:3', '9:16', '3:4'].filter((v, i, a) => a.indexOf(v) === i).map((r) => (
            <button key={r} className="chip flex-none" style={{ minHeight: 34 }} data-active={ratio === r} onClick={() => applyRatio(r)}>{r === 'free' ? '自由' : r}</button>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button className="btn" style={{ minHeight: 36 }} onClick={() => setAngle((a) => (a + 270) % 360)}>↻ 旋转</button>
          <button className="btn" style={{ minHeight: 36 }} data-active={flipH} onClick={() => setFlipH((v) => !v)}>↔ 横翻</button>
          <button className="btn" style={{ minHeight: 36 }} data-active={flipV} onClick={() => setFlipV((v) => !v)}>↕ 竖翻</button>
          <button className="btn" style={{ minHeight: 36 }} onClick={startSel}>重置</button>
          <div className="ml-auto mono text-[10px] text-muted">{Math.round(selNow.w / shownW * imgSize.w)}×{Math.round(selNow.h / shownH * imgSize.h)}</div>
        </div>

        <div className="mt-4 flex gap-2">
          <button className="btn btn-primary flex-1" style={{ minHeight: 44 }} onClick={doCrop}>{okText}</button>
          <button className="btn" style={{ minHeight: 44 }} onClick={onCancel}>{skipText}</button>
        </div>
      </div>
    </div>
  );
}
