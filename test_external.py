# 幻想云盘 外网全链路自测（zzhx.cc.cd / 103.97.176.195）
import json, urllib.request, urllib.error, uuid, socket

# 103.97.176.195:80 走 nginx 代理，8000 端口需验证直连
BASE_CANDIDATES = ["http://zzhx.cc.cd", "http://103.97.176.195:8000"]

def req(method, path, data=None, headers=None, raw=False):
    url = BASE + path
    body = None
    if data is not None:
        body = json.dumps(data).encode() if not raw else data
    hdrs = dict(headers or {})
    if method in ("POST", "PATCH") and data is not None and not raw and "Content-Type" not in hdrs:
        hdrs["Content-Type"] = "application/json"
    r = urllib.request.Request(url, data=body, method=method, headers=hdrs)
    try:
        with urllib.request.urlopen(r, timeout=15) as resp:
            content = resp.read()
            return (resp.status, json.loads(content) if not raw else content)
    except urllib.error.HTTPError as e:
        return (e.code, e.read().decode()[:200])

def build_multipart(parts):
    b = uuid.uuid4().hex
    out = []
    for name, filename, content in parts:
        if filename is None:
            out.append(f"--{b}\r\nContent-Disposition: form-data; name=\"{name}\"\r\n\r\n{content.decode()}\r\n".encode())
        else:
            out.append(
                f"--{b}\r\nContent-Disposition: form-data; name=\"{name}\"; filename=\"{filename}\"\r\nContent-Type: application/octet-stream\r\n\r\n".encode()
                + content + b"\r\n"
            )
    out.append(f"--{b}--\r\n".encode())
    return b"".join(out), b

for base in BASE_CANDIDATES:
    global BASE
    BASE = base
    try:
        s, j = req("GET", "/api/auth/me")
        if s == 401:
            print(f"=== BASE {base} 可达 ===")
            break
    except Exception as e:
        print(f"BASE {base} 不可达: {e}")
else:
    print("ALL_BASES_UNREACHABLE")
    raise SystemExit(1)

# 登录
s, j = req("POST", "/api/auth/login", {"email": "sifangzhiji@qq.com", "password": "Pipi20100817"})
assert s == 200, f"login failed {s}"
H = {"Authorization": f"Bearer {j['token']}"}
print(f"LOGIN ok admin={j['user']['is_admin']}")

# 上传长存
body, b = build_multipart([("zone", None, b"long"), ("files", "zzhx-test.txt", b"zzhx.cc.cd cloud drive")])
s, j = req("POST", "/api/files", body, headers={**H, "Content-Type": f"multipart/form-data; boundary={b}"})
assert s == 200 and isinstance(j, list) and len(j) == 1, f"upload failed {s} {j}"
fid = j[0]["id"]
print(f"UPLOAD ok id={fid} zone={j[0]['zone']} size={j[0]['size']}")

# 下载
s, content = req("GET", f"/api/files/{fid}/download", headers=H, raw=True)
assert s == 200 and content == b"zzhx.cc.cd cloud drive", f"download failed {s}"
print(f"DOWNLOAD ok: {content!r}")

# 列表
s, j = req("GET", "/api/files?zone=long", headers=H)
assert s == 200, f"list failed {s}"
print(f"LIST ok: {len(j)} files")

# 删除
s, j = req("DELETE", f"/api/files/{fid}", headers=H)
assert s == 200 and j.get("ok"), f"delete failed {s} {j}"
print("DELETE ok")

print("EXTERNAL_ALL_PASS")
