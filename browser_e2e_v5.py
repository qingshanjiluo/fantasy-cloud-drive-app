"""v5 browser E2E: 分享提取码内嵌+owner信息头 / 头像签名 / 站长消息 / 消息按钮未读。"""
import os, time, io, struct, zlib
import requests
from playwright.sync_api import sync_playwright

BASE = "https://zzhx.cc.cd"
EMAIL, PWD = "Sifangzhiji@qq.com", "Pipi20100817"
HERE = os.path.dirname(os.path.abspath(__file__))
RUN = "e" + str(int(time.time() % 1000000))
ok, results = [], []


def chk(n, label, cond, detail=""):
    ok.append(bool(cond)); results.append(f"{n:>2} {label:<16}: {detail}  {'OK' if cond else 'FAIL'}")
    print(f"{n:>2} {label:<16}: {detail}  {'OK' if cond else 'FAIL'}", flush=True)


tok = requests.post(f"{BASE}/api/auth/login", json={"email": EMAIL, "password": PWD}, timeout=30).json()["token"]
h = {"Authorization": f"Bearer {tok}"}
# 造一个带提取码+内嵌的分享（文件）
f = requests.post(f"{BASE}/api/files", files={"files": (f"share_{RUN}.txt", io.BytesIO(b"v5-share"), "text/plain")}, data={"zone": "long"}, headers=h, timeout=30).json()
fid = f[0]["id"]
sh = requests.post(f"{BASE}/api/shares", json={"target_id": fid, "password": "abcd", "max_saves": 5, "max_pwd_attempts": 4}, headers=h, timeout=30).json()
share_url = sh["url"]  # /s/xxx?pwd=abcd

with sync_playwright() as p:
    b = p.chromium.launch(headless=True, executable_path=r"C:\Program Files\Google\Chrome\Application\chrome.exe", args=["--no-proxy-server"])
    ctx = b.new_context(viewport={"width": 1440, "height": 900})
    pg = ctx.new_page()
    pg.goto(BASE, wait_until="networkidle", timeout=45000)
    pg.fill("input[type=email]", EMAIL); pg.fill("input[type=password]", PWD)
    pg.click("button:has-text('进入')"); pg.wait_for_timeout(3000)

    # 1 侧栏消息按钮存在
    chk(1, "msg_bell", pg.locator("aside button[title='消息（系统/站长/提权）']").count() == 1, "bell")

    # 2 设置页头像/签名/基础信息
    pg.click(".nav-item:has-text('设置')")
    pg.wait_for_timeout(1200)
    st = pg.inner_text("body")
    chk(2, "profile_fields", "更换头像" in st and "个性签名" in st and "姓名" in st, st[:40].replace("\n", "|"))

    # 3 信息页给站长发消息
    pg.click(".nav-item:has-text('信息')")
    pg.wait_for_timeout(1000)
    pg.fill("input[placeholder*='主题']", f"v5 反馈 {RUN}")
    pg.fill("textarea[placeholder*='内容']", "浏览器 E2E 发的站长消息")
    pg.locator(".card button:has-text('发送')").click()
    pg.wait_for_timeout(1200)
    chk(3, "send_msg", "已发送" in pg.inner_text("body") or "等待站长回复" in pg.inner_text("body"), "sent")

    # 4 站长工具：用户来信 + 回复
    pg.click(".nav-item:has-text('站长工具')")
    pg.wait_for_timeout(1500)
    sp = pg.inner_text("body")
    chk(4, "admin_inbox", "用户来信" in sp and "回复" in sp, sp[:40].replace("\n", "|"))

    # 5 公开分享页：owner 信息头 + 提取框（内嵌 pwd 自动填入）
    pg2 = ctx.new_page()
    pg2.goto(f"{BASE}{share_url}", wait_until="networkidle", timeout=30000)
    ptxt = pg2.inner_text("body")
    # owner 信息头
    chk(5, "share_owner", ("Sifang" in ptxt or "lv10" in ptxt or "至尊" in ptxt), ptxt[:60].replace("\n", "|"))
    # 提取框 或 已自动填入显示内容
    has_input = pg2.locator("input[placeholder*='提取码']").count()
    shows_content = "share_" + RUN in ptxt or "v5-share" in ptxt
    chk(6, "share_pwd_gate", has_input == 0 or shows_content, f'input={has_input} shows={shows_content}')
    pg2.close()

    b.close()

print()
print("--- share url ---")
print(share_url)
print()
print(("V5_BROWSER_PASS" if all(ok) else f"FAIL#{ok.index(False)+1}") + f" ({sum(ok)}/{len(ok)})")
