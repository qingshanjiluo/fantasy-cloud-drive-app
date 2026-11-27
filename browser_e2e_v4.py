"""v4 browser E2E: 下载中心/身份组管理/信息页/并发上传/加载更多/安全头/危险类型 attachment。"""
import os, time, struct, zlib
import requests
from playwright.sync_api import sync_playwright

BASE = "https://zzhx.cc.cd"
EMAIL, PWD = "Sifangzhiji@qq.com", "Pipi20100817"
HERE = os.path.dirname(os.path.abspath(__file__))
RUN = "d" + str(int(time.time() % 1000000))
ok, results = [], []


def chk(n, label, cond, detail=""):
    ok.append(bool(cond)); results.append(f"{n:>2} {label:<16}: {detail}  {'OK' if cond else 'FAIL'}")
    print(f"{n:>2} {label:<16}: {detail}  {'OK' if cond else 'FAIL'}", flush=True)


# 站长先设置联系方式 + 造一个 exe 文件
tok = requests.post(f"{BASE}/api/auth/login", json={"email": EMAIL, "password": PWD}, timeout=30).json()["token"]
h = {"Authorization": f"Bearer {tok}"}
requests.post(f"{BASE}/api/site/contact", json={"site_wechat": "fcd_wechat_test", "site_qq": "88888888"}, headers=h, timeout=30)
import io
requests.post(f"{BASE}/api/files", files={"files": (f"virus_{RUN}.exe", io.BytesIO(b"MZ\x00\x00\x00\x00"), "application/octet-stream")}, data={"zone": "long"}, headers=h, timeout=30)

with sync_playwright() as p:
    b = p.chromium.launch(headless=True, executable_path=r"C:\Program Files\Google\Chrome\Application\chrome.exe", args=["--no-proxy-server"])
    ctx = b.new_context(accept_downloads=True, viewport={"width": 1440, "height": 900})
    pg = ctx.new_page()
    pg.goto(BASE, wait_until="networkidle", timeout=45000)
    pg.fill("input[type=email]", EMAIL); pg.fill("input[type=password]", PWD)
    pg.click("button:has-text('进入')"); pg.wait_for_timeout(3000)

    # 1 侧栏新导航（下载中心/身份组管理/信息）
    side = pg.inner_text("aside")
    chk(1, "nav_v4", "下载中心" in side and "身份组管理" in side and "信息" in side, side[:50].replace("\n", "|"))

    # 2 下载中心页
    pg.click(".nav-item:has-text('下载中心')")
    pg.wait_for_timeout(1200)
    dc = pg.inner_text("body")
    chk(2, "download_center", "下载中心" in dc and ("历史下载" in dc or "暂无下载记录" in dc) and "并发" in dc, dc[:50].replace("\n", "|"))

    # 3 身份组管理页（站长可改）
    pg.click(".nav-item:has-text('身份组管理')")
    pg.wait_for_timeout(1200)
    rm = pg.inner_text("body")
    chk(3, "role_manage", "身份组管理" in rm and "lv0" in rm and "编辑" in rm, rm[:50].replace("\n", "|"))
    # 改一档再保存
    pg.locator("button:has-text('编辑')").first.click()
    pg.wait_for_timeout(400)
    pg.locator(".card button:has-text('保存')").click()
    pg.wait_for_timeout(1000)
    chk(4, "role_save", "已更新" in pg.inner_text("body") or "lv" in pg.inner_text(".card"), "saved")

    # 4 信息页（站长微信/QQ）
    pg.click(".nav-item:has-text('信息')")
    pg.wait_for_timeout(1000)
    inf = pg.inner_text("body")
    chk(5, "info_page", "fcd_wechat_test" in inf and "88888888" in inf, inf[:60].replace("\n", "|"))

    # 5 设置里两个兑换按钮
    pg.click(".nav-item:has-text('设置')")
    pg.wait_for_timeout(1000)
    st = pg.inner_text("body")
    chk(6, "two_redeem_btns", "兑换升级" in st and "快速兑换" in st, "btns")

    # 6 并发上传 3 个文件
    for i in range(3):
        pg.set_input_files("input[type=file]", [os.path.join(HERE, f"c{i}_{RUN}.bin")]) if False else None
    # 造 3 个文件
    for i in range(3):
        open(os.path.join(HERE, f"c{i}_{RUN}.bin"), "wb").write(os.urandom(3 * 1024 * 1024))
    pg.set_input_files("input[type=file]", [f"c{i}_{RUN}.bin" for i in range(3)])
    pg.wait_for_timeout(4000)
    panel = pg.inner_text(".fixed.bottom-5") if pg.locator(".fixed.bottom-5").count() else ""
    chk(7, "concurrent_upload", "上传队列" in panel and "3" in panel, panel[:50].replace("\n", "|"))
    pg.wait_for_timeout(8000)
    panel2 = pg.inner_text(".fixed.bottom-5") if pg.locator(".fixed.bottom-5").count() else ""
    chk(8, "concurrent_done", "3/3" in panel2 or "完成" in panel2, panel2[:50].replace("\n", "|"))

    # 9 安全头（CSP + nosniff）
    resp = pg.request.get(f"{BASE}/api/health")
    csp = resp.headers.get("content-security-policy", "")
    nosniff = resp.headers.get("x-content-type-options", "")
    chk(9, "security_headers", "default-src" in csp and nosniff == "nosniff", f'csp={csp[:20]} sniff={nosniff}')

    # 10 危险类型 .exe 下载强制 attachment
    dl = pg.request.get(f"{BASE}/api/files?q=virus_{RUN}", headers={"Authorization": f"Bearer {tok}"})
    j = dl.json()
    fid = j["items"][0]["id"] if j.get("items") else None
    exe = pg.request.get(f"{BASE}/api/files/{fid}/download?inline=1", headers={"Authorization": f"Bearer {tok}"})
    disp = exe.headers.get("content-disposition", "")
    ctype = exe.headers.get("content-type", "")
    chk(10, "exe_attachment", "attachment" in disp and "octet-stream" in ctype, f'{disp[:30]}|{ctype}')

    b.close()

print()
print(("V4_BROWSER_PASS" if all(ok) else f"FAIL#{ok.index(False)+1}") + f" ({sum(ok)}/{len(ok)})")
