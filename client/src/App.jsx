import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, fmtSize, fmtTime, token } from './api.js';
import { applyBrand, wireBrandEvents, brand, useBrand } from './brand.js';
import { CropDialog } from './components/CropDialog.jsx';
import { useNetStatus } from './netStatus.js';

/* 错误边界：单个视图渲染崩溃不拖垮整站（防黑屏） */
class ViewBoundary extends React.Component {
  constructor(props) { super(props); this.state = { err: null, key: 0 }; }
  static getDerivedStateFromError() { return { err: true }; }
  componentDidCatch(e) { console.error('[view]', e); }
  render() {
    if (this.state.err) {
      return (
        <div className="py-16 text-center">
          <div className="text-[13px]" style={{ color: 'var(--danger)' }}>此模块加载异常</div>
          <button className="btn btn-primary mt-3" onClick={() => this.setState({ err: null, key: this.state.key + 1 })}>重新加载</button>
        </div>
      );
    }
    return <React.Fragment key={this.state.key}>{this.props.children}</React.Fragment>;
  }
}
import { Icon, ToastProvider, ConfirmProvider, useToast, useConfirm, Menu } from './ui.jsx';
import { Login } from './components/Login.jsx';
import { FileList } from './components/FileList.jsx';
import { Preview } from './components/Preview.jsx';
import { UploadPanel } from './components/UploadPanel.jsx';
import { NewFolderDialog, RenameDialog, MoveDialog, ShareDialog, UrlImportDialog } from './components/Dialogs.jsx';
import { UsersPanel, ActivityPanel, SharesPanel, SettingsPanel, RoleManagePanel, DownloadCenter, InfoPanel } from './components/Panels.jsx';
import { SitePanel } from './components/SitePanel.jsx';
import { FileTree } from './components/FileTree.jsx';
import { PublicShare } from './components/PublicShare.jsx';

const TTL_OPTIONS = [
  ['1h', '1 小时'], ['1d', '1 天'], ['7d', '7 天'], ['30d', '30 天'],
];
const TYPE_FILTERS = [
  ['all', '全部'], ['image', '图片'], ['doc', '文档'], ['video', '视频'], ['audio', '音频'], ['archive', '压缩包'], ['other', '其他'],
];

function useLocalState(key, initial) {
  const [v, setV] = useState(() => {
    const raw = localStorage.getItem(key);
    return raw !== null ? raw : initial;
  });
  useEffect(() => { localStorage.setItem(key, String(v)); }, [key, v]);
  return [v, setV];
}

/* 图床复制菜单项构造 */
function imageHostItems(item, publicBase) {
  const imgRow = item.image_token ? item : null;
  const url = imgRow?.image_token ? `${publicBase}/d/${item.image_token}?ref=1` : null;
  if (!url) return [];
  const cleanName = item.original_name;
  return [
    { label: '复制直链', icon: 'download', onClick: () => navigator.clipboard?.writeText(url) },
    { label: '复制 <img> 标签', icon: 'text', onClick: () => navigator.clipboard?.writeText(`<img src="${url}" alt="${cleanName}" />`) },
    { label: '复制 Markdown', icon: 'text', onClick: () => navigator.clipboard?.writeText(`![](${url})`) },
  ];
}

function Shell() {
  const toast = useToast();
  const confirm = useConfirm();
  const b = useBrand();

  const [user, setUser] = useState(null);
  const [roles, setRoles] = useState([]);
  const [booted, setBooted] = useState(false);
  const [theme, setTheme] = useLocalState('fcd_theme', 'light');
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);

  useEffect(() => {
    if (!token.get()) { setBooted(true); return; }
    api.get('/api/auth/me').then((d) => {
      setUser(d.user);
      api.get('/api/roles').then((r) => setRoles(r.items || [])).catch(() => {});
    }).catch(() => token.set('')).finally(() => setBooted(true));
  }, []);

  const [view, setView] = useState('files');
  const [zone, setZone] = useLocalState('fcd_zone', 'all');
  const [ttl, setTtl] = useLocalState('fcd_ttl', '1d');
  const [typeFilter, setTypeFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [sort, setSort] = useLocalState('fcd_sort', 'created_at');
  const [dir, setDir] = useLocalState('fcd_dir', 'desc');
  const [viewMode, setViewMode] = useLocalState('fcd_view', 'list');
  const [conc, setConc] = useLocalState('fcd_conc', '3');
  const [downloads, setDownloads] = useState([]);
  const [contact, setContact] = useState({});

  const [parent, setParent] = useState(null);
  const [crumbs, setCrumbs] = useState([]);
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [stats, setStats] = useState(null);
  const [selected, setSelected] = useState(() => new Set());
  const anchorRef = useRef(null);

  const [treeOpen, setTreeOpen] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const [preview, setPreview] = useState(null);
  const [uploads, setUploads] = useState([]);
  const [dlState, setDlState] = useState(null); // { name, pct, received, total, net }
  const net = useNetStatus();
  const [showUploads, setShowUploads] = useState(false);
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderParent, setNewFolderParent] = useState(null);
  const [renameItem, setRenameItem] = useState(null);
  const [moveTargets, setMoveTargets] = useState(null);
  const [shareItem, setShareItem] = useState(null);
  const [urlImportOpen, setUrlImportOpen] = useState(false);
  const [menu, setMenu] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [announce, setAnnounce] = useState(null);
  const [announceMode, setAnnounceMode] = useState('bar');
  const [notif, setNotif] = useState(null);
  const [notifs, setNotifs] = useState([]);
  const [myMsgs, setMyMsgs] = useState([]);
  const [msgsUnread, setMsgsUnread] = useState(0);

  const fileInput = useRef(null);
  const cropInput = useRef(null);
  const [cropQueue, setCropQueue] = useState([]);   // 待裁剪图片队列
  const [cropped, setCropped] = useState([]);        // 已裁剪结果
  const cropFile = cropQueue[0];
  const onCropDone = (file) => {
    const next = [...cropped, file];
    setCropped(next);
    setCropQueue((q) => q.slice(1));
    if (cropQueue.length <= 1) {
      // 队列清空：把已裁剪的入上传
      if (next.length) pushUploads(next.map((f) => ({ file: f, relPath: null })));
      setCropped([]);
    }
  };
  const onCropSkip = () => {
    // 跳过当前（原样入队），继续下一张
    setCropped((c) => [...c, cropFile]);
    setCropQueue((q) => q.slice(1));
    if (cropQueue.length <= 1) {
      pushUploads(cropped.concat(cropFile).map((f) => ({ file: f, relPath: null })));
      setCropped([]);
    }
  };
  const folderInput = useRef(null);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(query.trim()), 250);
    return () => clearTimeout(t);
  }, [query]);

  // 公告 / 通知（合并 系统通知 + 站长消息 未读）
  const loadNotifs = useCallback(() => {
    api.get('/api/notifications').then((d) => { setNotif(d.unread || 0); setNotifs(d.items || []); }).catch(() => {});
    api.myMessages().then((d) => { setMsgsUnread(d.unread || 0); setMyMsgs(d.items || []); }).catch(() => {});
  }, []);
  useEffect(() => {
    if (!user) return;
    api.get('/api/announcements').then((d) => {
      const first = (d.items || [])[0];
      setAnnounce(first || null);
      setAnnounceMode(d.mode || 'bar');
    }).catch(() => {});
    loadNotifs();
  }, [user, view, loadNotifs]);

  const dismissAnnounce = async (persist) => {
    if (persist && announce?.id) {
      await api.post(`/api/announcements/${announce.id}/dismiss`, {}).catch(() => {});
    }
    setAnnounce(null);
  };

  const changeView = (nv) => {
    if (view === 'site' && window.__fcdSiteDirty && !window.confirm('有未保存的外观/品牌修改，先保存或放弃再离开？\n确定=放弃并离开，取消=留下')) return;
    if (view === 'site') window.__fcdSiteDirty = false;
    setView(nv);
  };

  const load = useCallback(async () => {
    if (view === 'files' || view === 'starred' || view === 'trash') {
      setLoading(true);
      const params = new URLSearchParams();
      if (debouncedQ) params.set('q', debouncedQ);
      if (zone !== 'all' && view !== 'trash' && view !== 'starred') params.set('zone', zone);
      if (typeFilter !== 'all') params.set('type', typeFilter);
      if (view === 'starred') params.set('starred', '1');
      if (view === 'trash') params.set('trash', '1');
      else if (parent) params.set('parent', parent);
      params.set('sort', sort);
      params.set('dir', dir);
      try {
        const data = await api.get(`/api/files?${params.toString()}`);
        // 图床 token：取 /api/images 里对应 file_id 的 token
        setItems(data.items || []);
        setTotal(data.total || 0);
        setCrumbs(data.crumbs || []);
        const imgFiles = (data.items || []).filter((i) => i.kind === 'image' && !i.is_folder);
        if (imgFiles.length) {
          api.get('/api/images').then((d) => {
            const map = new Map((d.items || []).map((i) => [i.file_id, i]));
            setItems((prev) => prev.map((i) => (map.get(i.id) ? { ...i, image_token: map.get(i.id).token } : i)));
          }).catch(() => {});
        }
      } catch (e) {
        if (e.status === 401) setUser(null);
        else toast.err(e.message);
      } finally {
        setLoading(false);
      }
    }
    api.get('/api/stats').then(setStats).catch(() => {});
  }, [view, zone, typeFilter, debouncedQ, parent, sort, dir, toast]);

  useEffect(() => { if (user) load(); }, [user, load]);
  useEffect(() => {
    if (view === 'center' && user) {
      api.downloads(100).then((d) => setDownloads(d.items || [])).catch(() => {});
    }
    if (view === 'info') {
      api.siteContact().then(setContact).catch(() => {});
    }
  }, [view, user]);
  useEffect(() => { setSelected(new Set()); anchorRef.current = null; }, [view, parent, zone, typeFilter, debouncedQ]);

  const toggle = (it, e) => {
    const next = new Set(selected);
    if (e?.shiftKey && anchorRef.current) {
      const ids = items.map((x) => x.id);
      const a = ids.indexOf(anchorRef.current);
      const b = ids.indexOf(it.id);
      if (a !== -1 && b !== -1) {
        const [lo, hi] = a < b ? [a, b] : [b, a];
        for (let i = lo; i <= hi; i++) next.add(ids[i]);
        setSelected(next);
        return;
      }
    }
    if (next.has(it.id)) next.delete(it.id);
    else next.add(it.id);
    anchorRef.current = it.id;
    setSelected(next);
  };
  const selectAll = () => setSelected(new Set(items.map((i) => i.id)));
  const clearSel = () => setSelected(new Set());
  const selectedItems = useMemo(() => items.filter((i) => selected.has(i.id)), [items, selected]);

  const runJobs = async (jobs) => {
    // 并发池：最多 concurrency 个任务并行，其余排队
    const concurrency = Number(conc) || 3;
    const queue = [...jobs];
    const patch = (id, p) => setUploads((prev) => prev.map((u) => (u.id === id ? { ...u, ...p } : u)));
    const runOne = async (job) => {
      patch(job.id, { status: 'uploading', chunked: job.file.size > 20 * 1024 * 1024 });
      // ETA 计算（分片/小文件都算：speed → 剩余/速度）
      const lastTick = { t: 0, base: 0 };
      const onEta = (pct, meta) => {
        const p = pct ?? 0;
        let eta = undefined;
        if (meta && meta.speed && meta.speed > 0 && p < 100) {
          const remain = job.file.size * (1 - p / 100);
          eta = remain / meta.speed; // 秒
        }
        patch(job.id, { progress: p || undefined, speed: meta?.speed ?? 0, part: meta?.part, parts: meta?.parts, uid: meta?.uid, net: meta?.net || 'online', eta });
      };
      try {
        if (job.file.size > 20 * 1024 * 1024) {
          // 自动重试：分片网络中断/临时错重试最多 2 次（带断点，uid 保留跳过已传分片）
          let attempt = 0;
          for (;;) {
            try {
              await api.uploadChunked(job.file, {
                name: job.relPath ? job.relPath.split('/').pop() : job.file.name,
                relPath: job.relPath || null,
                parent_id: parent || null,
                zone: zone === 'short' ? 'short' : 'long',
                ttl: zone === 'short' ? ttl : null,
                signal: job.controller.signal,
                resumeUid: job.uid, // 断点：保留旧 uid 续传
                onProgress: onEta,
              });
              break; // 成功
            } catch (e) {
              if (e.message === '已取消' || job.controller.signal.aborted) throw e;
              attempt += 1;
              if (attempt <= 2 && !/初始化失败|参数缺失/.test(e.message)) {
                patch(job.id, { error: `中断，${1.5 * attempt}s 后自动重试（第 ${attempt}/2）…`, status: 'uploading' });
                await new Promise((r) => setTimeout(r, 1500 * attempt));
                continue; // 重试（uploadChunked 内部查 status 跳过已传分片）
              }
              throw e;
            }
          }
        } else {
          const fd = new FormData();
          fd.append('zone', zone === 'short' ? 'short' : 'long');
          if (zone === 'short') fd.append('ttl', ttl);
          if (parent) fd.append('parent_id', String(parent));
          fd.append('files', job.file, job.file.name);
          if (job.relPath) fd.append('paths', JSON.stringify([job.relPath]));
          await api.uploadSmall(fd, {
            signal: job.controller.signal,
            onProgress: (p) => onEta(p, { speed: null }),
          });
        }
        patch(job.id, { status: 'done', progress: 100, eta: 0 });
      } catch (e) {
        patch(job.id, { status: e.message === '已取消' ? 'canceled' : 'error', error: e.message, uid: job.uid });
      }
    };
    let i = 0;
    const workers = Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
      while (i < queue.length) {
        const job = queue[i];
        i += 1;
        await runOne(job);
      }
    });
    await Promise.all(workers);
    load();
  };

  const pushUploads = (entries) => {
    const jobs = entries.map((f) => ({
      id: Math.random().toString(36).slice(2),
      name: f.relPath || f.file.name,
      size: f.file.size,
      progress: 0,
      status: 'queued',
      file: f.file,
      relPath: f.relPath,
      controller: new AbortController(),
    }));
    setUploads((prev) => [...jobs, ...prev]);
    setShowUploads(true);
    runJobs(jobs);
  };

  const handleFiles = (fileList) => {
    const arr = [...fileList].map((f) => ({ file: f, relPath: f.webkitRelativePath || null }));
    if (arr.length) pushUploads(arr);
  };

  useEffect(() => {
    let depth = 0;
    const enter = (e) => { e.preventDefault(); depth += 1; if (depth === 1) setDragging(true); };
    const leave = (e) => { e.preventDefault(); depth -= 1; if (depth <= 0) { depth = 0; setDragging(false); } };
    const drop = async (e) => {
      e.preventDefault();
      depth = 0;
      setDragging(false);
      const dt = e.dataTransfer;
      if (!dt) return;
      const itemEntries = [...dt.items].map((i) => i.webkitGetAsEntry?.()).filter(Boolean);
      if (itemEntries.length && itemEntries.some((en) => en.isDirectory)) {
        const collected = [];
        const walk = async (entry, prefix) => {
          if (entry.isFile) {
            const file = await new Promise((res) => entry.file(res));
            collected.push({ file, relPath: prefix ? `${prefix}/${file.name}` : file.name });
          } else if (entry.isDirectory) {
            const reader = entry.createReader();
            const readAll = () => new Promise((res) => reader.readEntries(res));
            let batch = await readAll();
            while (batch.length) {
              for (const child of batch) await walk(child, prefix ? `${prefix}/${entry.name}` : entry.name);
              batch = await readAll();
            }
          }
        };
        for (const en of itemEntries) await walk(en, '');
        if (collected.length) pushUploads(collected);
        return;
      }
      if (dt.files?.length) handleFiles(dt.files);
    };
    const over = (e) => e.preventDefault();
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragleave', leave);
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
    };
  }, [zone, ttl, parent]);

  const download = async (it) => {
    if (it.is_folder) { zipDownload([it.id]); return; }
    setDlState({ name: it.original_name, pct: 0, received: 0, total: it.size, net: 'online' });
    try {
      await api.downloadResume(`/api/files/${it.id}/download`, it.original_name, {
        onProgress: (pct, m) => setDlState({ name: it.original_name, pct, received: m.received, total: m.total, net: m.net }),
      });
      toast.ok(`已下载 ${it.original_name}`);
      setDlState(null);
    } catch (e) {
      toast.err(e.message);
      setDlState((s) => s && { ...s, net: 'error', err: e.message });
    }
  };
  const zipDownload = async (ids) => {
    setDlState({ name: '打包中…', pct: 0, received: 0, total: 0, net: 'online' });
    try {
      await api.downloadResume(`/api/zip?ids=${ids.join(',')}`, `fcd-export-${Date.now()}.zip`, {
        onProgress: (pct, m) => setDlState({ name: `打包下载 ${m.received != null ? fmtSize(m.received) : ''}`, pct, received: m.received, total: m.total, net: m.net }),
      });
      toast.ok('打包下载完成');
      setDlState(null);
    } catch (e) {
      toast.err(e.message);
      setDlState((s) => s && { ...s, net: 'error', err: e.message });
    }
  };
  const copyItems = async (ids, target) => {
    try {
      const r = await api.post('/api/files/batch', { ids, op: 'copy', parent_id: target });
      toast.ok(`已复制 ${r.count} 项`);
      clearSel();
      load();
    } catch (e) { toast.err(e.message); }
  };

  const doDelete = async (ids) => {
    if (!ids?.length) return;
    const ok = await confirm({
      title: view === 'trash' ? '彻底删除' : '移入回收站',
      message: view === 'trash' ? `将永久删除 ${ids.length} 项，不可恢复。` : `将把 ${ids.length} 项移入回收站（按你的身份组保留天数自动清除）。`,
      danger: true, confirmText: '确认',
    });
    if (!ok) return;
    try {
      if (ids.length === 1) await api.del(`/api/files/${ids[0]}${view === 'trash' ? '?hard=1' : ''}`);
      else await api.post('/api/files/batch', { ids, op: view === 'trash' ? 'purge' : 'delete' });
      toast.ok('已处理');
      clearSel();
      load();
    } catch (e) { toast.err(e.message); }
  };

  const doRestore = async (ids) => {
    try {
      await api.post('/api/files/batch', { ids, op: 'restore' });
      toast.ok('已还原');
      clearSel();
      load();
    } catch (e) { toast.err(e.message); }
  };

  const doStar = async (it) => {
    try {
      await api.patch(`/api/files/${it.id}`, { starred: !it.starred });
      toast.ok(it.starred ? '已取消收藏' : '已收藏');
      load();
    } catch (e) { toast.err(e.message); }
  };

  const createFolder = async (name, pid) => {
    try {
      await api.post('/api/folders', { name, parent_id: pid ?? parent, zone, ttl });
      toast.ok('目录已创建');
      setNewFolderOpen(false);
      load();
    } catch (e) { toast.err(e.message); }
  };

  const rename = async (name) => {
    try {
      await api.patch(`/api/files/${renameItem.id}`, { name });
      toast.ok('已重命名');
      setRenameItem(null);
      load();
    } catch (e) { toast.err(e.message); }
  };

  const move = async (target) => {
    if (!moveTargets) return;
    const ids = moveTargets.ids;
    const op = moveTargets.op || 'move';
    try {
      if (op === 'move') {
        if (ids.length === 1) await api.patch(`/api/files/${ids[0]}`, { parent_id: target });
        else await api.post('/api/files/batch', { ids, op: 'move', parent_id: target });
        toast.ok('已移动');
      } else {
        await copyItems(ids, target);
        toast.ok('');
      }
      setMoveTargets(null);
      clearSel();
      load();
    } catch (e) { toast.err(e.message); }
  };

  const openItem = (it) => {
    if (it.is_folder) { setParent(it.id); return; }
    setPreview(it);
  };

  const onContext = (e, it, mode) => {
    if (mode === 'download') { e.preventDefault(); download(it); return; }
    if (mode === 'restore') { e.preventDefault(); doRestore([it.id]); return; }
    if (mode === 'purge') { e.preventDefault(); doDelete([it.id]); return; }
    if (mode === 'copy' || mode === 'host') {
      e.preventDefault();
      if (mode === 'copy') {
        setMoveTargets({ ids: [it.id], op: 'copy' });
        return;
      }
      const publicBase = window.location.origin;
      const hostItems = imageHostItems(it, publicBase);
      if (!hostItems.length) { toast.err('此文件未生成图床直链（旧上传或本组未开通图床）'); return; }
      const anchor = { x: Math.min(e.clientX, window.innerWidth - 200), y: Math.min(e.clientY, window.innerHeight - 200) };
      setMenu({ anchor, items: hostItems.map((h) => ({ ...h, onClick: () => { h.onClick(); toast.ok('已复制到剪贴板'); } })) });
      return;
    }
    if (mode !== 'menu') return;
    e.preventDefault();
    e.stopPropagation();
    const anchor = {
      x: Math.min(e.clientX || e.pageX, window.innerWidth - 200),
      y: Math.min(e.clientY || e.pageY, window.innerHeight - 320),
    };
    const isImage = it.kind === 'image' && !it.is_folder;
    const menuItems = view === 'trash'
      ? [
        { label: '还原', icon: 'check', onClick: () => doRestore([it.id]) },
        { label: '彻底删除', icon: 'trash', danger: true, onClick: () => doDelete([it.id]) },
      ]
      : [
        ...(it.is_folder ? [{ label: '打开', icon: 'folder', onClick: () => openItem(it) }] : [{ label: '预览', icon: 'eye', onClick: () => setPreview(it) }]),
        { label: '下载', icon: 'download', onClick: () => download(it) },
        ...(isImage ? [{ label: '复制图床链接…', icon: 'share', onClick: () => onContext(e, it, 'host') }] : []),
        { label: '复制为新副本', icon: 'move', onClick: () => setMoveTargets({ ids: [it.id], op: 'copy' }) },
        { label: '分享', icon: 'share', onClick: () => setShareItem(it) },
        { label: '重命名', icon: 'text', onClick: () => setRenameItem(it) },
        { label: '移动到…', icon: 'move', onClick: () => setMoveTargets({ ids: [it.id], op: 'move' }) },
        { label: it.starred ? '取消收藏' : '收藏（置顶）', icon: 'star', onClick: () => doStar(it) },
        { label: '移入回收站', icon: 'trash', danger: true, onClick: () => doDelete([it.id]) },
      ];
    setMenu({ anchor, items: menuItems });
  };

  useEffect(() => {
    const onKey = (e) => {
      const tag = document.activeElement?.tagName;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return;
      if (e.key === '/') { e.preventDefault(); document.getElementById('fcd-search')?.focus(); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); selectAll(); }
      if (e.key === 'Escape') { clearSel(); setMenu(null); setTreeOpen(false); }
      if (e.key === 'Delete' && selected.size) doDelete([...selected]);
      if (e.key === 'Enter' && selected.size === 1) openItem(selectedItems[0]);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected, selectedItems, view, items]);

  if (!booted) {
    return <div className="grid min-h-screen place-items-center bg-ivory mono text-[12px] text-muted">载入中 ···</div>;
  }
  if (!user) return <Login onDone={(u) => setUser(u)} />;

  const navItems = [
    { id: 'files', label: '全部文件', icon: 'folder' },
    { id: 'starred', label: '收藏', icon: 'star' },
    { id: 'trash', label: '回收站', icon: 'trash' },
    { id: 'center', label: '下载中心', icon: 'download' },
    { id: 'shares', label: '分享', icon: 'share' },
  ];
  const adminItems = [
    { id: 'users', label: '用户管理', icon: 'users' },
    { id: 'roles', label: '身份组管理', icon: 'users' },
    { id: 'activity', label: '活动记录', icon: 'activity' },
    { id: 'site', label: '站长工具', icon: 'settings' },
    { id: 'settings', label: '设置', icon: 'settings' },
  ];
  const infoItems = [
    { id: 'info', label: '信息', icon: 'activity' },
  ];
  const usedPct = stats?.used_pct ?? 0;
  const role = roles.find((r) => r.tier === Number(user?.tier ?? 0));

  return (
    <div className="flex min-h-screen">
      <aside className={`fixed left-0 top-0 z-[120] h-screen w-[260px] flex-none flex-col overflow-y-auto border-r border-hair bg-surface px-4 py-5 transition-transform lg:sticky lg:z-auto lg:w-[248px] lg:translate-x-0 ${mobileNav ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}>
        <div className="flex items-center justify-between lg:justify-start">
          <div className="flex items-center gap-2.5 px-2">
            {b.logo ? <img src={b.logo} alt="" className="h-[18px] w-[18px] object-contain" /> : <span className="text-brass"><Icon name="logo" size={17} /></span>}
            <div>
              <div className="serif text-[15px] leading-none">幻想云盘</div>
              <div className="eyebrow mt-1">Fantasy Cloud</div>
            </div>
          </div>
          <button className="btn btn-ghost btn-sm -mr-1 p-1 lg:hidden" aria-label="收起" onClick={() => setMobileNav(false)}><Icon name="close" size={14} /></button>
        </div>

        <button
          className="nav-item mt-6"
          data-active={treeOpen}
          onClick={() => setTreeOpen(!treeOpen)}
        >
          <span className="nav-dot" />
          <Icon name="folder" size={14} />
          <span className="flex-1">文件树</span>
          <Icon name="chevron" size={11} />
        </button>

        <div className="mt-4 space-y-0.5">
          {navItems.map((n) => (
            <button
              key={n.id}
              className="nav-item"
              data-active={view === n.id}
              onClick={() => {
                changeView(n.id);
                setParent(null);
                setTypeFilter('all');
                setQuery('');
                setMobileNav(false);
              }}
            >
              <span className="nav-dot" />
              <Icon name={n.icon} size={14} />
              <span className="flex-1">{n.label}</span>
              {n.id === 'trash' && stats?.trash ? <span className="mono text-[10px] text-muted">{stats.trash}</span> : null}
              {n.id === 'starred' && stats?.starred ? <span className="mono text-[10px] text-muted">{stats.starred}</span> : null}
            </button>
          ))}
        </div>

        <div className="mt-6 px-3">
          <div className="eyebrow">存储</div>
          <div className="mt-2 h-[3px] w-full bg-hair">
            <div className="h-[3px] transition-all" style={{ width: `${usedPct}%`, background: 'var(--brass)' }} />
          </div>
          <div className="mt-2 flex justify-between mono text-[10.5px] text-muted">
            <span>{fmtSize(stats?.bytes || 0)}</span>
            <span>{stats?.quota ? fmtSize(stats.quota) : '不限'}</span>
          </div>
          <div className="mt-1 mono text-[10px] text-muted">
            {stats?.files || 0} 个文件 · {stats?.folders || 0} 个目录
          </div>
        </div>

        <div className="mt-6 space-y-0.5">
          <div className="px-3"><span className="eyebrow">管理</span></div>
          {adminItems.map((n) => (
            <button
              key={n.id}
              className="nav-item"
              data-active={view === n.id}
              onClick={() => { changeView(n.id); setMobileNav(false); }}
              disabled={!user.is_admin}
              style={{ opacity: !user.is_admin ? 0.4 : 1 }}
            >
              <span className="nav-dot" />
              <Icon name={n.icon} size={14} />
              <span className="flex-1">{n.label}</span>
            </button>
          ))}
        </div>

        <div className="mt-6 space-y-0.5">
          {infoItems.map((n) => (
            <button
              key={n.id}
              className="nav-item"
              data-active={view === n.id}
              onClick={() => { changeView(n.id); setMobileNav(false); }}
            >
              <span className="nav-dot" />
              <Icon name={n.icon} size={14} />
              <span className="flex-1">{n.label}</span>
            </button>
          ))}
        </div>

        <div className="mt-auto border-t border-hair pt-4">
          <div className="flex items-center justify-between px-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-[12.5px]">{user.display_name || user.email}</span>
                <span className="mono text-[9.5px]" style={{ color: 'var(--brass)' }}>lv{user.tier ?? 0} · {role?.name || '访客'}</span>
              </div>
              <div className="mono truncate text-[10px] text-muted">{user.is_admin ? '管理员' : '成员'}</div>
            </div>
            <div className="flex gap-1">
              <button
                className="btn btn-ghost btn-sm relative"
                title="消息（系统/站长/提权）"
                onClick={() => { loadNotifs(); setView('notifs'); }}
              >
                <Icon name="activity" size={13} />
                {(notif || 0) + (msgsUnread || 0) > 0 && <span className="absolute -right-1 -top-1 grid h-[14px] min-w-[14px] place-items-center rounded-full bg-brass px-0.5 text-[8px] text-white">{(notif || 0) + (msgsUnread || 0)}</span>}
              </button>
              <button className="btn btn-ghost btn-sm" title="切换主题" onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}>
                <Icon name={theme === 'light' ? 'moon' : 'sun'} size={13} />
              </button>
              <button
                className="btn btn-ghost btn-sm"
                title="退出"
                onClick={() => {
                  confirm({ title: '退出登录', message: '确认退出当前账号？', confirmText: '退出' }).then((ok) => {
                    if (ok) { token.set(''); setUser(null); }
                  });
                }}
              >
                <Icon name="chevron" size={13} />
              </button>
            </div>
          </div>
        </div>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col">
        {mobileNav && <div className="fixed inset-0 z-[119] bg-black/30 lg:hidden" onClick={() => setMobileNav(false)} />}
        <header className="sticky top-0 z-20 border-b border-hair bg-ivory/90 px-4 py-3 backdrop-blur sm:px-6">
          {announce && announceMode === 'bar' && (
            <div className="mb-2.5 flex items-center justify-between border px-3 py-2 text-[12px]" style={{ borderColor: 'var(--brass)', background: 'var(--brass-tint)' }}>
              <span className="min-w-0"><Icon name="activity" size={12} className="mr-1.5" /><span className="truncate">{announce.title}{announce.body ? ` · ${announce.body}` : ''}</span></span>
              <button className="btn btn-ghost btn-sm !p-0.5 flex-none" title="关闭（不再显示）" onClick={() => dismissAnnounce(true)}><Icon name="close" size={11} /></button>
            </div>
          )}
          {announce && announceMode === 'modal' && (
            <div className="fixed inset-0 z-[130] grid place-items-center bg-black/40 p-4">
              <div className="card w-full max-w-[420px] p-6 text-center">
                <div className="mx-auto grid h-[40px] w-[40px] place-items-center rounded-full bg-brasstint text-brass"><Icon name="activity" size={20} /></div>
                <h3 className="serif mt-3 text-[18px]">{announce.title}</h3>
                {announce.body && <p className="mt-2 text-[13px] text-muted">{announce.body}</p>}
                <div className="mt-5 flex gap-2">
                  <button className="btn flex-1" onClick={() => dismissAnnounce(true)}>知道了，不再显示</button>
                </div>
              </div>
            </div>
          )}
          <div className="flex items-center gap-2 sm:gap-3">
            <button className="btn btn-ghost btn-sm -ml-1 p-1 lg:hidden" aria-label="导航" onClick={() => setMobileNav(true)}><Icon name="list" size={16} /></button>
            {/* 网络状态 + 下载进度 */}
            <div className="ml-auto flex items-center gap-2 text-[11px]">
              {(net.degraded || dlState?.net === 'reconnect') && (
                <span className="flex items-center gap-1 border border-[var(--brass)] bg-[var(--brass-tint)] px-2 py-0.5 rounded-full" title="网络不稳定，上传/下载自动断点续传">
                  <span className="h-1.5 w-1.5 rounded-full" style={{ background: 'var(--brass)', animation: 'pulse 1s infinite' }} />
                  {dlState?.net === 'reconnect' ? '重连中…' : '网络不稳 · 断点续传'}
                </span>
              )}
              {dlState && (
                <span className="mono flex items-center gap-1.5">
                  <span className="text-muted">{dlState.pct}%</span>
                  <span className="inline-block h-1 w-16 overflow-hidden rounded-full bg-[var(--hair)]"><span className="block h-full bg-[var(--brass)]" style={{ width: `${dlState.pct}%` }} /></span>
                  {dlState.total ? `${(dlState.received / 1048576).toFixed(1)}/${(dlState.total / 1048576).toFixed(1)}M` : '下载中'}
                </span>
              )}
            </div>
            <div className="relative max-w-[420px] flex-1">
              <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted"><Icon name="search" size={14} /></span>
              <input
                id="fcd-search"
                className="input pl-8"
                placeholder="搜索文件名 · 按 / 聚焦"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <div className="ml-auto flex items-center gap-2">
              <button className="btn btn-ghost btn-sm" title="文件树" onClick={() => setTreeOpen(!treeOpen)}>
                <Icon name="folder" size={13} />
              </button>
              <button className="btn btn-ghost btn-sm" title="从链接存入" onClick={() => setUrlImportOpen(true)}>
                <Icon name="download" size={13} />
              </button>
              <div className="hidden items-center gap-1 sm:flex">
                <button className="btn btn-ghost btn-sm" data-active={viewMode === 'list'} onClick={() => setViewMode('list')} title="列表"><Icon name="list" size={14} /></button>
                <button className="btn btn-ghost btn-sm" data-active={viewMode === 'grid'} onClick={() => setViewMode('grid')} title="网格"><Icon name="grid" size={14} /></button>
              </div>
              {Number(user?.tier ?? 0) === 0 ? (
                <span className="mono flex items-center gap-1.5 px-2 py-1 text-[11px] text-muted" title="访客身份组无上传权限">
                  <Icon name="lock" size={12} />访客组无权限
                </span>
              ) : (
                <>
                  <button className="btn" onClick={() => { setNewFolderParent(null); setNewFolderOpen(true); }}><Icon name="plus" size={12} />新建目录</button>
                  <button className="btn btn-primary" onClick={() => fileInput.current?.click()}>
                    <Icon name="upload" size={13} />上传
                  </button>
                  <button className="btn" title="裁剪后上传图片" onClick={() => cropInput.current?.click()}>
                    <Icon name="crop" size={13} />裁剪上传
                  </button>
                </>
              )}
              <input ref={fileInput} type="file" multiple className="hidden" onChange={(e) => { handleFiles(e.target.files); e.target.value = ''; }} />
              <input ref={cropInput} type="file" accept="image/*" multiple className="hidden"
                onChange={(e) => { const imgs = [...e.target.files].filter((f) => f.type.startsWith('image/')); e.target.value = ''; if (imgs.length) setCropQueue(imgs); }} />
              <input
                ref={folderInput}
                type="file"
                multiple
                webkitdirectory="true"
                className="hidden"
                onChange={(e) => { handleFiles(e.target.files); e.target.value = ''; }}
              />
            </div>
          </div>
        </header>

        <div className="flex-1 px-4 py-5 sm:px-6 sm:py-5">
          <ViewBoundary>
          {view === 'notifs' && (
            <div className="max-w-[640px] space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="serif text-[22px]">消息中心</h2>
                <button className="btn btn-sm" onClick={() => { api.post('/api/notifications/read').then(() => { setNotif(0); loadNotifs(); }); toast.ok('已读'); }}>全部标记已读</button>
              </div>
              <div className="card overflow-hidden">
                <div className="px-4 pt-3 eyebrow">系统 / 站长 / 提权通知</div>
                {notifs.length === 0 && <div className="py-6 text-center text-[12px] text-muted">暂无通知</div>}
                {notifs.map((n) => (
                  <div key={n.id} className="flex items-start justify-between border-b border-hair px-4 py-3 last:border-0" style={{ opacity: n.read ? 0.55 : 1 }}>
                    <div>
                      <div className="text-[13px]">{n.title}</div>
                      {n.body && <div className="mt-0.5 text-[11.5px] text-muted">{n.body}</div>}
                    </div>
                    <span className="mono flex-none text-[10px] text-muted">{fmtTime(n.created_at)}</span>
                  </div>
                ))}
              </div>
              {myMsgs.length > 0 && (
                <div className="card overflow-hidden">
                  <div className="px-4 pt-3 eyebrow">我给站长的消息</div>
                  {myMsgs.map((m) => (
                    <div key={m.id} className="border-b border-hair px-4 py-3 last:border-0">
                      <div className="flex items-center justify-between">
                        <span className="text-[13px]">{m.subject || '反馈'}</span>
                        <span className="mono flex-none text-[10px] text-muted">{fmtTime(m.created_at)}</span>
                      </div>
                      <div className="mt-0.5 text-[11.5px] text-muted">{m.body}</div>
                      {m.reply
                        ? <div className="mt-2 border-l-2 pl-2 text-[11.5px]" style={{ borderColor: 'var(--brass)' }}><span className="text-brass">站长回复：</span>{m.reply}</div>
                        : <div className="mt-1 text-[10.5px] text-muted">等待站长回复 ···</div>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {(view === 'files' || view === 'starred' || view === 'trash') && (
            <div style={{ backgroundImage: 'var(--fcd-bg-files)' }}>
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1.5 text-[13px]">
                  <button className="btn btn-ghost btn-sm" onClick={() => { setParent(null); setView('files'); }}>
                    <Icon name="logo" size={12} />根目录
                  </button>
                  {crumbs.map((c) => (
                    <React.Fragment key={c.id}>
                      <span className="text-muted"><Icon name="chevron" size={11} /></span>
                      <button className="btn btn-ghost btn-sm" onClick={() => setParent(c.id)}>{c.name}</button>
                    </React.Fragment>
                  ))}
                  {view === 'starred' ? <span className="chip ml-2" data-active="true">收藏（置顶）</span> : null}
                  {view === 'trash' ? <span className="chip ml-2" data-active="true">回收站</span> : null}
                </div>

                <div className="flex items-center gap-3">
                  {view !== 'trash' && view !== 'starred' && (
                    <div className="flex items-center gap-1">
                      {[['all', '全部'], ['long', '长存区'], ['short', '短存区']].map(([v, l]) => (
                        <button key={v} className="chip" data-active={zone === v} onClick={() => setZone(v)}>{l}</button>
                      ))}
                    </div>
                  )}
                  {view !== 'trash' && zone === 'short' && (
                    <select className="select w-[104px]" value={ttl} onChange={(e) => setTtl(e.target.value)}>
                      {TTL_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </select>
                  )}
                  <select
                    className="select w-[120px]"
                    value={`${sort}:${dir}`}
                    onChange={(e) => { const [s, d] = e.target.value.split(':'); setSort(s); setDir(d); }}
                  >
                    <option value="created_at:desc">最新优先</option>
                    <option value="created_at:asc">最旧优先</option>
                    <option value="name:asc">名称 A→Z</option>
                    <option value="name:desc">名称 Z→A</option>
                    <option value="size:desc">容量大→小</option>
                    <option value="size:asc">容量小→大</option>
                  </select>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                {view !== 'trash' && TYPE_FILTERS.map(([v, l]) => (
                  <button key={v} className="chip" data-active={typeFilter === v} onClick={() => setTypeFilter(v)}>{l}</button>
                ))}
                <label className="ml-2 flex items-center gap-1.5 text-[11.5px] text-muted select-none">
                  <input type="checkbox" checked={items.length > 0 && selected.size === items.length}
                    onChange={(e) => e.target.checked ? selectAll() : clearSel()} />
                  全选
                </label>
                {view === 'trash' && items.length > 0 && (
                  <button className="btn btn-sm btn-danger" onClick={async () => {
                    if (!(await confirm({ title: '清空回收站', message: `将永久删除回收站全部 ${items.length} 项，不可恢复。`, danger: true, confirmText: '清空' }))) return;
                    try { await api.post('/api/files/batch', { ids: items.map((i) => i.id), op: 'purge' }); toast.ok('回收站已清空'); setSelected(new Set()); load(); } catch (e) { toast.err(e.message); }
                  }}><Icon name="trash" size={12} />清空回收站</button>
                )}
                <span className="ml-auto mono text-[10.5px] text-muted">{items.length} 项</span>
              </div>

              <div className="mt-4">
                <FileList
                  items={items}
                  viewMode={viewMode}
                  selected={selected}
                  onToggle={toggle}
                  onOpen={openItem}
                  onContext={onContext}
                  zone={zone}
                  trash={view === 'trash'}
                  loading={loading}
                  sort={sort}
                  dir={dir}
                  onSort={(k) => { if (sort === k) setDir(dir === 'asc' ? 'desc' : 'asc'); else { setSort(k); setDir('asc'); } }}
                />
                {total > items.length && (
                  <button
                    className="btn btn-ghost mt-3 w-full justify-center"
                    onClick={() => {
                      // 追加下一页：临时放大 limit 重新拉取
                      const p2 = new URLSearchParams();
                      if (debouncedQ) p2.set('q', debouncedQ);
                      if (zone !== 'all' && view !== 'trash' && view !== 'starred') p2.set('zone', zone);
                      if (typeFilter !== 'all') p2.set('type', typeFilter);
                      if (view === 'starred') p2.set('starred', '1');
                      if (view === 'trash') p2.set('trash', '1');
                      else if (parent) p2.set('parent', parent);
                      p2.set('sort', sort); p2.set('dir', dir);
                      p2.set('limit', String(Math.min(200, items.length + 100)));
                      api.get(`/api/files?${p2.toString()}`).then((d) => { setItems(d.items || []); setTotal(d.total || 0); }).catch(() => {});
                    }}
                  >
                    加载更多（已显示 {items.length} / {total}）
                  </button>
                )}
              </div>
            </>
            </div>
          )}

          {view === 'users' && <UsersPanel me={user} roles={roles} />}
          {view === 'roles' && <RoleManagePanel me={user} roles={roles} />}
          {view === 'activity' && <ActivityPanel />}
          {view === 'shares' && <SharesPanel />}
          {view === 'site' && <SitePanel />}
          {view === 'center' && <DownloadCenter downloads={downloads} uploads={uploads} conc={conc} setConc={setConc} onRefresh={() => api.downloads(100).then((d) => setDownloads(d.items || [])).catch(() => {})} />}
          {view === 'info' && <InfoPanel contact={contact} onSent={() => loadNotifs()} />}
          {view === 'settings' && <SettingsPanel me={user} roles={roles} onUserChange={setUser} theme={theme} setTheme={setTheme} />}
          </ViewBoundary>
        </div>
      </main>

      <FileTree
        open={treeOpen}
        onClose={() => setTreeOpen(false)}
        parent={parent}
        onOpen={(id) => { setParent(id); setView('files'); }}
        onNewFolder={(pid) => { setNewFolderParent(pid); setNewFolderOpen(true); }}
        onRename={(node) => setRenameItem(node)}
        onDelete={(node) => doDelete([node.id])}
      />

      {selected.size > 0 && (
        <div className="fade-up fixed bottom-5 left-1/2 z-[100] flex -translate-x-1/2 items-center gap-2 border border-hair bg-surface px-4 py-2.5 shadow-s2">
          <span className="mono text-[11.5px] text-muted">已选 {selected.size} 项</span>
          <span className="mx-1 h-4 w-px bg-hair" />
          {view === 'trash' ? (
            <>
              <button className="btn btn-sm" onClick={() => doRestore([...selected])}><Icon name="check" size={12} />还原</button>
              <button className="btn btn-sm btn-danger" onClick={() => doDelete([...selected])}><Icon name="trash" size={12} />彻底删除</button>
            </>
          ) : (
            <>
              <button className="btn btn-sm" onClick={() => zipDownload([...selected])}><Icon name="download" size={12} />打包下载</button>
              <button className="btn btn-sm" onClick={() => setMoveTargets({ ids: [...selected], op: 'move' })}><Icon name="move" size={12} />移动</button>
              <button className="btn btn-sm" onClick={() => setMoveTargets({ ids: [...selected], op: 'copy' })}><Icon name="check" size={12} />复制</button>
              <button
                className="btn btn-sm"
                onClick={() => api.post('/api/files/batch', { ids: [...selected], op: 'star' }).then(() => { toast.ok('已收藏置顶'); load(); }).catch((e) => toast.err(e.message))}
              >
                <Icon name="star" size={12} />收藏
              </button>
              <button className="btn btn-sm" onClick={() => setShareItem({ id: [...selected][0], original_name: `${selected.size} 项`, multi: [...selected] })}>
                <Icon name="share" size={12} />分享
              </button>
              <button className="btn btn-sm btn-danger" onClick={() => doDelete([...selected])}><Icon name="trash" size={12} />删除</button>
            </>
          )}
          <button className="btn btn-ghost btn-sm" onClick={clearSel}><Icon name="close" size={12} /></button>
        </div>
      )}

      {dragging && (
        <div className="drop-overlay">
          <div className="drop-box">
            松开以上传 · {zone === 'short' ? `短存区 ${ttl}` : '长存区'}
            <div className="mt-2 text-center text-[11.5px] text-muted">支持整个文件夹拖入，自动保留目录结构；超过 20MB 的文件自动走分片断点通道</div>
          </div>
        </div>
      )}

      <Preview
        item={preview}
        items={items.filter((i) => !i.is_folder)}
        onClose={() => setPreview(null)}
        onNavigate={(d) => {
          const list = items.filter((i) => !i.is_folder);
          if (!list.length || !preview) return;
          const idx = list.findIndex((x) => x.id === preview.id);
          const next = list[(idx + d + list.length) % list.length];
          if (next) setPreview(next);
        }}
        onShare={(it) => setShareItem(it)}
        onDownload={download}
        onHost={(it) => {
          const publicBase = window.location.origin;
          const hostItems = imageHostItems(it, publicBase);
          if (!hostItems.length) { toast.err('此文件未生成图床直链'); return; }
          setMenu({ anchor: { x: window.innerWidth - 260, y: 120 }, items: hostItems.map((h) => ({ ...h, onClick: () => { h.onClick(); toast.ok('已复制到剪贴板'); } })) });
        }}
      />

      <UploadPanel
        uploads={showUploads ? uploads : []}
        onCancel={(u) => u.controller.abort()}
        onRetry={(u) => {
          // 断点续传：分片任务保留 uid 与 file 重新排队
          const job = { ...u, status: 'queued', progress: 0, controller: new AbortController() };
          runJobs([job]);
        }}
        onClose={() => setShowUploads(false)}
        net={net}
      />

      <NewFolderDialog open={newFolderOpen} onClose={() => setNewFolderOpen(false)} onCreate={(name) => createFolder(name, newFolderParent)} zone={zone} ttl={ttl} parentName={newFolderParent ? '指定目录' : '当前位置'} />
      <RenameDialog open={!!renameItem} item={renameItem} onClose={() => setRenameItem(null)} onRename={rename} />
      <MoveDialog open={!!moveTargets} onClose={() => setMoveTargets(null)} onMove={move} excludeIds={moveTargets?.ids || []} copyMode={moveTargets?.op === 'copy'} />
      <ShareDialog open={!!shareItem} item={shareItem} onClose={() => setShareItem(null)} />
      <UrlImportDialog open={urlImportOpen} onClose={() => setUrlImportOpen(false)} onImported={() => { load(); }} parent={parent} />

      {menu && <Menu anchor={menu.anchor} items={menu.items} onClose={() => setMenu(null)} />}

      {cropFile && <CropDialog file={cropFile} onDone={onCropDone} onCancel={onCropSkip} />}
    </div>
  );
}

/* 品牌注入：favicon + 大图标 + 背景图（逻辑见 ./brand.js） */
function BrandApplier() {
  useEffect(() => {
    wireBrandEvents();
    applyBrand();
  }, []);
  return null;
}

export default function App() {
  const path = window.location.pathname;
  const shareMatch = path.match(/^\/s\/([A-Za-z0-9_-]+)/);
  if (shareMatch) return (<><BrandApplier /><PublicShare token={shareMatch[1]} /></>);
  return (
    <>
      <BrandApplier />
      <ToastProvider>
        <ConfirmProvider>
          <Shell />
        </ConfirmProvider>
      </ToastProvider>
    </>
  );
}
