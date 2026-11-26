import React, { useEffect, useRef, useState } from 'react';

// 全屏拖拽：高对比度虚线框提示 + 自动上传；另提供「选择文件」按钮（无拖拽环境/移动端可用）
export function DropZone({ onUploaded, zone, ttl }) {
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState(null);
  const inputRef = useRef(null);

  const pick = async (e) => {
    const files = [...e.target.files];
    e.target.value = '';
    if (!files.length) return;
    setProgress(0);
    await onUploaded(zone, ttl, files, setProgress);
    setProgress(null);
  };

  useEffect(() => {
    let depth = 0;
    const enter = (e) => {
      e.preventDefault();
      depth++;
      if (depth === 1) setDragging(true);
    };
    const leave = (e) => {
      e.preventDefault();
      depth--;
      if (depth <= 0) {
        depth = 0;
        setDragging(false);
      }
    };
    const drop = async (e) => {
      e.preventDefault();
      depth = 0;
      setDragging(false);
      const files = [...e.dataTransfer.files];
      if (!files.length) return;
      setProgress(0);
      await onUploaded(zone, ttl, files, setProgress);
      setProgress(null);
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', drop);
    };
  }, [onUploaded, zone, ttl]);

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="border border-accent px-4 py-2 font-mono text-xs tracking-widest text-accent hover:bg-accent/10"
        >
          选择文件上传
        </button>
        <span className="font-mono text-[11px] tracking-wider text-white/40">
          或拖拽文件到页面任意位置 · {zone === 'short' ? `短存区 ${ttl}` : '长存区'}
        </span>
        <input ref={inputRef} type="file" multiple className="hidden" onChange={pick} />
      </div>
      {dragging && (
        <div className="drop-overlay">
          <div className="drop-box">{zone === 'short' ? `释放以上传 → 短存区 ${ttl}` : '释放以上传 → 长存区'}</div>
        </div>
      )}
      {progress !== null && progress < 100 && (
        <div className="fixed bottom-0 left-0 right-0 z-40 border-t border-hair bg-ink px-6 py-2">
          <div className="font-mono text-xs text-accent">
            上传进度 {Math.round(progress)}%
          </div>
          <div className="mt-1 h-1 w-full bg-white/10">
            <div className="h-1 bg-accent transition-all" style={{ width: `${progress}%` }} />
          </div>
        </div>
      )}
    </>
  );
}
