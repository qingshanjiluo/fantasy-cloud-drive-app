import React, { useEffect, useState } from 'react';
import { Icon, useToast, useConfirm } from '../ui.jsx';
import { api, fmtSize, fmtTime } from '../api.js';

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
  const load = () => api.get('/api/shares').then((d) => setRows(d.items || [])).catch(() => {});
  useEffect(load, []);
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
  const [oldPwd, setOldPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [redeemCode, setRedeemCode] = useState('');

  const role = roles.find((r) => r.tier === Number(me?.tier ?? 0));

  const saveProfile = async () => {
    try {
      const r = await api.patch('/api/auth/profile', { display_name: displayName });
      toast.ok('资料已更新');
      onUserChange(r.user);
    } catch (e) { toast.err(e.message); }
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
        <div className="flex items-center justify-between">
          <h3 className="eyebrow">身份组</h3>
          <span className="mono text-[12px] text-brass">lv{me?.tier ?? 0} · {role?.name || '访客'}</span>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-3 text-[12px]">
          <div><span className="text-muted">存储配额</span><div className="mono">{me?.quota_bytes ? fmtSize(me.quota_bytes) : (role?.quota_bytes === 0 ? '不限' : role ? fmtSize(role.quota_bytes) : '—')}</div></div>
          <div><span className="text-muted">单文件上限</span><div className="mono">{role ? (role.max_file_bytes === 0 ? '不限' : fmtSize(role.max_file_bytes)) : '—'}</div></div>
          <div><span className="text-muted">图床</span><div className="mono">{role ? (role.image_host === 0 ? '禁用' : role.image_host === -1 ? '不限' : `${role.image_host} 个`) : '—'}</div></div>
        </div>
        <div className="mt-4 flex gap-2">
          <input className="input flex-1" placeholder="输入兑换码（RV-xxxx）升级身份组" value={redeemCode} onChange={(e) => setRedeemCode(e.target.value)} />
          <button className="btn btn-primary" disabled={!redeemCode} onClick={doRedeem}>兑换</button>
        </div>
      </section>

      <section className="card p-6">
        <h3 className="eyebrow">个人资料</h3>
        <div className="mt-4 grid grid-cols-2 gap-4">
          <label><span className="text-[12px] text-muted">邮箱</span><input className="input mt-1.5" value={me.email} disabled /></label>
          <label><span className="text-[12px] text-muted">显示名</span><input className="input mt-1.5" value={displayName} onChange={(e) => setDisplayName(e.target.value)} /></label>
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
