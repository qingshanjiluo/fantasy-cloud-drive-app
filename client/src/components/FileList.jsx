import React from 'react';
import { Icon, kindIcon } from '../ui.jsx';
import { fmtSize, fmtTime } from '../api.js';

const KIND_LABEL = { image: '图片', video: '视频', audio: '音频', pdf: 'PDF', doc: '文档', text: '文本', archive: '压缩包', folder: '目录', other: '文件' };

function Kicker({ kind }) {
  return <span className="mono text-[10px] uppercase tracking-[0.14em] text-muted">{KIND_LABEL[kind] || '文件'}</span>;
}

export function FileList({
  items, viewMode, selected, onToggle, onOpen, onContext, zone, trash,
  loading, sort, dir, onSort,
}) {
  const sortHead = (key, label, align = 'left') => (
    <button
      className="flex items-center gap-1 uppercase tracking-[0.16em]"
      style={{ justifyContent: align === 'right' ? 'flex-end' : 'flex-start' }}
      onClick={() => onSort(key)}
    >
      {label}
      {sort === key && <span className="text-brass">{dir === 'asc' ? '↑' : '↓'}</span>}
    </button>
  );

  if (loading) {
    return (
      <div className="card flex items-center justify-center py-24 text-[12.5px] text-muted">
        <span className="mono tracking-[0.2em]">载入中 ···</span>
      </div>
    );
  }

  if (!items.length) {
    return (
      <div className="card flex flex-col items-center justify-center gap-3 py-24">
        <span className="text-brass"><Icon name="folder" size={26} /></span>
        <div className="serif text-[15px]">{trash ? '回收站是空的' : '这里还没有文件'}</div>
        <div className="text-[12px] text-muted">
          {trash ? '删除的文件会先进入回收站，30 天后自动清除' : '拖拽文件到页面任意位置，或点击右上角「上传」'}
        </div>
      </div>
    );
  }

  if (viewMode === 'grid') {
    return (
      <div className="grid grid-cols-2 gap-px bg-hair sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {items.map((it) => {
          const isSel = selected.has(it.id);
          const isImg = it.kind === 'image' && !it.is_folder;
          return (
            <div
              key={it.id}
              className="tile group relative flex flex-col"
              data-selected={isSel}
              onDoubleClick={() => onOpen(it)}
              onClick={(e) => (e.metaKey || e.ctrlKey || e.shiftKey ? onToggle(it, e) : onOpen(it))}
              onContextMenu={(e) => onContext(e, it)}
            >
              <div className="relative flex h-[124px] items-center justify-center overflow-hidden border-b border-hair bg-surface2">
                {isImg ? (
                  <img
                    src={`/api/files/${it.id}/download?inline=1&t=${encodeURIComponent(localStorage.getItem('fcd_token') || '')}`}
                    alt=""
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                ) : (
                  <span className="text-muted transition-colors group-hover:text-brass">
                    <Icon name={kindIcon(it.kind, it.is_folder)} size={26} strokeWidth={1.2} />
                  </span>
                )}
                <button
                  className="absolute left-2 top-2 grid h-5 w-5 place-items-center border bg-surface"
                  style={{ borderColor: isSel ? 'var(--brass)' : 'var(--hair)', color: isSel ? 'var(--brass)' : 'transparent' }}
                  onClick={(e) => { e.stopPropagation(); onToggle(it, e); }}
                  aria-label="选择"
                >
                  <Icon name="check" size={11} />
                </button>
                {it.starred ? (
                  <span className="absolute right-2 top-2 text-brass"><Icon name="star" size={12} filled /></span>
                ) : null}
              </div>
              <div className="px-3 py-2.5">
                <div className="truncate text-[12.5px]" title={it.original_name}>{it.original_name}</div>
                <div className="mt-1 flex items-center justify-between">
                  <Kicker kind={it.is_folder ? 'folder' : it.kind} />
                  <span className="mono text-[10.5px] text-muted">{it.is_folder ? '—' : fmtSize(it.size)}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="card overflow-hidden">
      <div className="row row-head" style={{ cursor: 'default' }}>
        <span />
        <div>{sortHead('name', '名称')}</div>
        <div className="text-right">{sortHead('size', '大小', 'right')}</div>
        <div className="text-right">{sortHead('created_at', '时间', 'right')}</div>
        <div className="text-right">{zone === 'short' && !trash ? '到期' : '操作'}</div>
      </div>

      {items.map((it) => {
        const isSel = selected.has(it.id);
        return (
          <div
            key={it.id}
            className="row group"
            data-selected={isSel}
            onDoubleClick={() => onOpen(it)}
            onClick={(e) => (e.metaKey || e.ctrlKey || e.shiftKey ? onToggle(it, e) : onOpen(it))}
            onContextMenu={(e) => onContext(e, it)}
          >
            <button
              className="grid h-[18px] w-[18px] place-items-center border"
              style={{ borderColor: isSel ? 'var(--brass)' : 'var(--hair-strong)', color: isSel ? 'var(--brass)' : 'transparent', background: isSel ? 'var(--brass-tint)' : 'transparent' }}
              onClick={(e) => { e.stopPropagation(); onToggle(it, e); }}
              aria-label="选择"
            >
              <Icon name="check" size={10} />
            </button>

            <div className="flex min-w-0 items-center gap-3">
              <span className={it.is_folder ? 'text-brass' : 'text-muted'}>
                <Icon name={kindIcon(it.kind, it.is_folder)} size={16} />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="truncate text-[13px]" title={it.original_name}>{it.original_name}</span>
                  {it.starred ? <span className="text-brass"><Icon name="star" size={10} filled /></span> : null}
                  {it.share_count > 0 ? <span className="text-muted"><Icon name="share" size={11} /></span> : null}
                </div>
                <div className="mt-0.5"><Kicker kind={it.is_folder ? 'folder' : it.kind} /></div>
              </div>
            </div>

            <div className="text-right mono text-[11.5px] text-muted">{it.is_folder ? '—' : fmtSize(it.size)}</div>
            <div className="text-right">
              <div className="mono text-[11px] text-muted">{fmtTime(it.created_at)}</div>
              {zone === 'short' && !trash && (
                <div className="mono text-[10px] text-brass">到期 {fmtTime(it.expires_at)}</div>
              )}
            </div>
            <div className="flex items-center justify-end gap-1 opacity-0 transition-opacity group-hover:opacity-100">
              {trash ? (
                <>
                  <button className="btn btn-ghost btn-sm" title="还原" onClick={(e) => { e.stopPropagation(); onContext(e, it, 'restore'); }}>
                    <Icon name="check" size={12} />
                  </button>
                  <button className="btn btn-ghost btn-sm" title="彻底删除" onClick={(e) => { e.stopPropagation(); onContext(e, it, 'purge'); }}>
                    <Icon name="close" size={12} />
                  </button>
                </>
              ) : (
                <>
                  {!it.is_folder && (
                    <button className="btn btn-ghost btn-sm" title="预览" onClick={(e) => { e.stopPropagation(); onOpen(it); }}>
                      <Icon name="eye" size={12} />
                    </button>
                  )}
                  <button className="btn btn-ghost btn-sm" title="下载" onClick={(e) => { e.stopPropagation(); onContext(e, it, 'download'); }}>
                    <Icon name="download" size={12} />
                  </button>
                  <button className="btn btn-ghost btn-sm" title="更多" onClick={(e) => { e.stopPropagation(); onContext(e, it, 'menu'); }}>
                    <Icon name="settings" size={12} />
                  </button>
                </>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
