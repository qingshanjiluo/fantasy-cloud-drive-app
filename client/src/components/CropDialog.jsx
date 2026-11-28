import React, { useEffect, useRef, useState, useCallback } from 'react';
import { useToast } from '../ui.jsx';

/* 图片上传前裁剪对话框：拖框 + 比例预设 + 旋转/翻转 + 九宫格 */
export function CropDialog({ file, onDone, onCancel, title = '裁剪图片', okText = '裁剪并上传', skipText = '跳过裁剪' }) {
  const toast = useToast();
  const imgRef = useRef(null);
  const wrapRef = useRef(null);
  const [imgSize, setImgSize] = useState(null);       // {w,h}
  const [sel, setSel] = useState(null);                 // {x,y,w,h} 相对显示图（0..1 比例）
  const [drag, setDrag] = useState(null);               // 拖动状态
  const [ratio, setRatio] = useState('free');           // free|1:1|4:3|16:9|3:4|2:3
  const [angle, setAngle] = useState(0);                // 0/90/180/270
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);
  const [loading, setLoading] = useState(true);
  const [url, setUrl] = useState('');

  useEffect(() => {
    const u = URL.createObjectURL(file);
    setUrl(u);
    const im = new Image();
    im.onload = () => {
      setImgSize({ w: im.naturalWidth, h: im.naturalHeight });
      setLoading(false);
    };
    im.src = u;
    return () => URL.revokeObjectURL(u);
  }, [file]);

  // 显示尺寸（适配容器 360x360）
  const BOX = 360;
  const disp = imgSize ? (() => {
    const s = Math.min(BOX / imgSize.w, BOX / imgSize.h);
    return { dw: imgSize.w * s, dh: imgSize.h * s };
  })() : { dw: 0, dh: 0 };
  // 旋转 90 度会交换显示宽高
  const shownW = angle % 180 ? disp.dh : disp.dw;
  const shownH = angle % 180 ? disp.dw : disp.dh;

  const clampSel = (s) => {
    const w = Math.min(Math.max(s.w, 20), shownW), h = Math.min(Math.max(s.h, 20), shownH);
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

  // 画布绘制裁剪结果
  const doCrop = async () => {
    const c = document.createElement('canvas');
    const c2 = document.createElement('canvas');
    const img = imgRef.current;
    if (!img || !sel) { toast.err('请先框选裁剪区域'); return; }
    // 先做旋转/翻转到 c2
    const iw = img.naturalWidth, ih = img.naturalHeight;
    c2.width = angle % 180 ? ih : iw;
    c2.height = angle % 180 ? iw : ih;
    const ctx2 = c2.getContext('2d');
    ctx2.translate(c2.width / 2, c2.height / 2);
    ctx2.rotate(angle * Math.PI / 180);
    ctx2.scale(flipH ? -1 : 1, flipV ? -1 : 1);
    ctx2.drawImage(img, -iw / 2, -ih / 2);
    // sel 是"显示图"坐标，换算到 c2（未旋转的原始）需要映射回原始像素
    // 显示图 shownW/shownH 对应 c2 像素
    const sx = sel.x / shownW * c2.width;
    const sy = sel.y / shownH * c2.height;
    const sw = sel.w / shownW * c2.width;
    const sh = sel.h / shownH * c2.height;
    c.width = Math.round(sw); c.height = Math.round(sh);
    c.getContext('2d').drawImage(c2, sx, sy, sw, sh, 0, 0, Math.round(sw), Math.round(sh));
    const blob = await new Promise((res) => c.toBlob(res, 'image/png', 1.0));
    if (!blob) { toast.err('裁剪失败'); return; }
    const ext = file.name.replace(/\.[^.]+$/, '');
    const out = new File([blob], `${ext}-crop.png`, { type: 'image/png' });
    onDone(out);
  };

  // 拖框
  const onDown = (e) => {
    const r = wrapRef.current.getBoundingClientRect();
    const px = e.clientX - r.left, py = e.clientY - r.top;
    setDrag({ ox: px, oy: py, x: px, y: py });
  };
  const onMove = (e) => {
    if (!drag) return;
    const px = e.clientX - drag.ox, py = e.clientY - drag.oy;
    setSel(clampSel({ x: Math.min(drag.ox, px), y: Math.min(drag.oy, py), w: Math.abs(px), h: Math.abs(py) }));
    setDrag((d) => d && { ...d });
  };
  const onUp = () => setDrag(null);

  if (loading || !imgSize) {
    return <div className="fixed inset-0 z-[100] bg-black/50 grid place-items-center"><div className="text-[12px] text-muted">加载图片 ···</div></div>;
  }

  const selNow = sel || { x: shownW * 0.1, y: shownH * 0.1, w: shownW * 0.8, h: shownH * 0.8 };

  return (
    <div className="fixed inset-0 z-[100] bg-black/60 grid place-items-center p-4">
      <div className="card w-[440px] max-w-full p-5 bg-surface">
        <div className="flex items-center justify-between">
          <h3 className="serif text-[17px]">{title}</h3>
          <button className="btn btn-ghost btn-sm" onClick={onCancel}>{skipText}</button>
        </div>

        <div ref={wrapRef} className="relative mx-auto mt-4 grid place-items-center border border-hair bg-ivory" style={{ width: shownW, height: shownH }}
             onMouseDown={onDown} onMouseMove={onMove} onMouseUp={onUp} onMouseLeave={onUp}>
          <img ref={imgRef} src={url} alt="" draggable={false} style={{
            width: shownW, height: shownH,
            transform: `rotate(${angle}deg) ${flipH ? 'scaleX(-1)' : ''} ${flipV ? 'scaleY(-1)' : ''}`,
          }} />
          {/* 九宫格 */}
          <div className="absolute pointer-events-none" style={{ inset: 0, backgroundImage: 'linear-gradient(to right, rgba(0,0,0,.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(0,0,0,.08) 1px, transparent 1px)', backgroundSize: '33.3% 33.3%' }} />
          {/* 框选 */}
          <div className="absolute border-2" style={{ left: selNow.x, top: selNow.y, width: selNow.w, height: selNow.h, borderColor: 'var(--brass)', boxShadow: 'inset 0 0 0 9999px rgba(0,0,0,.35)' }} />
        </div>

        <div className="mt-4 flex flex-wrap gap-1.5">
          {['free', '1:1', '4:3', '16:9', '3:4', '2:3'].map((r) => (
            <button key={r} className="chip" data-active={ratio === r} onClick={() => applyRatio(r)}>{r === 'free' ? '自由' : r}</button>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button className="btn btn-sm" onClick={() => setAngle((a) => (a + 270) % 360)} title="逆时针">↻ 旋转</button>
          <button className="btn btn-sm" onClick={() => setFlipH((v) => !v)} data-active={flipH}>↔ 水平翻转</button>
          <button className="btn btn-sm" onClick={() => setFlipV((v) => !v)} data-active={flipV}>↕ 垂直翻转</button>
          <button className="btn btn-sm" onClick={startSel}>重置框选</button>
          <div className="ml-auto mono text-[10px] text-muted">{Math.round(selNow.w / shownW * imgSize.w)} × {Math.round(selNow.h / shownH * imgSize.h)} px</div>
        </div>

        <div className="mt-4 flex gap-2">
          <button className="btn btn-primary flex-1" onClick={doCrop}>{okText}</button>
          <button className="btn" onClick={onCancel}>{skipText}</button>
        </div>
      </div>
    </div>
  );
}
