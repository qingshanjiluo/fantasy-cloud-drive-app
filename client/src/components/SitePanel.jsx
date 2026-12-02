import React, { useEffect, useState } from 'react';
import { Icon, useToast, useConfirm } from '../ui.jsx';
import { api, fmtSize, fmtTime } from '../api.js';
import { CropDialog } from './CropDialog.jsx';

/* ---------------- 站长工具 ---------------- */
export function SitePanel() {
  const toast = useToast();
  const confirm = useConfirm();
  const [data, setData] = useState(null);
  const [roles, setRoles] = useState([]);
  const [busy, setBusy] = useState(false);

  const load = () => {
    api.get('/api/site').then(setData).catch((e) => toast.err(e.message));
    api.get('/api/roles').then((d) => setRoles(d.items || [])).catch(() => {});
    api.get('/api/site/messages').then((d) => setInbox(d.items || [])).catch(() => {});
    api.announceMode().then((d) => setAnnMode(d.mode || 'bar')).catch(() => {});
  };
  useEffect(load, []);

  // 全站空间 / 全站文件管理
  const [space, setSpace] = useState(null);
  const [fFiles, setFFiles] = useState([]);
  const [fQ, setFQ] = useState('');
  const [fType, setFType] = useState('file');
  const [fOwner, setFOwner] = useState('0');
  const [fBusy, setFBusy] = useState(false);
  const loadStorage = () => api.adminStorage().then(setSpace).catch((e) => toast.err(e.message));
  const loadFiles = (over = {}) => { setFBusy(true); const p = { q: over.q ?? fQ, type: over.type ?? fType, owner_id: Number(over.owner_id ?? fOwner) }; api.adminFiles(p).then((d) => setFFiles(d.items || [])).catch((e) => toast.err(e.message)).finally(() => setFBusy(false)); };
  useEffect(() => { loadStorage(); }, []);
  const tierName = (t) => roles.find((r) => r.tier === t)?.name || ('lv' + t);
  const forceDelete = async (f) => { if (!await confirm(`强删「${f.original_name}」（属主 ${f.display_name || f.email}）？彻底删除不可恢复`)) return; try { await api.adminForceDelete(f.id); toast.ok('已彻底删除'); loadFiles(); loadStorage(); } catch (e) { toast.err(e.message); } };
  const moveFile = async (f) => { const to = prompt('转移到用户 id（数字，输入目标用户 id）：', ''); if (!to) return; try { await api.adminMove(f.id, Number(to)); toast.ok('已转移'); loadFiles(); loadStorage(); } catch (e) { toast.err(e.message); } };

  const [inbox, setInbox] = useState([]);
  const [annMode, setAnnMode] = useState('bar');
  // 外观/品牌草稿态（不实时保存）
  const [draft, setDraft] = useState(null);
  const [dirty, setDirty] = useState(false);
  useEffect(() => { if (data?.settings) setDraft(data.settings); }, [data]);
  useEffect(() => { window.__fcdSiteDirty = dirty; }, [dirty]);
  useEffect(() => {
    if (!dirty) return;
    const h = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  const dd = (k) => ({ ...draft, [k]: draft[k] });
  const setK = (k, v) => { setDraft((d) => ({ ...d, [k]: v })); setDirty(true); };

  const commitAppearance = async () => {
    setBusy(true);
    try {
      await api.post('/api/site/settings', draft);
      toast.ok('外观与品牌已保存，全站即时生效');
      setDirty(false);
      load();
      window.dispatchEvent(new Event('fcd-brand'));
    } catch (e) { toast.err(e.message); }
    setBusy(false);
  };
  const resetDraft = () => { setDraft(data.settings); setDirty(false); };

  const [cropBrand, setCropBrand] = useState(null); // { key, file } 待裁剪品牌素材

  const doUploadBrand = async (key, file) => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('key', key);
    const r = await api.post('/api/site/branding', fd).catch((e) => { toast.err(e.message); return null; });
    if (r) {
      setDraft((d) => ({ ...d, [key]: r.url }));
      setDirty(true);
      window.dispatchEvent(new Event('fcd-brand'));
      toast.ok(`${key === 'favicon' ? '图标' : '素材'}已上传，点「保存」全站生效`);
    }
  };

  const uploadBrand = (key) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = () => { if (input.files[0]) setCropBrand({ key, file: input.files[0] }); };
    input.click();
  };
  const onCropBrandDone = async (cropped) => { if (cropBrand) await doUploadBrand(cropBrand.key, cropped); setCropBrand(null); };
  const onCropBrandSkip = async () => { if (cropBrand) await doUploadBrand(cropBrand.key, cropBrand.file); setCropBrand(null); };
  // logo 多尺寸一键替换：把主 logo 同时应用到 大图标 + favicon
  const applyLogoAll = (url) => {
    setDraft((d) => ({ ...d, logo: url, logo_lg: url, favicon: url }));
    setDirty(true);
  };
  const replyMsg = async (m) => {
    const r = window.prompt(`回复 ${m.display_name || m.email}：`, '');
    if (r === null) return;
    await api.post(`/api/site/messages/${m.id}/reply`, { reply: r }).catch((e) => toast.err(e.message));
    toast.ok('已回复');
    load();
  };

  const saveSettings = async (patch) => {
    setBusy(true);
    try {
      await api.post('/api/site/settings', patch);
      toast.ok('已保存');
      load();
    } catch (e) { toast.err(e.message); }
    setBusy(false);
  };
  const s = data?.settings || {};

  const genInvites = async () => {
    const count = Number(document.getElementById('inv-count')?.value || 5);
    const maxUse = Number(document.getElementById('inv-use')?.value || 1);
    const expH = Number(document.getElementById('inv-exp')?.value || 0);
    const tier = Number(document.getElementById('inv-tier')?.value || 0);
    const r = await api.post('/api/site/invites', { count, max_use: maxUse, expires_hours: expH, target_tier: tier });
    toast.ok(`已生成 ${r.codes.length} 个 lv${r.target_tier} 邀请码`);
    load();
  };
  const genRedeems = async () => {
    const tier = Number(document.getElementById('redeem-tier')?.value || 3);
    const count = Number(document.getElementById('redeem-count')?.value || 5);
    const maxUse = Number(document.getElementById('redeem-use')?.value || 1);
    const expH = Number(document.getElementById('redeem-exp')?.value || 0);
    const r = await api.post('/api/site/redeems', { count, target_tier: tier, max_use: maxUse, expires_hours: expH });
    toast.ok(`已生成 ${r.codes.length} 个 lv${tier} 兑换码`);
    load();
  };

  const review = async (u, approve) => {
    if (!approve && !(await confirm({ title: '拒绝用户', message: `将停用 ${u.email}`, danger: true, confirmText: '拒绝' }))) return;
    try { await api.post('/api/site/review', { user_id: u.id, approve }); toast.ok(approve ? '已通过' : '已拒绝'); load(); }
    catch (e) { toast.err(e.message); }
  };

  const silence = async () => {
    if (!(await confirm({ title: '静默清除', message: `将停用超过 ${s.cleanup_inactive_days || 0} 天未登录的非管理员账号（保留数据）。`, confirmText: '执行' }))) return;
    const r = await api.post('/api/site/silence');
    toast.ok(r.deactivated ? `已停用 ${r.deactivated} 个账号` : r.note || '完成');
  };

  const announce = async () => {
    const title = window.prompt('公告标题');
    if (!title) return;
    const body = window.prompt('公告内容（可空）') || '';
    await api.post('/api/site/announce', { title, body });
    toast.ok('公告已发布并推送用户');
    load();
  };

  const uploadBrandOld = null; // 旧版已被 draft 版 uploadBrand 取代

  if (!data || !draft) return <div className="py-20 text-center text-[12px] text-muted">载入中 ···</div>;

  const S = ({ label, k, type = 'checkbox', value, onChange, opts }) => (
    <label className="flex items-center justify-between gap-3 py-1.5">
      <span className="text-[12.5px]">{label}</span>
      {type === 'checkbox'
        ? <input type="checkbox" checked={value === '1'} onChange={(e) => onChange({ [k]: e.target.checked ? '1' : '0' })} />
        : <input className="input w-[130px]" type={type} value={value ?? ''} onChange={(e) => onChange({ [k]: e.target.value })} />
      }
      {opts}
    </label>
  );

  return (
    <div className="max-w-[960px] space-y-6">
      <div>
        <h2 className="serif text-[22px]">站长工具</h2>
        <p className="mt-1 text-[12px] text-muted">注册通道 / 邀请码 / 兑换码 / 审核 / 静默清除 / 外观 / 公告。</p>
      </div>

      {/* 注册通道 */}
      <section className="card p-5">
        <h3 className="eyebrow">注册通道</h3>
        <div className="mt-3 grid grid-cols-2 gap-x-8">
          <S label="开启注册" k="register_open" value={draft.register_open} onChange={(p) => setK('register_open', p.register_open)} />
          <S label="需邀请码" k="register_invite" value={draft.register_invite} onChange={(p) => setK('register_invite', p.register_invite)} />
          <S label="新注册需审核" k="register_review" value={draft.register_review} onChange={(p) => setK('register_review', p.register_review)} />
        </div>

        <h3 className="eyebrow mt-5">待审核 <span className="mono text-muted">({data.pending.length})</span></h3>
        {data.pending.length === 0 && <p className="mt-1 text-[11.5px] text-muted">无待审账号</p>}
        {data.pending.map((u) => (
          <div key={u.id} className="flex items-center justify-between border-b border-hair py-2 last:border-0">
            <div>
              <span className="text-[12.5px]">{u.display_name || u.email}</span>
              <span className="mono ml-2 text-[10.5px] text-muted">{u.email} · {fmtTime(u.created_at)}</span>
            </div>
            <div className="flex gap-1.5">
              <button className="btn btn-sm" onClick={() => review(u, true)}>通过</button>
              <button className="btn btn-sm btn-danger" onClick={() => review(u, false)}>拒绝</button>
            </div>
          </div>
        ))}
      </section>

      {/* 邀请码 / 兑换码 */}
      <section className="grid grid-cols-2 gap-5">
        <div className="card p-5">
          <div className="flex items-center justify-between">
            <h3 className="eyebrow">邀请码（注册）</h3>
            <button className="btn btn-sm" onClick={genInvites}><Icon name="plus" size={11} />生成</button>
            <button className="btn btn-sm" title="快捷：生成 1 个注册即 lv3 的邀请码" onClick={async () => {
              document.getElementById('inv-count').value = 1;
              document.getElementById('inv-tier').value = 3;
              await genInvites();
            }}>生成 lv3 邀请码</button>
          </div>
          <div className="mt-2 flex items-center gap-2 text-[11.5px]">
            <span className="text-muted">数量</span><input id="inv-count" className="input w-[52px]" type="number" defaultValue={5} min={1} max={50} />
            <span className="text-muted">次数</span><input id="inv-use" className="input w-[52px]" type="number" defaultValue={1} min={1} />
            <span className="text-muted">过期(h)</span><input id="inv-exp" className="input w-[64px]" type="number" defaultValue={0} min={0} title="0=不过期" />
            <span className="text-muted">权限</span>
            <select id="inv-tier" className="select" defaultValue={0} title="注册后身份组">
              {roles.map((r) => <option key={r.tier} value={r.tier}>lv{r.tier} {r.name}</option>)}
            </select>
          </div>
          <div className="mt-3 max-h-[140px] overflow-auto">
            {data.invites.length === 0 && <p className="text-[11.5px] text-muted">暂无</p>}
            {data.invites.map((i) => (
              <div key={i.code} className="flex items-center justify-between border-b border-hair py-1.5 last:border-0">
                <span className="mono text-[11px]">{i.code}</span>
                <span className="mono text-[10px] text-muted">{i.target_tier ? `lv${i.target_tier} · ` : ''}{i.used}/{i.max_use}{i.expires_at ? ` · 至 ${i.expires_at}` : ''}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="card p-5">
          <div className="flex items-center justify-between">
            <h3 className="eyebrow">兑换码（提权）</h3>
            <button className="btn btn-sm" onClick={genRedeems}><Icon name="plus" size={11} />生成</button>
          </div>
          <div className="mt-2 flex items-center gap-2 text-[11.5px]">
            <span className="text-muted">目标组</span>
            <select id="redeem-tier" className="select w-[72px]" defaultValue="3">
              {roles.map((r) => <option key={r.tier} value={r.tier}>lv{r.tier}</option>)}
            </select>
            <span className="text-muted">数量</span><input id="redeem-count" className="input w-[52px]" type="number" defaultValue={5} min={1} max={50} />
            <span className="text-muted">次数</span><input id="redeem-use" className="input w-[52px]" type="number" defaultValue={1} min={1} />
            <span className="text-muted">过期(h)</span><input id="redeem-exp" className="input w-[64px]" type="number" defaultValue={0} min={0} title="0=不过期" />
          </div>
          <div className="mt-3 max-h-[140px] overflow-auto">
            {data.redeems.length === 0 && <p className="text-[11.5px] text-muted">暂无</p>}
            {data.redeems.map((i) => (
              <div key={i.code} className="flex items-center justify-between border-b border-hair py-1.5 last:border-0">
                <code className="text-[12px] text-brass">{i.code}</code>
                <span className="mono text-[10px] text-muted">→ lv{i.target_tier} · {i.used}/{i.max_use}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 静默清除 */}
      <section className="card p-5">
        <h3 className="eyebrow">静默账号自动清除</h3>
        <div className="mt-3 flex items-center gap-3">
          <label className="flex items-center gap-2 text-[12.5px]">
            超过
            <input className="input w-[64px]" type="number" defaultValue={s.cleanup_inactive_days || 0} id="silence-days" />
            天未登录自动停用
          </label>
          <button className="btn btn-sm" onClick={() => saveSettings({ cleanup_inactive_days: document.getElementById('silence-days').value })}>保存</button>
          <button className="btn btn-sm" onClick={silence}>立即执行</button>
        </div>
      </section>

      {/* 外观与品牌（草稿保存 + 下拉 + 背景/Logo 多尺寸） */}
      <section className="card p-5">
        <div className="flex items-center justify-between">
          <h3 className="eyebrow">外观与品牌</h3>
          {dirty
            ? <span className="mono text-[10.5px]" style={{ color: 'var(--brass)' }}>有未保存修改</span>
            : <span className="mono text-[10.5px] text-muted">已同步</span>}
        </div>

        {/* 主题/布局/圆角 下拉 */}
        <div className="mt-3 grid grid-cols-2 gap-3">
          <label><span className="text-[11px] text-muted">登录布局</span>
            <select className="select mt-1" value={draft.login_layout} onChange={(e) => setK('login_layout', e.target.value)}>
              <option value="split">左半图（split）</option>
              <option value="center">居中（center）</option>
            </select>
          </label>
          <label><span className="text-[11px] text-muted">默认主题</span>
            <select className="select mt-1" value={draft.theme_default} onChange={(e) => setK('theme_default', e.target.value)}>
              <option value="light">象牙白（light）</option>
              <option value="dark">墨夜（dark）</option>
            </select>
          </label>
          <label><span className="text-[11px] text-muted">圆角</span>
            <select className="select mt-1" value={draft.radius} onChange={(e) => setK('radius', e.target.value)}>
              <option value="0">直角（0px）</option>
              <option value="2">小圆角（2px）</option>
              <option value="6">圆角（6px）</option>
              <option value="12">大圆角（12px）</option>
              <option value="20">胶囊（20px）</option>
            </select>
          </label>
          <label><span className="text-[11px] text-muted">默认身份组</span>
            <select className="select mt-1" value={String(draft.register_tier)} onChange={(e) => setK('register_tier', e.target.value)}>
              <option value="0">lv0 访客（防刷号）</option>
              <option value="1">lv1 新人</option>
              <option value="2">lv2 成员</option>
              <option value="3">lv3 进阶</option>
              <option value="4">lv4 资深</option>
            </select>
          </label>
          <label><span className="text-[11px] text-muted">网站主色</span>
            <div className="mt-1 flex items-center gap-2">
              <input className="input w-[80px]" type="color" value={draft.site_accent || '#b08d57'} onChange={(e) => setK('site_accent', e.target.value)} />
              <input className="input w-[90px]" value={draft.site_accent || ''} onChange={(e) => setK('site_accent', e.target.value)} placeholder="#b08d57" />
              {draft.site_accent && <button className="btn btn-ghost btn-sm" onClick={() => setK('site_accent', '')}>重置</button>}
            </div>
          </label>
          <label><span className="text-[11px] text-muted">背景图透明度（低=更透明，logo/卡片可见）</span>
            <div className="mt-1 flex items-center gap-2">
              <input type="range" min="0" max="100" value={draft.bg_opacity ?? 40} onChange={(e) => setK('bg_opacity', e.target.value)} style={{ width: 140 }} />
              <span className="mono text-[11px] text-muted">{draft.bg_opacity ?? 40}%</span>
            </div>
          </label>
          <label className="flex items-center justify-between gap-3">
            <span className="text-[11px] text-muted">面板半透明（透出背景图）</span>
            <input type="checkbox" checked={draft.panel_transparent === '1'} onChange={(e) => setK('panel_transparent', e.target.checked ? '1' : '0')} />
          </label>
          <label><span className="text-[11px] text-muted">面板不透明度（开启上面后，高=更不透明）</span>
            <div className="mt-1 flex items-center gap-2">
              <input type="range" min="5" max="100" value={draft.panel_opacity ?? 72} onChange={(e) => setK('panel_opacity', e.target.value)} style={{ width: 140 }} />
              <span className="mono text-[11px] text-muted">{draft.panel_opacity ?? 72}%</span>
            </div>
          </label>
          <label className="col-span-2"><span className="text-[11px] text-muted">公告栏文字（可空）</span>
            <input className="input mt-1" value={draft.announcement_text || ''} onChange={(e) => setK('announcement_text', e.target.value)} placeholder="顶栏/登录页滚动公告" /></label>
          <label className="col-span-2"><span className="text-[11px] text-muted">登录弹窗文案（可空）</span>
            <input className="input mt-1" value={draft.modal_notice || ''} onChange={(e) => setK('modal_notice', e.target.value)} /></label>
        </div>

        {/* Logo 多尺寸 + 一键替换 */}
        <div className="mt-4 border-t border-hair pt-3">
          <div className="eyebrow mb-2">Logo（标签页小图标 / 侧栏 / 大图标，可一键同步）</div>
          <div className="flex flex-wrap items-center gap-2">
            <button className="btn btn-sm" onClick={() => uploadBrand('logo')}>主 Logo</button>
            <button className="btn btn-sm" onClick={() => uploadBrand('favicon')} title="浏览器标签页小图标">小图标（favicon）</button>
            <button className="btn btn-sm" onClick={() => uploadBrand('logo_lg')} title="登录页/侧栏大图标">大图标</button>
            <button className="btn btn-ghost btn-sm" disabled={!draft.logo} onClick={() => applyLogoAll(draft.logo)} title="把主 Logo 同步到 小图标+大图标">一键替换全部</button>
            {draft.logo && <img src={draft.logo} alt="" className="h-6 w-6 border border-hair object-contain" />}
          </div>
        </div>

        {/* 背景图（全局 + 各功能页） */}
        <div className="mt-4 border-t border-hair pt-3">
          <div className="eyebrow mb-2">背景图</div>
          <div className="grid grid-cols-2 gap-3">
            <label><span className="text-[11px] text-muted">全局背景</span>
              <div className="mt-1 flex items-center gap-2">
                <button className="btn btn-sm" onClick={() => uploadBrand('bg_global')}>上传</button>
                {draft.bg_global && <img src={draft.bg_global} alt="" className="h-8 w-12 border border-hair object-cover" />}
                {draft.bg_global && <button className="btn btn-ghost btn-sm" onClick={() => setK('bg_global', '')}>清除</button>}
              </div>
            </label>
            <label><span className="text-[11px] text-muted">登录页背景</span>
              <div className="mt-1 flex items-center gap-2">
                <button className="btn btn-sm" onClick={() => uploadBrand('bg_login')}>上传</button>
                {draft.bg_login && <img src={draft.bg_login} alt="" className="h-8 w-12 border border-hair object-cover" />}
                {draft.bg_login && <button className="btn btn-ghost btn-sm" onClick={() => setK('bg_login', '')}>清除</button>}
              </div>
            </label>
            <label className="col-span-2"><span className="text-[11px] text-muted">文件列表页背景（可空）</span>
              <div className="mt-1 flex items-center gap-2">
                <button className="btn btn-sm" onClick={() => uploadBrand('bg_files')}>上传</button>
                {draft.bg_files && <img src={draft.bg_files} alt="" className="h-8 w-12 border border-hair object-cover" />}
                {draft.bg_files && <button className="btn btn-ghost btn-sm" onClick={() => setK('bg_files', '')}>清除</button>}
              </div>
            </label>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <button className="btn btn-sm" onClick={() => uploadBrand('login_image')}>登录左侧图（split）</button>
            <button className="btn btn-sm" onClick={() => uploadBrand('background')}>旧版背景图</button>
          </div>
        </div>

        {/* 保存/放弃 */}
        <div className="mt-4 flex items-center gap-2 border-t border-hair pt-3">
          <button className="btn btn-primary" disabled={!dirty || busy} onClick={commitAppearance}>{busy ? '保存中 ···' : '保存外观与品牌'}</button>
          <button className="btn" disabled={!dirty} onClick={resetDraft}>放弃修改</button>
          <span className="text-[10.5px] text-muted">保存后全站即时生效（favicon/背景/logo 刷新可见）</span>
        </div>
      </section>

      {/* 公告 */}
      <section className="card p-5">
        <div className="flex items-center justify-between">
          <h3 className="eyebrow">公告（顶栏横幅 + 通知推送）</h3>
          <button className="btn btn-sm" onClick={announce}><Icon name="plus" size={11} />发布公告</button>
        </div>
        <div className="mt-3 flex items-center gap-2 text-[12px]">
          <span className="text-muted">公告形式</span>
          <button className="chip" data-active={annMode === 'bar'} onClick={() => { api.setAnnounceMode('bar').then(() => setAnnMode('bar')).catch((e) => toast.err(e.message)); }}>顶栏横幅</button>
          <button className="chip" data-active={annMode === 'modal'} onClick={() => { api.setAnnounceMode('modal').then(() => setAnnMode('modal')).catch((e) => toast.err(e.message)); }}>弹窗</button>
          <span className="ml-auto text-[10.5px] text-muted">用户点「不再显示」后该公告对其持久隐藏</span>
        </div>
        <div className="mt-3">
          {data.announcements.length === 0 && <p className="text-[11.5px] text-muted">暂无公告</p>}
          {data.announcements.map((a) => (
            <div key={a.id} className="border-b border-hair py-2 last:border-0">
              <div className="text-[12.5px]">{a.title}</div>
              {a.body && <div className="text-[11.5px] text-muted">{a.body}</div>}
            </div>
          ))}
        </div>
      </section>

      {/* 联系方式 */}
      <section className="card p-5">
        <h3 className="eyebrow">站长联系方式（信息页展示）</h3>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <label><span className="text-[11px] text-muted">微信号</span><input className="input mt-1" id="c-wechat" placeholder="如 fcd_admin" /></label>
          <label><span className="text-[11px] text-muted">QQ 号</span><input className="input mt-1" id="c-qq" placeholder="如 12345678" /></label>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button className="btn btn-sm" onClick={() => uploadBrand('site_wechat_qr')}>上传微信二维码</button>
          <button className="btn btn-sm" onClick={() => uploadBrand('site_qq_qr')}>上传 QQ 二维码</button>
          <button className="btn btn-primary btn-sm ml-auto" onClick={async () => {
            try {
              await api.saveSiteContact({
                site_wechat: document.getElementById('c-wechat').value,
                site_qq: document.getElementById('c-qq').value,
              });
              toast.ok('联系信息已保存');
            } catch (e) { toast.err(e.message); }
          }}>保存文字</button>
        </div>
      </section>

      {/* 站长消息 */}
      <section className="card p-5">
        <h3 className="eyebrow">用户来信 <span className="mono text-muted">({inbox.length})</span></h3>
        <div className="mt-3 max-h-[240px] overflow-auto">
          {inbox.length === 0 && <p className="text-[11.5px] text-muted">暂无用户消息</p>}
          {inbox.map((m) => (
            <div key={m.id} className="border-b border-hair py-2.5 last:border-0">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-[12.5px]">{m.display_name || m.email}</span>
                  <span className="mono ml-2 text-[10px] text-muted">{fmtTime(m.created_at)}</span>
                </div>
                <button className="btn btn-ghost btn-sm" onClick={() => replyMsg(m)} disabled={!!m.reply}>{m.reply ? '已回复' : '回复'}</button>
              </div>
              {m.subject && <div className="text-[11.5px] text-brass">{m.subject}</div>}
              <div className="text-[12px]">{m.body}</div>
              {m.reply && <div className="mt-1.5 border-l-2 pl-2 text-[11.5px]" style={{ borderColor: 'var(--brass)' }}><span className="text-brass">回复：</span>{m.reply}</div>}
            </div>
          ))}
        </div>
      </section>

      {/* 全站空间查看 */}
      <section className="card p-5">
        <div className="flex items-center justify-between">
          <h3 className="eyebrow">全站空间</h3>
          <button className="btn btn-sm" onClick={loadStorage}><Icon name="refresh" size={11} />刷新</button>
        </div>
        {space ? (
          <div className="mt-4 space-y-4">
            <div className="grid grid-cols-4 gap-3">
              <div><div className="text-[10px] text-sub">{space.disk.total ? '磁盘总量' : '已用文件'}</div><div className="text-lg font-bold">{space.disk.total ? fmtSize(space.disk.total) : fmtSize(space.total_used)}</div></div>
              <div><div className="text-[10px] text-sub">{space.disk.total ? '磁盘可用' : '文件数'}</div><div className="text-lg font-bold text-good">{space.disk.total ? fmtSize(space.disk.free) : space.total_files}</div></div>
              <div><div className="text-[10px] text-sub">全站已用（在档）</div><div className="text-lg font-bold">{fmtSize(space.total_used)}</div></div>
              <div><div className="text-[10px] text-sub">回收站占用</div><div className="text-lg font-bold text-warn">{fmtSize(space.total_trash_bytes)}</div></div>
            </div>
            <div>
              <div className="text-[10px] text-sub mb-1.5">按类型</div>
              <div className="flex flex-wrap gap-1.5">{(space.by_kind || []).map((k) => <span key={k.k} className="chip">{k.k} · {fmtSize(k.s)}</span>)}</div>
            </div>
            <div>
              <div className="text-[10px] text-sub mb-1.5">各用户占用 / 配额</div>
              <table className="w-full border-collapse text-[11.5px]">
                <thead><tr className="text-sub text-left"><th className="py-1.5 pr-2">用户</th><th>角色</th><th>占用</th><th>配额</th><th className="w-28">使用率</th><th>文件</th></tr></thead>
                <tbody>{space.users.map((u) => (
                  <tr key={u.id} className="border-t border-line-soft">
                    <td className="py-1.5 pr-2"><div>{u.display_name || '—'}</div><div className="text-[9.5px] text-sub">{u.email}</div></td>
                    <td className="text-sub">{tierName(u.tier)}</td>
                    <td>{fmtSize(u.used)}</td>
                    <td className="text-sub">{u.quota ? fmtSize(u.quota) : '不限'}</td>
                    <td><div className="bar h-1.5"><i style={{ width: `${u.used_pct}%` }} className={u.used_pct >= 95 ? 'bg-bad' : u.used_pct >= 80 ? 'bg-warn' : 'bg-good'} /></div></td>
                    <td className="text-sub">{u.file_cnt}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </div>
        ) : <div className="mt-3 text-sub text-xs">加载中…</div>}
      </section>

      {/* 全站文件管理 */}
      <section className="card p-5">
        <div className="flex items-center justify-between">
          <h3 className="eyebrow">全站文件管理（跨用户）</h3>
          <button className="btn btn-sm" onClick={() => loadFiles()}><Icon name="refresh" size={11} />刷新</button>
        </div>
        <div className="mt-3 flex flex-wrap gap-2 items-center">
          <input id="adm-file-q" className="input w-44" placeholder="按文件名搜索" value={fQ} onChange={(e) => setFQ(e.target.value)} />
          <select className="input w-36" value={fType} onChange={(e) => { setFType(e.target.value); }}>
            <option value="file">在档文件</option><option value="folder">文件夹</option><option value="trash">回收站</option>
          </select>
          <select className="input w-40" value={fOwner} onChange={(e) => setFOwner(e.target.value)}>
            <option value="0">全部用户</option>{(space?.users || []).map((u) => <option key={u.id} value={u.id}>{u.display_name || u.email}</option>)}
          </select>
          <button className="btn btn-sm" onClick={() => loadFiles({ q: fQ, type: fType, owner_id: Number(fOwner) })}>查询</button>
        </div>
        {fBusy && <div className="mt-2 text-[10px] text-sub">查询中…</div>}
        <table className="w-full border-collapse text-[11.5px] mt-3">
          <thead><tr className="text-sub text-left"><th className="py-1.5 pr-2">文件</th><th>属主</th><th>大小</th><th>类型</th><th className="text-right pr-3">操作</th></tr></thead>
          <tbody>{(fFiles || []).map((f) => (
            <tr key={f.id} className="border-t border-line-soft">
              <td className="py-1.5 pr-2 max-w-[220px]"><div className="truncate">{f.original_name}</div>{f.deleted_at && <span className="text-[9px] text-bad">回收站</span>}</td>
              <td className="text-sub">{f.display_name || f.email || ('#' + f.user_id)}</td>
              <td>{fmtSize(f.size)}</td>
              <td className="text-sub">{f.is_folder ? '文件夹' : (f.kind || '—')}</td>
              <td className="text-right pr-3 whitespace-nowrap">
                <button className="btn btn-ghost btn-sm" onClick={() => moveFile(f)}><Icon name="folder" size={10} />转移</button>
                <button className="btn btn-ghost btn-sm text-bad" onClick={() => forceDelete(f)}><Icon name="trash" size={10} />强删</button>
              </td>
            </tr>
          ))}{!(fFiles || []).length && <tr><td colSpan={5} className="py-6 text-center text-sub text-xs">无匹配文件</td></tr>}</tbody>
        </table>
      </section>

      {/* 身份组矩阵 */}
      <section className="card overflow-hidden">
        <div className="px-5 pt-4"><h3 className="eyebrow">身份组权限矩阵（lv0–lv10）</h3></div>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full border-collapse text-[11.5px]">
            <thead>
              <tr className="border-b border-hair text-left">
                {['等级', '名称', '存储', '短存TTL', '单文件', '限速', '图床', '分享', '管理'].map((h) => (
                  <th key={h} className="eyebrow px-4 py-2 font-normal">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {roles.map((r) => (
                <tr key={r.tier} className="border-b border-hair last:border-0 hover:bg-surface2">
                  <td className="mono px-4 py-2 text-brass">lv{r.tier}</td>
                  <td className="px-4 py-2">{r.name}</td>
                  <td className="mono px-4 py-2">{r.quota_bytes === 0 ? '不限' : fmtSize(r.quota_bytes)}</td>
                  <td className="mono px-4 py-2">{r.short_zone ? `${r.short_max_ttl} 天` : '禁用'}</td>
                  <td className="mono px-4 py-2">{r.max_file_bytes === 0 ? '不限' : fmtSize(r.max_file_bytes)}</td>
                  <td className="mono px-4 py-2">{r.upload_speed === 0 ? '不限' : `${fmtSize(r.upload_speed)}/s`}</td>
                  <td className="mono px-4 py-2">{r.image_host === 0 ? '禁用' : r.image_host === -1 ? '不限' : r.image_host}</td>
                  <td className="mono px-4 py-2">{r.share_limit === 0 ? '禁用' : r.share_limit === -1 ? '不限' : r.share_limit}</td>
                  <td className="px-4 py-2">{r.can_manage ? '✓' : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {cropBrand && (
        <CropDialog
          file={cropBrand.file}
          title={`裁剪素材 · ${cropBrand.key === 'favicon' ? '标签页小图标' : cropBrand.key === 'logo_lg' ? '大图标' : cropBrand.key === 'logo' ? '主 Logo' : cropBrand.key === 'login_image' ? '登录左侧图' : cropBrand.key === 'bg_global' ? '全局背景' : cropBrand.key === 'bg_login' ? '登录页背景' : cropBrand.key === 'bg_files' ? '文件页背景' : cropBrand.key === 'background' ? '旧版背景' : cropBrand.key}`}
          okText="裁剪并保存"
          skipText="直接上传原图"
          onDone={onCropBrandDone}
          onCancel={onCropBrandSkip}
        />
      )}
    </div>
  );
}

/* 说明：图床列 image_host 0=按矩阵语义为「禁用或不限」，lv2–lv4 为具体数量，lv5+ 显示 0 表示不限（前端展示层处理） */
