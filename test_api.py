# 幻想云盘 API 全链路自测
import json, urllib.request, urllib.error, uuid

BASE = "http://127.0.0.1:8000"
EMAIL, PASSWORD = "sifangzhiji@qq.com", "Pipi20100817"

def req(method, path, data=None, headers=None, raw=False):
    url = BASE + path
    body = None
    if data is not None:
        if isinstance(data, (bytes, bytearray)):
            body = bytes(data)
        elif raw:
            body = data
        else:
            body = json.dumps(data).encode()
    hdrs = dict(headers or {})
    if method in ("POST", "PATCH") and data is not None and not raw and "Content-Type" not in hdrs:
        hdrs["Content-Type"] = "application/json"
    r = urllib.request.Request(url, data=body, method=method, headers=hdrs)
    try:
        with urllib.request.urlopen(r) as resp:
            content = resp.read()
            return (resp.status, json.loads(content) if not raw else content)
    except urllib.error.HTTPError as e:
        return (e.code, e.read().decode()[:200])

def build_multipart(parts):
    """parts: list of (name, filename, content_bytes) — 统一生成 multipart 字节流，返回 (body, boundary)"""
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

# 1 登录
s, j = req("POST", "/api/auth/login", {"email": EMAIL, "password": PASSWORD})
assert s == 200, f"login failed {s}"
token = j["token"]
H = {"Authorization": f"Bearer {token}"}
print(f"LOGIN ok: admin={j['user']['is_admin']}")

# 2 长存上传
body, b = build_multipart([
    ("zone", None, b"long"),
    ("files", "fcd-test.txt", b"hello fantasy cloud drive"),
])
s, j = req("POST", "/api/files", body, headers={**H, "Content-Type": f"multipart/form-data; boundary={b}"})
assert s == 200 and isinstance(j, list) and len(j) == 1, f"upload long failed {s} {j}"
long_id = j[0]["id"]
print(f"UPLOAD_LONG ok: id={long_id} size={j[0]['size']}")

# 3 短存 1h
body2, b2 = build_multipart([
    ("zone", None, b"short"),
    ("ttl", None, b"1h"),
    ("files", "short.txt", b"short zone file"),
])
s, j = req("POST", "/api/files", body2, headers={**H, "Content-Type": f"multipart/form-data; boundary={b2}"})
assert s == 200 and isinstance(j, list) and len(j) == 1, f"upload short failed {s} {j}"
short_id = j[0]["id"]
print(f"UPLOAD_SHORT ok: id={short_id} expires={j[0]['expires_at']}")

# 4 列表（≥2：本轮新上传的 2 个必须在内；历史残留不影响断言）
s, j = req("GET", "/api/files", headers=H)
new_ids = [long_id, short_id]
assert s == 200 and len(j) >= 2 and all(n in [x["id"] for x in j] for n in new_ids), f"list failed {s} {j}"
print(f"LIST ok: {len(j)} files (本轮 {len(new_ids)} 个在册)")

# 5 下载
s, content = req("GET", f"/api/files/{long_id}/download", headers=H, raw=True)
assert s == 200 and content == b"hello fantasy cloud drive", f"download failed {s}"
print(f"DOWNLOAD ok: {content!r}")

# 6 重命名
s, j = req("PATCH", f"/api/files/{long_id}", {"name": "renamed.bin"}, headers=H)
assert s == 200 and j["original_name"] == "renamed.bin", f"rename failed {s} {j}"
print("RENAME ok")

# 7 删除短存
s, j = req("DELETE", f"/api/files/{short_id}", headers=H)
assert s == 200 and j.get("ok"), f"delete failed {s} {j}"
print("DELETE ok")

# 8 鉴权拦截
s, j = req("GET", "/api/files")
assert s == 401, f"auth guard failed {s}"
print("UNAUTH_GUARD ok: 401")

print("ALL_PASS")
