import React, { useEffect, useState } from 'react';
import { Icon, useToast, useConfirm } from '../ui.jsx';
import { api, fmtSize, fmtTime } from '../api.js';

/* ---------------- 下载中心（当前下载 + 历史 + 位置/并发） ---------------- */
export function DownloadCenter({ downloads, uploads, conc, setConc, onRefresh }) {
  const toast = useToast();
  const [savedTo, setSavedTo] = useState('浏览器默认（下载）文件夹');
  const [browse, setBrowse] = useState(false);
  const cur = uploads.filter((u) => u.status === 'uploading' || u.status === 'queued');

  const pickDir = () => {
    setBrowse(true);
    // 浏览器沙箱：可用 File System Access API 选目录（若支持）
    if (window.showDirectoryPicker) {
      window.showDirectoryPicker().then((d) => {
        setSavedTo(d.name || '已选目录');
        toast.ok(`下载位置：${d.name}`);
      }).catch(() => {});
    } else {
      // 降级：仅记录意图（下载仍落浏览器默认目录）
      const n = window.prompt('输入保存位置提示（浏览器仍使用默认下载目录，此处仅标注）', savedTo);
      if (n) setSavedTo(n);
    }
    setBrowse(false);
  };

  return (
    <div className="max-w-[860px] space-y-6">
      <div>
        <h2 className="serif text-[22px]">下载中心</h2>
        <p className="mt-1 text-[12px] text-muted">当前任务、历史下载与下载位置、并发设置。</p>
      </div>

      {/* 设置 */}
      <section className="card p-5">
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-[12.5px]">
            下载位置
            <button className="btn btn-sm" onClick={pickDir}>{savedTo}</button>
          </label>
          <label className="flex items-center gap-2 text-[12.5px]">
            并发上传
            <select className="select w-[64px]" value={conc} onChange={(e) => setConc(e.target.value)}>
              {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <button className="btn btn-ghost btn-sm ml-auto" onClick={onRefresh}>刷新历史</button>
        </div>
      </section>

      {/* 当前任务 */}
      <section className="card p-5">
        <h3 className="eyebrow">当前任务 <span className="mono text-muted">({cur.length})</span></h3>
        {cur.length === 0 && <p className="mt-2 text-[11.5px] text-muted">暂无进行中的上传</p>}
        {cur.map((u) => (
          <div key={u.id} className="flex items-center justify-between border-b border-hair py-2 last:border-0">
            <span className="truncate text-[12.5px]">{u.name}</span>
            <span className="mono text-[10.5px] text-muted">
              {u.chunked && u.speed > 0 ? `${(u.speed / 1024 / 1024).toFixed(1)} MB/s · ` : ''}{u.progress}%
            </span>
          </div>
        ))}
      </section>

      {/* 历史 */}
      <section className="card overflow-hidden">
        <div className="px-5 pt-4"><h3 className="eyebrow">历史下载</h3></div>
        <div className="mt-2">
          {downloads.length === 0 && <p className="px-5 py-8 text-center text-[11.5px] text-muted">暂无下载记录</p>}
          {downloads.map((d) => (
            <div key={d.id} className="flex items-center justify-between border-b border-hair px-5 py-2.5 last:border-0">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-brass"><Icon name="download" size={13} /></span>
                <span className="truncate text-[12.5px]">{d.name}</span>
                {d.from_share ? <span className="chip" style={{ padding: '1px 6px', fontSize: 9 }}>分享</span> : null}
              </div>
              <div className="mono flex-none text-[10px] text-muted">{fmtSize(d.size)} · {fmtTime(d.created_at)}</div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

/* ---------------- 身份组管理（站长增改档位） ---------------- */
export function RoleManagePanel({ me, roles = [] }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [rows, setRows] = useState([]);
  const [editing, setEditing] = useState(null); // {tier, name, quota_gb, short_max_ttl, max_file_mb, upload_speed, download_speed, image_host, share_limit, can_manage}

  const load = () => {
    if (!me?.is_admin) return;
    api.manageRoles().then((d) => setRows(d.items || [])).catch((e) => toast.err(e.message));
  };
  useEffect(() => { load(); }, [me?.is_admin]);

  if (!me?.is_admin) return <div className="py-14 text-center text-[12px] text-muted">仅管理员可管理身份组</div>;

  const openEdit = (r) => setEditing({
    tier: r.tier, name: r.name, quota_gb: r.quota_bytes === 0 ? 0 : Math.round(r.quota_bytes / 1073741824),
    short_max_ttl: r.short_max_ttl, max_file_mb: r.max_file_bytes === 0 ? 0 : Math.round(r.max_file_bytes / 1048576),
    upload_speed: r.upload_speed, download_speed: r.download_speed,
    image_host: r.image_host, share_limit: r.share_limit, can_manage: !!r.can_manage,
    short_zone: !!r.short_zone,
    trash_days: r.trash_days ?? 30,
  });

  const save = async () => {
    try {
      await api.saveRole(editing);
      toast.ok(`lv${editing.tier} 已更新`);
      setEditing(null);
      load();
    } catch (e) { toast.err(e.message); }
  };

  const remove = async (r) => {
    if (!(await confirm({ title: '删除身份组', message: `将删除 lv${r.tier}（${r.name}），需该组无用户。`, danger: true, confirmText: '删除' }))) return;
    try { await api.deleteRole(r.tier); toast.ok('已删除'); load(); }
    catch (e) { toast.err(e.message); }
  };

  return (
    <div className="max-w-[1000px] space-y-5">
      <div>
        <h2 className="serif text-[22px]">身份组管理</h2>
        <p className="mt-1 text-[12px] text-muted">站长可增改各档配额、限速、图床与分享额度。lv0-10 为预置档，可改参数不可删。</p>
      </div>

      {editing && (
        <div className="card fade-up p-5">
          <h3 className="eyebrow">编辑 lv{editing.tier}</h3>
          <div className="mt-3 grid grid-cols-3 gap-3">
            <label><span className="text-[11px] text-muted">名称</span><input className="input mt-1" value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} /></label>
            <label><span className="text-[11px] text-muted">存储(GB，0=不限)</span><input className="input mt-1" type="number" value={editing.quota_gb} onChange={(e) => setEditing({ ...editing, quota_gb: Number(e.target.value) })} /></label>
            <label><span className="text-[11px] text-muted">单文件(MB，0=不限)</span><input className="input mt-1" type="number" value={editing.max_file_mb} onChange={(e) => setEditing({ ...editing, max_file_mb: Number(e.target.value) })} /></label>
            <label><span className="text-[11px] text-muted">上传限速(KB/s，0=不限)</span><input className="input mt-1" type="number" value={editing.upload_speed} onChange={(e) => setEditing({ ...editing, upload_speed: Number(e.target.value) })} /></label>
            <label><span className="text-[11px] text-muted">下载限速(KB/s，0=不限)</span><input className="input mt-1" type="number" value={editing.download_speed} onChange={(e) => setEditing({ ...editing, download_speed: Number(e.target.value) })} /></label>
            <label><span className="text-[11px] text-muted">图床配额(-1不限/0禁用)</span><input className="input mt-1" type="number" value={editing.image_host} onChange={(e) => setEditing({ ...editing, image_host: Number(e.target.value) })} /></label>
            <label><span className="text-[11px] text-muted">分享额度(-1不限/0禁用)</span><input className="input mt-1" type="number" value={editing.share_limit} onChange={(e) => setEditing({ ...editing, share_limit: Number(e.target.value) })} /></label>
            <label><span className="text-[11px] text-muted">短存TTL(天)</span><input className="input mt-1" type="number" value={editing.short_max_ttl} onChange={(e) => setEditing({ ...editing, short_max_ttl: Number(e.target.value) })} /></label>
            <label><span className="text-[11px] text-muted">回收站保留(天)</span><input className="input mt-1" type="number" value={editing.trash_days} onChange={(e) => setEditing({ ...editing, trash_days: Number(e.target.value) })} /></label>
            <label className="flex items-end gap-2 text-[11.5px]"><input type="checkbox" checked={editing.can_manage} onChange={(e) => setEditing({ ...editing, can_manage: e.target.checked })} />可管理</label>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button className="btn btn-ghost" onClick={() => setEditing(null)}>取消</button>
            <button className="btn btn-primary" onClick={save}>保存</button>
          </div>
        </div>
      )}

      <div className="card overflow-hidden">
        <div className="row row-head" style={{ gridTemplateColumns: '56px 78px 1fr 78px 84px 84px 74px 74px 74px 74px', cursor: 'default' }}>
          <div>等级</div><div>名称</div><div>存储</div><div>单文件</div><div>限速</div><div>图床</div><div>分享</div><div>短存</div><div>回收站</div><div className="text-right">操作</div>
        </div>
        {rows.map((r) => (
          <div key={r.tier} className="row group" style={{ gridTemplateColumns: '56px 78px 1fr 78px 84px 84px 74px 74px 74px 74px' }}>
            <div className="mono text-[11px] text-brass">lv{r.tier}</div>
            <div className="text-[12px]">{r.name}</div>
            <div className="mono text-[11px] text-muted">{r.quota_bytes === 0 ? '不限' : fmtSize(r.quota_bytes)}</div>
            <div className="mono text-[11px] text-muted">{r.max_file_bytes === 0 ? '不限' : fmtSize(r.max_file_bytes)}</div>
            <div className="mono text-[11px] text-muted">{r.upload_speed < 0 || r.upload_speed === 0 ? '不限' : `${fmtSize(r.upload_speed)}/s`}</div>
            <div className="mono text-[11px] text-muted">{r.download_speed < 0 || r.download_speed === 0 ? '不限' : `${fmtSize(r.download_speed)}/s`}</div>
            <div className="mono text-[11px] text-muted">{r.image_host === -1 ? '不限' : r.image_host === 0 ? '禁用' : r.image_host}</div>
            <div className="mono text-[11px] text-muted">{r.share_limit === -1 ? '不限' : r.share_limit === 0 ? '禁用' : r.share_limit}</div>
            <div className="mono text-[11px] text-muted">{r.short_zone ? `${r.short_max_ttl}天` : '禁用'}</div>
            <div className="mono text-[11px] text-muted">{(r.trash_days ?? 30)}天</div>
            <div className="flex justify-end gap-1 opacity-0 group-hover:opacity-100">
              <button className="btn btn-ghost btn-sm" onClick={() => openEdit(r)}>编辑</button>
              {r.tier > 10 && <button className="btn btn-ghost btn-sm" style={{ color: 'var(--danger)' }} onClick={() => remove(r)}>删除</button>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------- 信息页（站长微信/QQ + 二维码 + 给站长发消息） ---------------- */
export function InfoPanel({ contact, onSent }) {
  const toast = useToast();
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [msgs, setMsgs] = useState([]);
  const [busy, setBusy] = useState(false);
  const has = contact && (contact.wechat || contact.qq || contact.wechat_qr || contact.qq_qr);

  const loadMsgs = () => { api.myMessages().then((d) => setMsgs(d.items || [])).catch(() => {}); };
  useEffect(loadMsgs, []);

  const send = async () => {
    if (!body.trim()) { toast.err('请填写内容'); return; }
    setBusy(true);
    try {
      await api.sendMessage(subject.trim(), body.trim());
      toast.ok('消息已发送给站长');
      setSubject(''); setBody('');
      loadMsgs();
      onSent?.();
    } catch (e) { toast.err(e.message); }
    setBusy(false);
  };

  return (
    <div className="max-w-[640px] space-y-6">
      <div>
        <h2 className="serif text-[22px]">信息</h2>
        <p className="mt-1 text-[12px] text-muted">站长联系方式、二维码与给站长发消息。</p>
      </div>

      {/* 给站长发消息 */}
      <section className="card p-6">
        <h3 className="eyebrow">给站长发消息</h3>
        <div className="mt-3 space-y-3">
          <input className="input" placeholder="主题（可选）" value={subject} onChange={(e) => setSubject(e.target.value)} />
          <textarea className="input" rows={3} placeholder="内容（反馈、建议、问题）" value={body} onChange={(e) => setBody(e.target.value)} />
          <div className="flex justify-end"><button className="btn btn-primary" disabled={busy || !body.trim()} onClick={send}>{busy ? '发送中 ···' : '发送'}</button></div>
        </div>
        {msgs.length > 0 && (
          <div className="mt-4 border-t border-hair pt-3">
            <div className="eyebrow mb-2">我的消息</div>
            {msgs.map((m) => (
              <div key={m.id} className="border-b border-hair py-2 last:border-0">
                <div className="flex items-center justify-between">
                  <span className="text-[12.5px]">{m.subject || '反馈'}</span>
                  <span className="mono text-[10px] text-muted">{fmtTime(m.created_at)}</span>
                </div>
                <p className="mt-0.5 text-[12px] text-muted">{m.body}</p>
                {m.reply
                  ? <div className="mt-2 border-l-2 pl-2 text-[11.5px]" style={{ borderColor: 'var(--brass)' }}><span className="text-brass">站长回复：</span>{m.reply}</div>
                  : <div className="mt-1 text-[10.5px] text-muted">等待站长回复 ···</div>}
              </div>
            ))}
          </div>
        )}
      </section>

      {!has && <div className="card p-10 text-center text-[12px] text-muted">站长尚未填写联系信息</div>}
      {contact.wechat && (
        <section className="card flex items-center gap-5 p-6">
          <div className="flex-1">
            <div className="eyebrow">站长微信</div>
            <div className="mt-2 text-[16px]">{contact.wechat}</div>
          </div>
          {contact.wechat_qr && <img src={contact.wechat_qr} alt="微信二维码" className="h-[132px] w-[132px] border border-hair object-contain" />}
        </section>
      )}
      {contact.qq && (
        <section className="card flex items-center gap-5 p-6">
          <div className="flex-1">
            <div className="eyebrow">站长 QQ</div>
            <div className="mt-2 text-[16px]">{contact.qq}</div>
          </div>
          {contact.qq_qr && <img src={contact.qq_qr} alt="QQ 二维码" className="h-[132px] w-[132px] border border-hair object-contain" />}
        </section>
      )}
    </div>
  );
}

/* ---------------- 用户管理 ---------------- */
export function UsersPanel({ me, roles = [] }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({ email: '', password: '', display_name: '', is_admin: false, tier: 1 });
  const [open, setOpen] = useState(false);

  const load = () => {
    setLoading(true);
    api.get('/api/users').then((d) => setRows(d.items || [])).catch((e) => toast.err(e.message)).finally(() => setLoading(false));
  };
  useEffect(load, []);

  const create = async () => {
    try {
      await api.post('/api/users', form);
      toast.ok('用户已创建');
      setOpen(false);
      setForm({ email: '', password: '', display_name: '', is_admin: false, tier: 1 });
      load();
    } catch (e) { toast.err(e.message); }
  };

  const patch = async (u, body, msg) => {
    try { await api.patch(`/api/users/${u.id}`, body); toast.ok(msg); load(); }
    catch (e) { toast.err(e.message); }
  };

  const resetPwd = async (u) => {
    const pwd = window.prompt(`为 ${u.email} 设置新密码（至少 6 位）`);
    if (!pwd) return;
    await patch(u, { password: pwd }, '密码已重置');
  };

  const remove = async (u) => {
    if (!(await confirm({ title: '删除用户', message: `将永久删除 ${u.email} 及其全部文件，不可恢复。`, danger: true, confirmText: '删除' }))) return;
    try { await api.del(`/api/users/${u.id}`); toast.ok('用户已删除'); load(); }
    catch (e) { toast.err(e.message); }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-end justify-between">
        <div>
          <h2 className="serif text-[22px]">用户管理</h2>
          <p className="mt-1 text-[12px] text-muted">账号、身份组（lv0–lv10）、配额与状态。</p>
        </div>
        <button className="btn btn-primary" onClick={() => setOpen(!open)}>
          <Icon name="plus" size={12} />新建用户
        </button>
      </div>

      {open && (
        <div className="card fade-up p-5">
          <div className="grid grid-cols-2 gap-3">
            <label><span className="eyebrow">邮箱</span><input className="input mt-1.5" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="user@example.com" /></label>
            <label><span className="eyebrow">初始密码</span><input className="input mt-1.5" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="至少 6 位" /></label>
            <label><span className="eyebrow">显示名</span><input className="input mt-1.5" value={form.display_name} onChange={(e) => setForm({ ...form, display_name: e.target.value })} placeholder="可选" /></label>
            <label>
              <span className="eyebrow">身份组</span>
              <select className="select mt-1.5" value={form.tier} onChange={(e) => setForm({ ...form, tier: Number(e.target.value) })}>
                {(roles.length ? roles : Array.from({ length: 11 }, (_, i) => ({ tier: i }))).map((r) => (
                  <option key={r.tier} value={r.tier}>lv{r.tier}{r.name ? ` · ${r.name}` : ''}</option>
                ))}
              </select>
            </label>
          </div>
          <label className="mt-3 flex items-center gap-2 text-[12.5px]">
            <input type="checkbox" checked={form.is_admin} onChange={(e) => setForm({ ...form, is_admin: e.target.checked })} />
            授予管理员权限
          </label>
          <div className="mt-4 flex justify-end gap-2">
            <button className="btn btn-ghost" onClick={() => setOpen(false)}>取消</button>
            <button className="btn btn-primary" onClick={create}>创建</button>
          </div>
        </div>
      )}

      <div className="card overflow-hidden">
        <div className="row row-head" style={{ gridTemplateColumns: '1fr 70px 100px 110px 130px', cursor: 'default' }}>
          <div>账号</div><div>等级</div><div>已用</div><div>状态</div><div className="text-right">操作</div>
        </div>
        {loading && <div className="py-12 text-center text-[12px] text-muted">载入中 ···</div>}
        {rows.map((u) => (
          <div key={u.id} className="row group" style={{ gridTemplateColumns: '1fr 70px 100px 110px 130px' }}>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="truncate text-[13px]">{u.display_name || u.email}</span>
                {u.is_admin ? <span className="chip" style={{ padding: '1px 7px', fontSize: 10 }}>管理员</span> : null}
                {u.id === me.id ? <span className="mono text-[10px] text-muted">（我）</span> : null}
              </div>
              <div className="mono text-[10.5px] text-muted">{u.email}</div>
            </div>
            <div>
              <select
                className="select !w-[64px] !px-1.5 !py-0.5 text-[11px]"
                value={u.tier}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => patch(u, { tier: Number(e.target.value) }, `已调至 lv${e.target.value}`)}
              >
                {(roles.length ? roles : Array.from({ length: 11 }, (_, i) => ({ tier: i }))).map((r) => (
                  <option key={r.tier} value={r.tier}>lv{r.tier}</option>
                ))}
              </select>
            </div>
            <div className="mono text-[11px] text-muted">{fmtSize(u.used_bytes)}</div>
            <div className="text-[11.5px]" style={{ color: u.disabled || u.status === 'deactivated' ? 'var(--danger)' : u.status === 'pending' ? 'var(--brass)' : 'var(--brass-deep, var(--brass))' }}>
              {u.status === 'pending' ? '待审核' : u.disabled || u.status === 'deactivated' ? '已停用' : '正常'}
            </div>
            <div className="flex justify-end gap-1 opacity-0 group-hover:opacity-100">
              <button className="btn btn-ghost btn-sm" onClick={() => patch(u, { disabled: !u.disabled }, u.disabled ? '已启用' : '已停用')}>
                {u.disabled ? '启用' : '停用'}
              </button>
              <button className="btn btn-ghost btn-sm" onClick={() => resetPwd(u)}>重置</button>
              <button className="btn btn-ghost btn-sm" style={{ color: 'var(--danger)' }} onClick={() => remove(u)}>删除</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------- 活动日志 ---------------- */
const ACTION_LABEL = {
  login: '登录', upload: '上传', trash: '移入回收站', restore: '还原', purge: '彻底删除',
  mkdir: '新建目录', move: '移动', share: '分享', zip: '打包下载', password_change: '修改密码',
  user_create: '创建用户', user_update: '修改用户',
};

export function ActivityPanel() {
  const [rows, setRows] = useState([]);
  useEffect(() => { api.get('/api/activity').then((d) => setRows(d.items || [])).catch(() => {}); }, []);
  return (
    <div className="space-y-5">
      <div>
        <h2 className="serif text-[22px]">活动记录</h2>
        <p className="mt-1 text-[12px] text-muted">最近 50 条账号操作。</p>
      </div>
      <div className="card overflow-hidden">
        {!rows.length && <div className="py-16 text-center text-[12px] text-muted">暂无记录</div>}
        {rows.map((r) => (
          <div key={r.id} className="flex items-center justify-between border-b border-hair px-5 py-3 last:border-0">
            <div className="flex items-center gap-3">
              <span className="text-brass"><Icon name="activity" size={13} /></span>
              <span className="text-[12.5px]">{ACTION_LABEL[r.action] || r.action}</span>
              <span className="text-[12px] text-muted">{r.target}</span>
            </div>
            <span className="mono text-[10.5px] text-muted">{fmtTime(r.created_at)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------- 我的分享 ---------------- */
export function SharesPanel() {
  const toast = useToast();
  const [rows, setRows] = useState([]);
  const load = () => { api.get('/api/shares').then((d) => setRows(d.items || [])).catch(() => {}); };
  useEffect(() => { load(); }, []);
  const copy = (t) => { navigator.clipboard?.writeText(`${window.location.origin}/s/${t}`); toast.ok('链接已复制'); };
  const revoke = async (s) => { await api.del(`/api/shares/${s.id}`); toast.ok('已取消分享'); load(); };
  return (
    <div className="space-y-5">
      <div>
        <h2 className="serif text-[22px]">分享管理</h2>
        <p className="mt-1 text-[12px] text-muted">已创建的分享链接，可随时撤销。</p>
      </div>
      <div className="card overflow-hidden">
        {!rows.length && <div className="py-16 text-center text-[12px] text-muted">还没有分享链接</div>}
        {rows.map((s) => (
          <div key={s.id} className="flex items-center justify-between border-b border-hair px-5 py-3 last:border-0">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[12.5px]">
                <Icon name={s.is_folder ? 'folder' : 'file'} size={13} />
                <span className="truncate">{s.original_name || '（已删除）'}</span>
                {s.password_hash ? <span className="chip" style={{ padding: '1px 6px', fontSize: 10 }}>有提取码</span> : null}
              </div>
              <div className="mono mt-0.5 text-[10.5px] text-muted">
                /s/{s.token} · {s.expires_at ? `至 ${fmtTime(s.expires_at)}` : '永久有效'}
              </div>
            </div>
            <div className="flex gap-1">
              <button className="btn btn-ghost btn-sm" onClick={() => copy(s.token)}>复制</button>
              <button className="btn btn-ghost btn-sm" style={{ color: 'var(--danger)' }} onClick={() => revoke(s)}>撤销</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------- 设置 ---------------- */
export function SettingsPanel({ me, roles = [], onUserChange, theme, setTheme }) {
  const toast = useToast();
  const [displayName, setDisplayName] = useState(me.display_name || '');
  const [bio, setBio] = useState(me.bio || '');
  const [realName, setRealName] = useState(me.real_name || '');
  const [website, setWebsite] = useState(me.website || '');
  const [oldPwd, setOldPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [redeemCode, setRedeemCode] = useState('');

  const role = roles.find((r) => r.tier === Number(me?.tier ?? 0));

  const saveProfile = async () => {
    try {
      const r = await api.patch('/api/auth/profile', { display_name: displayName, bio, real_name: realName, website });
      toast.ok('资料已更新');
      onUserChange(r.user);
    } catch (e) { toast.err(e.message); }
  };

  const uploadAvatar = async () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = async () => {
      try {
        const r = await api.uploadAvatar(input.files[0]);
        toast.ok('头像已更新');
        api.get('/api/auth/me').then((d) => onUserChange(d.user)).catch(() => {});
      } catch (e) { toast.err(e.message); }
    };
    input.click();
  };

  const savePwd = async () => {
    try {
      await api.patch('/api/auth/profile', { password: newPwd, old_password: oldPwd });
      toast.ok('密码已修改');
      setOldPwd(''); setNewPwd('');
    } catch (e) { toast.err(e.message); }
  };

  const doRedeem = async () => {
    try {
      const r = await api.patch('/api/auth/profile', { redeem: redeemCode });
      toast.ok(`兑换成功 → lv${r.redeem?.tier}（${r.redeem?.role || ''}）`);
      setRedeemCode('');
      onUserChange(r.user);
    } catch (e) { toast.err(e.message); }
  };

  return (
    <div className="max-w-[640px] space-y-6">
      <div>
        <h2 className="serif text-[22px]">设置</h2>
        <p className="mt-1 text-[12px] text-muted">账号、身份组与界面偏好。</p>
      </div>

      <section className="card p-6">
        <div className="flex items-center gap-4">
          {me.avatar
            ? <img src={me.avatar} alt="" className="h-[64px] w-[64px] rounded-full border border-hair object-cover" />
            : <div className="grid h-[64px] w-[64px] place-items-center rounded-full border border-hair bg-brasstint text-brass"><Icon name="users" size={24} /></div>}
          <div className="flex-1">
            <div className="text-[14px]">{me.display_name || me.email}</div>
            <div className="mono text-[11px] text-muted">{me.email}</div>
            {me.bio && <div className="mt-1 text-[11.5px] text-muted">「{me.bio}」</div>}
          </div>
          <button className="btn btn-sm" onClick={uploadAvatar}>更换头像</button>
        </div>
        <div className="mt-4">
          <h3 className="eyebrow">身份组</h3>
          <div className="mt-2 flex items-center gap-2">
            <span className="mono text-[13px] text-brass">lv{me?.tier ?? 0} · {role?.name || '访客'}</span>
            <span className="mono text-[11px] text-muted">{me?.quota_bytes ? fmtSize(me.quota_bytes) : (role?.quota_bytes === 0 ? '不限' : role ? fmtSize(role.quota_bytes) : '—')}</span>
          </div>
        </div>
      </section>

      <section className="card p-6">
        <h3 className="eyebrow">兑换码</h3>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <input className="input flex-1" placeholder="输入兑换码（RV-xxxx）升级身份组" value={redeemCode} onChange={(e) => setRedeemCode(e.target.value)} />
          <button className="btn btn-primary" disabled={!redeemCode} onClick={doRedeem}>兑换升级</button>
          <button className="btn" disabled={!redeemCode} onClick={doRedeem}>快速兑换</button>
        </div>
        <div className="mt-3 text-[11px] text-muted">
          兑换码由站长发放，兑换后即时提升身份组等级（{role?.name || '当前组'}）。
        </div>
      </section>

      <section className="card p-6">
        <h3 className="eyebrow">个人资料</h3>
        <div className="mt-4 grid grid-cols-2 gap-4">
          <label><span className="text-[12px] text-muted">邮箱</span><input className="input mt-1.5" value={me.email} disabled /></label>
          <label><span className="text-[12px] text-muted">显示名</span><input className="input mt-1.5" value={displayName} onChange={(e) => setDisplayName(e.target.value)} /></label>
          <label className="col-span-2"><span className="text-[12px] text-muted">个性签名</span><input className="input mt-1.5" value={bio} onChange={(e) => setBio(e.target.value)} placeholder="一句话介绍（分享页会展示）" /></label>
          <label><span className="text-[12px] text-muted">姓名</span><input className="input mt-1.5" value={realName} onChange={(e) => setRealName(e.target.value)} /></label>
          <label><span className="text-[12px] text-muted">主页</span><input className="input mt-1.5" value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://" /></label>
        </div>
        <div className="mt-4 flex justify-end"><button className="btn" onClick={saveProfile}>保存资料</button></div>
      </section>

      <section className="card p-6">
        <h3 className="eyebrow">修改密码</h3>
        <div className="mt-4 grid grid-cols-2 gap-4">
          <label><span className="text-[12px] text-muted">当前密码</span><input className="input mt-1.5" type="password" value={oldPwd} onChange={(e) => setOldPwd(e.target.value)} /></label>
          <label><span className="text-[12px] text-muted">新密码</span><input className="input mt-1.5" type="password" value={newPwd} onChange={(e) => setNewPwd(e.target.value)} /></label>
        </div>
        <div className="mt-4 flex justify-end"><button className="btn btn-primary" disabled={!oldPwd || newPwd.length < 6} onClick={savePwd}>更新密码</button></div>
      </section>

      <section className="card p-6">
        <h3 className="eyebrow">界面主题</h3>
        <div className="mt-4 flex gap-2">
          <button className="chip" data-active={theme === 'light'} onClick={() => setTheme('light')}>象牙白</button>
          <button className="chip" data-active={theme === 'dark'} onClick={() => setTheme('dark')}>墨夜</button>
        </div>
      </section>
    </div>
  );
}
