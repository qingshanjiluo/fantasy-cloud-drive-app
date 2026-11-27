import React, { useEffect, useMemo, useState } from 'react';
import { Icon, useOutside, useToast } from '../ui.jsx';
import { api } from '../api.js';

export function FileTree({ open, onClose, parent, onOpen, onNewFolder, onRename, onDelete, zone }) {
  const toast = useToast();
  const [rows, setRows] = useState([]);
  const [openSet, setOpenSet] = useState(() => new Set());

  useEffect(() => {
    if (!open) return;
    api.get('/api/folders/tree').then((d) => setRows(d.items || [])).catch((e) => toast.err(e.message));
  }, [open]);

  const tree = useMemo(() => {
    const byParent = new Map();
    rows.forEach((r) => {
      const k = r.parent_id ?? null;
      if (!byParent.has(k)) byParent.set(k, []);
      byParent.get(k).push(r);
    });
    byParent.forEach((arr) => arr.sort((a, b) => a.original_name.localeCompare(b.original_name)));
    return byParent;
  }, [rows]);

  const Node = ({ node, depth }) => {
    const isOpen = openSet.has(node.id);
    const kids = tree.get(node.id) || [];
    return (
      <div>
        <div
          className="group flex items-center gap-1.5 py-1 hover:bg-brasstint"
          style={{ paddingLeft: 8 + depth * 14 }}
        >
          <button
            className="btn btn-ghost btn-sm !p-[2px]"
            onClick={() => {
              const next = new Set(openSet);
              if (isOpen) next.delete(node.id); else next.add(node.id);
              setOpenSet(next);
            }}
            aria-label="展开"
          >
            <Icon name={isOpen ? 'list' : 'chevron'} size={11} />
          </button>
          <button
            className={`flex min-w-0 flex-1 items-center gap-2 text-left text-[12.5px] ${node.id === parent ? 'text-brass' : ''}`}
            onClick={() => onOpen(node.id)}
          >
            <Icon name="folder" size={13} />
            <span className="truncate">{node.original_name}</span>
          </button>
          <div className="flex gap-0.5 opacity-0 group-hover:opacity-100">
            <button className="btn btn-ghost btn-sm !p-[2px]" title="新建子目录" onClick={() => onNewFolder(node.id)}><Icon name="plus" size={11} /></button>
            <button className="btn btn-ghost btn-sm !p-[2px]" title="重命名" onClick={() => onRename(node)}><Icon name="text" size={11} /></button>
            <button className="btn btn-ghost btn-sm !p-[2px]" title="删除" style={{ color: 'var(--danger)' }} onClick={() => onDelete(node)}><Icon name="trash" size={11} /></button>
          </div>
        </div>
        {isOpen && kids.map((c) => <Node key={c.id} node={c} depth={depth + 1} />)}
      </div>
    );
  };

  if (!open) return null;
  const rootKids = tree.get(null) || [];
  return (
    <div className="fixed bottom-0 left-[248px] top-[56px] z-[90] hidden w-[264px] border-r border-hair bg-surface p-3 shadow-s1 lg:block">
      <div className="mb-2 flex items-center justify-between">
        <span className="eyebrow">文件树</span>
        <div className="flex gap-1">
          <button className="btn btn-ghost btn-sm" onClick={() => onNewFolder(null)} title="在根目录新建"><Icon name="plus" size={12} /></button>
          <button className="btn btn-ghost btn-sm" onClick={onClose} title="收起"><Icon name="close" size={12} /></button>
        </div>
      </div>
      <div className="max-h-full overflow-auto pr-1">
        <button className="flex w-full items-center gap-2 py-1 text-left text-[12.5px] hover:bg-brasstint" style={{ paddingLeft: 8 }} onClick={() => onOpen(null)}>
          <span className="text-brass"><Icon name="logo" size={13} /></span>
          根目录
        </button>
        {rootKids.length === 0 && <p className="px-2 py-4 text-center text-[11px] text-muted">还没有目录，点 + 新建</p>}
        {rootKids.map((n) => <Node key={n.id} node={n} depth={0} />)}
      </div>
    </div>
  );
}
