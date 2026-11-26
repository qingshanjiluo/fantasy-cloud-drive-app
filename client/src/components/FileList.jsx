import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
const API_BASE = import.meta.env?.VITE_API_BASE || '';

function fmtSize(bytes) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let i = 0;
  let v = bytes;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(v < 10 && i > 0 ? 1 : 0)} ${units[i]}`;
}

export function FileList({ zone, api }) {
  const [rows, setRows] = useState([]);
  const [editing, setEditing] = useState(null);
  const [editName, setEditName] = useState('');

  const load = useCallback(async () => {
    try {
      setRows(await api.req('GET', `/api/files?zone=${zone}`));
    } catch {
      /* 未登录时静默 */
    }
  }, [zone]);

  useEffect(() => {
    load();
    const on = () => load();
    window.addEventListener('fcd:refresh', on);
    window.addEventListener('focus', on);
    return () => {
      window.removeEventListener('fcd:refresh', on);
      window.removeEventListener('focus', on);
    };
  }, [load]);

  const remove = async (row) => {
    await api.req('DELETE', `/api/files/${row.id}`);
    load();
  };

  const saveRename = async (row) => {
    if (editName.trim()) {
      await api.req('PATCH', `/api/files/${row.id}`, { name: editName.trim() });
    }
    setEditing(null);
    load();
  };

  const download = async (row) => {
    try {
      const res = await fetch(`${API_BASE}/api/files/${row.id}/download`, {
        headers: { Authorization: `Bearer ${api.token}` },
      });
      if (!res.ok) throw new Error('下载失败');
      const blob = await res.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = row.original_name;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (e) {
      alert(e.message);
    }
  };

  return (
    <div className="border border-hair">
      <table className="w-full border-collapse font-mono text-xs">
        <thead>
          <tr className="border-b border-hair text-left text-[10px] tracking-widest text-white/40">
            <th className="px-4 py-2">名称</th>
            <th className="px-4 py-2 text-right">大小</th>
            <th className="px-4 py-2 text-right">创建时间</th>
            {zone === 'short' && <th className="px-4 py-2 text-right">过期</th>}
            <th className="px-4 py-2 text-right">操作</th>
          </tr>
        </thead>
        <tbody>
          <AnimatePresence>
            {rows.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-white/30">
                  空 · 拖拽文件到任意位置上传
                </td>
              </tr>
            )}
            {rows.map((row) => (
              <motion.tr
                key={row.id}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="border-b border-hair hover:bg-white/[0.03]"
              >
                <td className="max-w-[40%] truncate px-4 py-2.5">{row.original_name}</td>
                <td className="px-4 py-2.5 text-right text-white/60">{fmtSize(row.size)}</td>
                <td className="px-4 py-2.5 text-right text-white/60">{(row.created_at || '').replace('T', ' ')}</td>
                {zone === 'short' && (
                  <td className="px-4 py-2.5 text-right text-amber">{row.expires_at?.replace('T', ' ') || '—'}</td>
                )}
                <td className="whitespace-nowrap px-4 py-2.5 text-right">
                  <button onClick={() => download(row)} className="mr-2 text-white/50 hover:text-accent">
                    下载
                  </button>
                  <button
                    onClick={() => {
                      setEditing(row.id);
                      setEditName(row.original_name);
                    }}
                    className="mr-2 text-white/50 hover:text-accent"
                  >
                    重命名
                  </button>
                  <button onClick={() => remove(row)} className="text-white/50 hover:text-red-400">
                    删除
                  </button>
                </td>
              </motion.tr>
            ))}
          </AnimatePresence>
          {editing && (
            <tr className="border-b border-hair bg-white/[0.03]">
              <td colSpan={5} className="px-4 py-2">
                <input
                  autoFocus
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && saveRename({ id: editing })}
                  onBlur={() => saveRename({ id: editing })}
                  className="w-full border border-hair bg-transparent px-2 py-1 font-mono text-xs text-white"
                />
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
