"""v3 API E2E: chunked resume / roles / register / invites / review / silence / import / image-host / copy / pin / redeem / site."""
import io, json, os, time
import requests

BASE = "https://zzhx.cc.cd"
EMAIL, PWD = "sifangzhiji@qq.com", "Pipi20100817"
RUN = str(int(time.time()))
S = requests.Session()
ok, results = [], []


def req(method, path, body=None, token=None, files=None, data=None, raw=False, headers=None):
    h = dict(headers or {})
    if token: h["Authorization"] = f"Bearer {token}"
    r = S.request(method, BASE + path, json=body, files=files, data=data, headers=h, timeout=120)
    if raw: return r
    try: return r.json()
    except Exception: return {"_text": r.text[:200], "_status": r.status_code}


def chk(n, label, cond, detail=""):
    ok.append(bool(cond))
    results.append(f"{n:>3} {label:<18}: {detail}  {'OK' if cond else 'FAIL'}")
    print(f"{n:>3} {label:<18}: {detail}  {'OK' if cond else 'FAIL'}", flush=True)


lg = req("POST", "/api/auth/login", {"email": EMAIL, "password": PWD})
tok = lg.get("token", "")
chk(1, "login_v3", bool(tok) and "role_name" in json.dumps(lg), f'tier={lg["user"].get("tier")}')

roles = req("GET", "/api/roles")
chk(2, "roles_11", len(roles.get("items", [])) == 11, f'n={len(roles.get("items", []))}')

# 复位开关，保证后续用例从默认态开始
req("POST", "/api/site/settings", {"register_review": "0", "register_invite": "0", "cleanup_inactive_days": "0"}, token=tok)

# 注册（默认开放，默认组 lv1）
ru = req("POST", "/api/auth/register", {"email": f"v3_{RUN}@t.local", "password": "abc12345", "display_name": "V3"})
chk(3, "register", ru.get("user", {}).get("id") and not ru.get("pending"), f'id={ru.get("user", {}).get("id")}')
v3tok = ru.get("user") and req("POST", "/api/auth/login", {"email": f"v3_{RUN}@t.local", "password": "abc12345"}).get("token")
chk(4, "reg_login", bool(v3tok), "")

# 邀请码模式
req("POST", "/api/site/settings", {"register_invite": "1"}, token=tok)
inv = req("POST", "/api/site/invites", {"count": 2, "max_use": 1}, token=tok)
codes = inv.get("codes", [])
chk(5, "invites_gen", len(codes) == 2, codes[:1])
no_inv = req("POST", "/api/auth/register", {"email": f"v3i_{RUN}@t.local", "password": "abc12345"})
chk(6, "invite_required", no_inv.get("error") and "邀请码" in no_inv.get("error", ""), no_inv.get("error", ""))
with_inv = req("POST", "/api/auth/register", {"email": f"v3i_{RUN}@t.local", "password": "abc12345", "invite": codes[0]})
chk(7, "invite_ok", with_inv.get("user", {}).get("id"), with_inv.get("error", ""))
req("POST", "/api/site/settings", {"register_invite": "0"}, token=tok)

# 审核模式
req("POST", "/api/site/settings", {"register_review": "1"}, token=tok)
pu = req("POST", "/api/auth/register", {"email": f"v3p_{RUN}@t.local", "password": "abc12345"})
chk(8, "review_pending", pu.get("pending") is True, "")
pl = req("POST", "/api/auth/login", {"email": f"v3p_{RUN}@t.local", "password": "abc12345"})
chk(9, "pending_blocked", "审核" in pl.get("error", ""), pl.get("error", ""))
site = req("GET", "/api/site", token=tok)
pend = [p for p in site.get("pending", []) if p.get("email") == f"v3p_{RUN}@t.local"]
pid = pend[0]["id"] if pend else (site.get("pending") or [{}])[0].get("id")
rv = req("POST", "/api/site/review", {"user_id": pid, "approve": True, "tier": 2}, token=tok)
pl2 = req("POST", "/api/auth/login", {"email": f"v3p_{RUN}@t.local", "password": "abc12345"})
chk(10, "review_approve", rv.get("ok") and pl2.get("user", {}).get("tier") == 2, f'rv={rv} pl2={str(pl2.get("error") or pl2.get("user", {}).get("tier"))[:60]}')
req("POST", "/api/site/settings", {"register_review": "0"}, token=tok)

# 分片断点续传（25MB 模拟）
SIZE = 25 * 1024 * 1024
init = req("POST", "/api/upload/init", {"name": f"big_{RUN}.bin", "size": SIZE, "mime": "application/octet-stream", "parent_id": None, "zone": "long"}, token=tok)
uid = init.get("uid")
chk(11, "chunk_init", bool(uid) and init.get("parts") == 3, f'uid={uid} parts={init.get("parts")}')

def send_part(num):
    size = 10 * 1024 * 1024 if num < 2 else SIZE - 20 * 1024 * 1024
    return S.post(f"{BASE}/api/upload/part?uid={uid}&num={num}",
                  files={"part": (f"p{num}", b"x" * size, "application/octet-stream")},
                  headers={"Authorization": f"Bearer {tok}"}, timeout=120)

send_part(0)
st = req("GET", f"/api/upload/status?uid={uid}", token=tok)
chk(12, "chunk_status", st.get("missing") == [1, 2], f'done={st.get("done")} missing={st.get("missing")}')
# 断点：再发 part1（模拟网络恢复后续传）
send_part(1)
st2 = req("GET", f"/api/upload/status?uid={uid}", token=tok)
chk(13, "chunk_resume", st2.get("missing") == [2], f'missing={st2.get("missing")}')
send_part(2)
done = req("POST", "/api/upload/complete", {"uid": uid}, token=tok)
chk(14, "chunk_complete", done.get("ok") and done.get("size") == SIZE, f'file_id={done.get("file_id")}')
lst = req("GET", "/api/files", token=tok)
big = [i for i in lst["items"] if i["id"] == done.get("file_id")]
chk(15, "chunk_in_list", bool(big) and big[0]["size"] == SIZE, f'size={big[0]["size"] if big else None}')

# abort 通道
init2 = req("POST", "/api/upload/init", {"name": f"abort_{RUN}.bin", "size": 20 * 1024 * 1024}, token=tok)
send2 = S.post(f"{BASE}/api/upload/part?uid={init2['uid']}&num=0",
               files={"part": ("p0", b"y" * 10 * 1024 * 1024, "application/octet-stream")},
               headers={"Authorization": f"Bearer {tok}"}, timeout=120)
ab = req("POST", "/api/upload/abort", {"uid": init2["uid"]}, token=tok)
chk(16, "chunk_abort", ab.get("ok"), "")

# 复制（深拷贝目录）
fd = req("POST", "/api/folders", {"name": f"cp_{RUN}"}, token=tok)
sub = req("POST", "/api/folders", {"name": "inner", "parent_id": fd["id"]}, token=tok)
f1 = req("POST", "/api/files", files=[("files", ("c.txt", io.BytesIO(b"copy-me"), "text/plain"))], data={"zone": "long", "parent_id": str(sub["id"])}, token=tok)
cp = req("POST", "/api/files/batch", {"ids": [fd["id"]], "op": "copy", "parent_id": None}, token=tok)
chk(17, "copy_tree", cp.get("ok") and cp.get("count") >= 2, f'count={cp.get("count")}')

# 收藏置顶
star_f = req("POST", "/api/files", files=[("files", (f"star_{RUN}.txt", io.BytesIO(b"s"), "text/plain"))], data={"zone": "long"}, token=tok)
req("PATCH", f"/api/files/{star_f[0]['id']}", {"starred": True}, token=tok)
lst2 = req("GET", "/api/files?sort=created_at&dir=asc", token=tok)
first = lst2["items"][0]
chk(18, "star_pinned", first.get("starred") == 1, f'first={first["original_name"]}')

# 图床：生成 1x1 PNG（zlib，保证合法）
import struct, zlib
def _chunk(t, d):
    c = t + d
    return struct.pack(">I", len(d)) + c + struct.pack(">I", zlib.crc32(c) & 0xffffffff)
_png = (b"\x89PNG\r\n\x1a\n"
        + _chunk(b"IHDR", struct.pack(">IIBBBBB", 1, 1, 8, 6, 0, 0, 0))
        + _chunk(b"IDAT", zlib.compress(b"\x00\x00\x00\x00\x00"))
        + _chunk(b"IEND", b""))
png = _png
img_up = req("POST", "/api/files", files=[("files", (f"img_{RUN}.png", io.BytesIO(png), "image/png"))], data={"zone": "long"}, token=tok)
imgs = req("GET", "/api/images", token=tok)
tok_img = next((i["token"] for i in imgs["items"] if i["file_id"] == img_up[0]["id"]), None)
chk(19, "image_token", bool(tok_img), tok_img or "none")
if tok_img:
    dr = S.get(f"{BASE}/d/{tok_img}?ref=1", timeout=60)
    chk(20, "host_direct", dr.status_code == 200 and dr.content == png, f'{dr.status_code} {len(dr.content)}B')
else:
    chk(20, "host_direct", False, "no token")

# URL 导入（用图床直链自导入）
imp = req("POST", "/api/import", {"url": f"{BASE}/d/{tok_img}?ref=1", "name": f"imp_{RUN}.png"}, token=tok)
chk(21, "url_import", imp.get("file_id") and imp.get("size") == len(png), str(imp)[:80])

# 分享目录结构
share = req("POST", "/api/shares", {"target_id": fd["id"]}, token=tok)
pt = share.get("token")
pm = req("GET", f"/api/public/{pt}")
tree = pm.get("target", {})
chk(22, "share_tree", tree.get("is_folder") and tree.get("children") is not None, f'children={len(tree.get("children") or [])}')

# 兑换码提权
rd = req("POST", "/api/site/redeems", {"count": 1, "target_tier": 5, "max_use": 1}, token=tok)
rcode = rd["codes"][0]["code"]
u3 = req("PATCH", "/api/auth/profile", {"redeem": rcode}, token=v3tok)
chk(23, "redeem", u3.get("redeem", {}).get("tier") == 5, f'tier={u3.get("redeem")}')

# 公告 → 通知
req("POST", "/api/site/announce", {"title": f"维护公告 {RUN}", "body": "v3 上线"}, token=tok)
nt = req("GET", "/api/notifications", token=v3tok)
hit = any(n["title"] == f"维护公告 {RUN}" for n in nt.get("items", []))
chk(24, "notify_push", hit, f'items={len(nt.get("items", []))}')

# 静默清除
req("POST", "/api/site/settings", {"cleanup_inactive_days": "30"}, token=tok)
sl = req("POST", "/api/site/silence", token=tok)
chk(25, "silence", sl.get("ok"), f'deactivated={sl.get("deactivated", sl.get("note"))}')

# 站点设置读写
ss = req("POST", "/api/site/settings", {"login_layout": "center", "radius": "8"}, token=tok)
site2 = req("GET", "/api/site", token=tok)
chk(26, "site_settings", site2["settings"]["login_layout"] == "center" and site2["settings"]["radius"] == "8", "")

# 管理员调整用户组
u3b = req("PATCH", f"/api/users/{ru['user']['id']}", {"tier": 8}, token=tok)
chk(27, "admin_tier", u3b.get("ok"), "")

# lv0 用户无图床
u0 = req("POST", "/api/users", {"email": f"v3z_{RUN}@t.local", "password": "z0pass1", "tier": 0}, token=tok)
ztok = req("POST", "/api/auth/login", {"email": f"v3z_{RUN}@t.local", "password": "z0pass1"}).get("token")
req("POST", "/api/files", files=[("files", ("z.png", io.BytesIO(png), "image/png"))], data={"zone": "long"}, token=ztok)
zimgs = req("GET", "/api/images", token=ztok)
chk(28, "tier0_no_host", len(zimgs.get("items", [])) == 0, f'imgs={len(zimgs.get("items", []))}')

# 单文件上限（lv0 = 100MB，用 150MB 超限？太大。改用 tier 0 maxf=100MB，发 101MB 分片 init 应 413）
biginit = req("POST", "/api/upload/init", {"name": "over.bin", "size": 101 * 1024 * 1024}, token=ztok)
chk(29, "tier0_maxfile", biginit.get("error", "").startswith("超出"), biginit.get("error", str(biginit))[:40])

print("\n".join(results))
print()
print(("V3_ALL_PASS" if all(ok) else f"FAIL#{ok.index(False)+1}") + f" ({sum(ok)}/{len(ok)})")
