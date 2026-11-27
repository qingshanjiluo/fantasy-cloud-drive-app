import React, { useEffect, useState } from 'react';
import { Icon, useToast, useConfirm } from '../ui.jsx';
import { api, fmtSize, fmtTime } from '../api.js';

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

  const [inbox, setInbox] = useState([]);
  const [annMode, setAnnMode] = useState('bar');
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
    const r = await api.post('/api/site/invites', { count, max_use: maxUse, expires_hours: expH });
    toast.ok(`已生成 ${r.codes.length} 个邀请码`);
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

  const uploadBrand = async (key) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = async () => {
      const fd = new FormData();
      fd.append('file', input.files[0]);
      fd.append('key', key);
      const r = await api.post('/api/site/branding', fd).catch((e) => { toast.err(e.message); return null; });
      if (r) { toast.ok('素材已上传'); load(); }
    };
    input.click();
  };

  if (!data) return <div className="py-20 text-center text-[12px] text-muted">载入中 ···</div>;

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
          <S label="开启注册" k="register_open" value={s.register_open} onChange={saveSettings} />
          <S label="需邀请码" k="register_invite" value={s.register_invite} onChange={saveSettings} />
          <S label="新注册需审核" k="register_review" value={s.register_review} onChange={saveSettings} />
          <S label="默认身份组" k="register_tier" type="text" value={s.register_tier} onChange={saveSettings} />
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
          </div>
          <div className="mt-2 flex items-center gap-2 text-[11.5px]">
            <span className="text-muted">数量</span><input id="inv-count" className="input w-[52px]" type="number" defaultValue={5} min={1} max={50} />
            <span className="text-muted">次数</span><input id="inv-use" className="input w-[52px]" type="number" defaultValue={1} min={1} />
            <span className="text-muted">过期(h)</span><input id="inv-exp" className="input w-[64px]" type="number" defaultValue={0} min={0} title="0=不过期" />
          </div>
          <div className="mt-3 max-h-[140px] overflow-auto">
            {data.invites.length === 0 && <p className="text-[11.5px] text-muted">暂无</p>}
            {data.invites.map((i) => (
              <div key={i.code} className="flex items-center justify-between border-b border-hair py-1.5 last:border-0">
                <code className="text-[12px] text-brass">{i.code}</code>
                <span className="mono text-[10px] text-muted">{i.used}/{i.max_use} 次</span>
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

      {/* 外观 */}
      <section className="card p-5">
        <h3 className="eyebrow">外观与品牌</h3>
        <div className="mt-3 grid grid-cols-2 gap-x-8 gap-y-1">
          <S label="登录布局（split 左半图 / center 居中）" k="login_layout" type="text" value={s.login_layout} onChange={saveSettings} />
          <S label="圆角 px" k="radius" type="text" value={s.radius} onChange={saveSettings} />
          <S label="默认主题" k="theme_default" type="text" value={s.theme_default} onChange={saveSettings} />
          <S label="公告栏文字" k="announcement_text" type="text" value={s.announcement_text} onChange={saveSettings} />
          <S label="登录弹窗文案" k="modal_notice" type="text" value={s.modal_notice} onChange={saveSettings} />
        </div>
        <div className="mt-4 flex gap-2">
          <button className="btn btn-sm" onClick={() => uploadBrand('logo')}>上传 Logo</button>
          <button className="btn btn-sm" onClick={() => uploadBrand('login_image')}>上传登录图（split 左侧）</button>
          <button className="btn btn-sm" onClick={() => uploadBrand('background')}>上传背景图</button>
          {s.logo && <span className="mono text-[10px] text-muted self-center">{s.logo}</span>}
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
    </div>
  );
}

/* 说明：图床列 image_host 0=按矩阵语义为「禁用或不限」，lv2–lv4 为具体数量，lv5+ 显示 0 表示不限（前端展示层处理） */
