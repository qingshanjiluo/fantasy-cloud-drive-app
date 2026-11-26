"""幻想云盘域名全链路验收（https://zzhx.cc.cd）"""
import json, ssl, urllib.request, urllib.error, uuid

BASE = "https://zzhx.cc.cd"
EMAIL = "sifangzhiji@qq.com"
PWD = "Pipi20100817"
opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))

def call(method, path, body=None, headers=None):
    hdrs = dict(headers or {})
    r = urllib.request.Request(BASE + path, data=body, method=method, headers=hdrs)
    try:
        with opener.open(r, timeout=30) as resp:
            return resp.status, resp.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()

def jcall(method, path, obj=None, headers=None):
    h = dict(headers or {})
    body = None
    if obj is not None:
        body = json.dumps(obj).encode()
        h["Content-Type"] = "application/json"
    s, c = call(method, path, body, h)
    try:
        return s, json.loads(c)
    except Exception:
        return s, c

def multipart(fields, files):
    b = uuid.uuid4().hex
    out = []
    for k, v in fields.items():
        out.append(f'--{b}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode())
    for k, (fn, content) in files.items():
        out.append(f'--{b}\r\nContent-Disposition: form-data; name="{k}"; filename="{fn}"\r\nContent-Type: application/octet-stream\r\n\r\n'.encode() + content + b"\r\n")
    out.append(f'--{b}--\r\n'.encode())
    return b"".join(out), b

ok = []
def chk(n, label, cond, detail):
    ok.append(bool(cond))
    print(f"{n:>2} {label:<12}: {detail}  {'OK' if cond else 'FAIL'}")

# 1 页面
s, c = call("GET", "/")
chk(1, "PAGE", s == 200 and b"<div id=\"root\"" in c, f"{s} {len(c)}B")

# 2 未授权
s, _ = jcall("GET", "/api/auth/me")
chk(2, "GUARD", s == 401, f"{s} (expect 401)")

# 3 登录
s, j = jcall("POST", "/api/auth/login", {"email": EMAIL, "password": PWD})
has_tok = isinstance(j, dict) and "token" in j
chk(3, "LOGIN", s == 200 and has_tok, f"{s} admin={j.get('user',{}).get('is_admin') if has_tok else '-'}")
H = {"Authorization": f"Bearer {j['token']}"} if has_tok else {}

# 4 错密码
s, _ = jcall("POST", "/api/auth/login", {"email": EMAIL, "password": "wrong-pass"})
chk(4, "BADPASS", s == 401, f"{s} (expect 401)")

# 5 长存上传
body, b = multipart({"zone": "long"}, {"files": ("e2e-long.txt", b"long-zone-payload")})
s, c = call("POST", "/api/files", body, {**H, "Content-Type": f"multipart/form-data; boundary={b}"})
try:
    arr = json.loads(c)
except Exception:
    arr = []
fid = arr[0]["id"] if arr else None
chk(5, "UPLOAD_LONG", s == 200 and fid and arr[0]["zone"] == "long" and arr[0]["expires_at"] is None,
    f"{s} id={fid} zone={arr[0]['zone'] if arr else '-'} expires={arr[0]['expires_at'] if arr else '-'}")

# 6 下载
s, c = call("GET", f"/api/files/{fid}/download", headers=H)
chk(6, "DOWNLOAD", s == 200 and c == b"long-zone-payload", f"{s} {c[:40]!r}")

# 7 重命名
s, j = jcall("PATCH", f"/api/files/{fid}", {"name": "e2e-renamed.txt"}, headers=H)
chk(7, "RENAME", s == 200, f"{s} {str(j)[:60]}")

# 8 列表
s, j = jcall("GET", "/api/files?zone=long", headers=H)
names = [r["original_name"] for r in j] if isinstance(j, list) else []
chk(8, "LIST_LONG", s == 200 and "e2e-renamed.txt" in names, f"{s} names={names}")

# 9 短存 4 档
ttl_ok = True
for ttl in ("1h", "1d", "7d", "30d"):
    body, b = multipart({"zone": "short", "ttl": ttl}, {"files": (f"e2e-{ttl}.txt", b"x")})
    s, c = call("POST", "/api/files", body, {**H, "Content-Type": f"multipart/form-data; boundary={b}"})
    try:
        a = json.loads(c)
    except Exception:
        a = []
    exp = a[0]["expires_at"] if a else None
    good = s == 200 and a and a[0]["zone"] == "short" and exp
    ttl_ok &= bool(good)
    print(f"9.{ttl:<3} TTL       : {s} zone={a[0]['zone'] if a else '-'} expires={exp}  {'OK' if good else 'FAIL'}")
ok.append(ttl_ok)

# 10 删除
s, _ = jcall("DELETE", f"/api/files/{fid}", headers=H)
chk(10, "DELETE", s == 200, f"{s}")

# 11 清理
s, j = jcall("GET", "/api/files?zone=short", headers=H)
for r in (j if isinstance(j, list) else []):
    jcall("DELETE", f"/api/files/{r['id']}", headers=H)
print(f"11 CLEANUP   : removed {len(j) if isinstance(j,list) else 0} short files")

print()
print(("ALL_PASS" if all(ok) else f"FAIL at #{ok.index(False)+1}") + f"  ({sum(ok)}/{len(ok)})")
