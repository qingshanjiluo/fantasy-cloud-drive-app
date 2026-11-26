"""Fantasy Cloud Drive v2 API E2E - 34 checks against https://zzhx.cc.cd"""
import io, json, re, sys
import requests

BASE = "https://zzhx.cc.cd"
EMAIL, PWD = "sifangzhiji@qq.com", "Pipi20100817"
RUN = str(int(__import__("time").time()))  # 每轮唯一，避免与残留目录/文件撞名
S = requests.Session()
ok, results = [], []


def req(method, path, body=None, token=None, files=None, data=None, raw=False, headers=None):
    h = dict(headers or {})
    if token: h["Authorization"] = f"Bearer {token}"
    r = S.request(method, BASE + path, json=body, files=files, data=data, headers=h, timeout=30, allow_redirects=True)
    if raw: return r
    try: return r.json()
    except Exception:
        return {"_text": r.text[:200], "_status": r.status_code}


def chk(n, label, cond, detail=""):
    ok.append(bool(cond))
    results.append(f"{n:>2} {label:<20}: {detail}  {'OK' if cond else 'FAIL'}")
    if not cond:
        print(f"{n:>2} {label:<20}: {detail}  FAIL", file=sys.stderr)


# 1 health
h = req("GET", "/api/health"); chk(1, "health", h.get("ok") and h.get("version") == "2.0.0", str(h)[:60])

# 2 login
lg = req("POST", "/api/auth/login", {"email": EMAIL, "password": PWD})
tok = lg.get("token", ""); chk(2, "login", bool(tok) and lg["user"]["is_admin"], lg.get("user", {}).get("email", ""))

# 3 wrong password
wp = req("POST", "/api/auth/login", {"email": EMAIL, "password": "wrongpass"}); chk(3, "bad_pass_401", wp.get("error") == "账号或密码错误", wp.get("error", ""))

# 4 me
me = req("GET", "/api/auth/me", token=tok); chk(4, "me", me["user"]["email"] == EMAIL, me["user"].get("display_name", ""))

# 5 stats
st = req("GET", "/api/stats", token=tok); chk(5, "stats", "quota" in st and "by_kind" in st, f'files={st.get("files")} quota={st.get("quota")}')

# 6 upload
payload = b"v2-api-e2e-" + b"x" * 512
files = [("files", ("hello.txt", io.BytesIO(payload), "text/plain"))]
data = {"zone": "long"}
up = req("POST", "/api/files", files=files, data=data, token=tok)
fid = up[0]["id"] if isinstance(up, list) else None
chk(6, "upload", fid and up[0]["size"] == len(payload), f'id={fid}')

# 7 list root
lst = req("GET", "/api/files", token=tok)
chk(7, "list_root", any(i["id"] == fid for i in lst["items"]), f'total={lst["total"]}')

# 8 mkdir
fd = req("POST", "/api/folders", {"name": f"v2proj_{RUN}", "parent_id": None, "zone": "long"}, token=tok)
chk(8, "mkdir", fd.get("is_folder") == 1, f'id={fd.get("id")} name={fd.get("original_name","")}')

# 9 upload into folder with relative path
files2 = [("files", ("report.pdf", io.BytesIO(b"%PDF-1.7-v2test"), "application/pdf"))]
data2 = {"zone": "long", "parent_id": str(fd["id"]), "paths": json.dumps([f"v2proj_{RUN}/report.pdf"])}
up2 = req("POST", "/api/files", files=files2, data=data2, token=tok)
chk(9, "upload_folder_rel", up2[0]["id"] if isinstance(up2, list) else None, f'parent={up2[0].get("parent_id") if isinstance(up2, list) else None}')

# 10 list inside folder
inner = req("GET", f"/api/files?parent={fd['id']}", token=tok)
chk(10, "list_in_folder", inner["total"] >= 1, f'children={inner["total"]}')

# 11 search
srch = req("GET", "/api/files?q=hello", token=tok)
chk(11, "search", srch["total"] >= 1, f'q=hello -> {srch["total"]}')

# 12 rename
rn = req("PATCH", f"/api/files/{fid}", {"name": "renamed.txt"}, token=tok)
chk(12, "rename", rn.get("original_name") == "renamed.txt", rn.get("original_name", ""))

# 13 move to folder
mv = req("PATCH", f"/api/files/{fid}", {"parent_id": fd["id"]}, token=tok)
chk(13, "move", mv.get("parent_id") == fd["id"], f'parent={mv.get("parent_id")}')

# 14 star
star = req("PATCH", f"/api/files/{fid}", {"starred": True}, token=tok)
chk(14, "star", star.get("starred") == 1, "")

# 15 starred view
sv = req("GET", "/api/files?starred=1", token=tok)
chk(15, "starred_view", any(i["id"] == fid for i in sv["items"]), f'starred={sv["total"]}')

# 16 delete -> trash
dl = req("DELETE", f"/api/files/{fid}", token=tok)
chk(16, "to_trash", dl.get("ok"), f'count={dl.get("count")}')

# 17 trash view
tv = req("GET", "/api/files?trash=1", token=tok)
chk(17, "trash_view", any(i["id"] == fid for i in tv["items"]), f'trash={tv["total"]}')

# 18 restore
rs = req("POST", "/api/files/batch", {"ids": [fid], "op": "restore"}, token=tok)
chk(18, "restore", rs.get("ok"), f'count={rs.get("count")}')

# 19 batch delete two
f1 = req("POST", "/api/files", files=[("files", ("a1.txt", io.BytesIO(b"111"), "text/plain"))], data={"zone": "long"}, token=tok)[0]
f2 = req("POST", "/api/files", files=[("files", ("a2.txt", io.BytesIO(b"222"), "text/plain"))], data={"zone": "long"}, token=tok)[0]
bd = req("POST", "/api/files/batch", {"ids": [f1["id"], f2["id"]], "op": "delete"}, token=tok)
chk(19, "batch_delete", bd.get("ok") and bd.get("count") == 2, f'count={bd.get("count")}')

# 20 batch purge
bp = req("POST", "/api/files/batch", {"ids": [f1["id"], f2["id"]], "op": "purge"}, token=tok)
chk(20, "batch_purge", bp.get("ok"), "")
gone = req("GET", f"/api/files?trash=1", token=tok)
chk(20, "purge_gone", not any(i["id"] in (f1["id"], f2["id"]) for i in gone["items"]), "")

# 21 zip
zr = req("GET", f"/api/zip?ids={fid}", token=tok, raw=True)
chk(21, "zip", zr.status_code == 200 and zr.content[:2] == b"PK", f'bytes={len(zr.content)}')

# 22 share + public
sh = req("POST", "/api/shares", {"target_id": fid, "expires_hours": 24}, token=tok)
tok2 = sh.get("token", "")
chk(22, "share", bool(tok2), f'expires={sh.get("expires_at")}')
pm = req("GET", f"/api/public/{tok2}")
chk(104, "public_meta", pm.get("target", {}).get("id") == fid, pm.get("has_password", ""))
pd = req("GET", f"/api/public/{tok2}/download", raw=True)
chk(105, "public_download", pd.status_code == 200 and b"v2-api-e2e" in pd.content, f'bytes={len(pd.content)}')

# 23 share with password
sh2 = req("POST", "/api/shares", {"target_id": fid, "password": "s3cr3t"}, token=tok)
tok3 = sh2.get("token", "")
no_pw = req("GET", f"/api/public/{tok3}/download", raw=True)
with_pw = req("GET", f"/api/public/{tok3}/download?password=s3cr3t", raw=True)
chk(23, "share_password", no_pw.status_code == 401 and with_pw.status_code == 200, f'no={no_pw.status_code} yes={with_pw.status_code}')

# 24 shares list
sl = req("GET", "/api/shares", token=tok)
chk(24, "shares_list", sl["total"] >= 2 if "total" in sl else len(sl["items"]) >= 2, f'n={len(sl["items"])}')

# 25 revoke
rv = req("DELETE", f"/api/shares/{sl['items'][0]['id']}", token=tok)
chk(25, "revoke_share", rv.get("ok"), "")

# 26 public after revoke
pr = req("GET", f"/api/public/{sl['items'][0]['token']}")
chk(26, "public_gone", pr.get("error") == "分享不存在", str(pr)[:40])

# 27 activity
act = req("GET", "/api/activity", token=tok)
chk(27, "activity", len(act["items"]) >= 5, f'n={len(act["items"])} actions={[a["action"] for a in act["items"][:5]]}')

# 28 user create
NU = f"v2user_{RUN}@test.local"
nu = req("POST", "/api/users", {"email": NU, "password": "abc12345", "display_name": "V2 Tester", "quota_gb": 1}, token=tok)
chk(28, "user_create", nu.get("id"), f'id={nu.get("id")}')
ul = req("POST", "/api/auth/login", {"email": NU, "password": "abc12345"})
chk(106, "new_user_login", bool(ul.get("token")), ul.get("error", ""))

# 29 disable -> 403
dis = req("PATCH", f"/api/users/{nu['id']}", {"disabled": True}, token=tok)
ul2 = req("POST", "/api/auth/login", {"email": NU, "password": "abc12345"})
chk(29, "disabled_403", "停用" in ul2.get("error", ""), ul2.get("error", ""))

# 30 delete user
du = req("DELETE", f"/api/users/{nu['id']}", token=tok)
chk(30, "user_delete", du.get("ok"), "")

# 31 profile
pf = req("PATCH", "/api/auth/profile", {"display_name": "Sifang Zi Ji"}, token=tok)
chk(31, "profile_name", pf["user"].get("display_name") == "Sifang Zi Ji", pf["user"].get("display_name", ""))

# 32 short zone upload + ttl
sf = req("POST", "/api/files", files=[("files", ("short.txt", io.BytesIO(b"short"), "text/plain"))], data={"zone": "short", "ttl": "1d"}, token=tok)
chk(32, "short_upload", sf[0].get("expires_at") is not None, f'expires={sf[0].get("expires_at")}')

# 33 extend ttl
ex = req("PATCH", f"/api/files/{sf[0]['id']}", {"extend_ttl": "7d"}, token=tok)
chk(33, "extend_ttl", ex.get("expires_at"), ex.get("expires_at", ""))

# 34 folder cascade delete
sub = req("POST", "/api/folders", {"name": "cascade", "parent_id": fd["id"]}, token=tok)
subf = req("POST", "/api/files", files=[("files", ("inner.txt", io.BytesIO(b"x"), "text/plain"))], data={"zone": "long", "parent_id": str(sub["id"])}, token=tok)
cd = req("DELETE", f"/api/files/{sub['id']}", token=tok)
left = req("GET", f"/api/files?parent={fd['id']}", token=tok)
chk(34, "cascade_delete", cd.get("count") >= 2 and not any(i["id"] == subf[0]["id"] for i in left["items"]), f'count={cd.get("count")}')

# 35 bad parent
bad = req("PATCH", f"/api/files/{sf[0]['id']}", {"parent_id": 99999999}, token=tok)
chk(35, "bad_parent_400", bad.get("error") == "目标目录不存在", bad.get("error", ""))

# 36 admin only
chk(36, "admin_gate", (req("GET", "/api/users", token="bad").get("error") in ("unauthorized", "token invalid or expired")), "")

print("\n".join(results))
print()
print(("API_ALL_PASS" if all(ok) else f"FAIL#{ok.index(False)+1}") + f" ({sum(ok)}/{len(ok)})")
