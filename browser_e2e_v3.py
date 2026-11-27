"""v3 browser E2E: chunked resume, image host, URL import, file tree, site panel, public folder tree."""
import os, time, struct, zlib
import requests
from playwright.sync_api import sync_playwright

BASE = "https://zzhx.cc.cd"
EMAIL, PWD = "Sifangzhiji@qq.com", "Pipi20100817"
HERE = os.path.dirname(os.path.abspath(__file__))
RUN = "b" + str(int(time.time() % 1000000))


def requests_get_host_link():
    """取一个本站图床直链（gu 内网必通）。"""
    tok = requests.post(f"{BASE}/api/auth/login", json={"email": "sifangzhiji@qq.com", "password": PWD}, timeout=30).json()["token"]
    h = {"Authorization": f"Bearer {tok}"}
    imgs = requests.get(f"{BASE}/api/images", headers=h, timeout=30).json()
    items = imgs.get("items", [])
    base = imgs.get("public_base", BASE)
    if items:
        return f"{base}/d/{items[0]['token']}?ref=1"
    # 无图则传一张 1x1 再取
    def _chunk(t, d):
        c = t + d
        return struct.pack(">I", len(d)) + c + struct.pack(">I", zlib.crc32(c) & 0xffffffff)
    png = b"\x89PNG\r\n\x1a\n" + _chunk(b"IHDR", struct.pack(">IIBBBBB", 1, 1, 8, 6, 0, 0, 0)) + _chunk(b"IDAT", zlib.compress(b"\x00\x00\x00\x00\x00")) + _chunk(b"IEND", b"")
    fd = {"zone": "long", "files": ("probe.png", png, "image/png")}
    up = requests.post(f"{BASE}/api/files", files=fd, headers=h, timeout=30).json()
    imgs2 = requests.get(f"{BASE}/api/images", headers=h, timeout=30).json()
    return f"{imgs2.get('public_base', BASE)}/d/{imgs2['items'][0]['token']}?ref=1"

ok, results = [], []


def chk(n, label, cond, detail=""):
    ok.append(bool(cond))
    results.append(f"{n:>2} {label:<18}: {detail}  {'OK' if cond else 'FAIL'}")
    print(f"{n:>2} {label:<18}: {detail}  {'OK' if cond else 'FAIL'}", flush=True)


with sync_playwright() as p:
    b = p.chromium.launch(headless=True,
                          executable_path=r"C:\Program Files\Google\Chrome\Application\chrome.exe",
                          args=["--no-proxy-server"])
    ctx = b.new_context(accept_downloads=True, viewport={"width": 1440, "height": 900})
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)

    # 1 登录
    pg.goto(BASE, wait_until="networkidle", timeout=45000)
    pg.fill("input[type=email]", EMAIL)
    pg.fill("input[type=password]", PWD)
    pg.click("button:has-text('进入')")
    pg.wait_for_timeout(3000)
    chk(1, "login", "全部文件" in pg.inner_text("body"), pg.inner_text("body")[:40].replace("\n", "|"))

    # 2 身份组显示（侧栏 lv10）
    chk(2, "tier_badge", "lv10" in pg.inner_text("aside"), "lv10 in sidebar")

    # 3 大文件分片：造 25MB
    big = os.path.join(HERE, f"big_{RUN}.bin")
    with open(big, "wb") as f:
        f.write(os.urandom(25 * 1024 * 1024))
    pg.set_input_files("input[type=file]", big)
    pg.wait_for_timeout(8000)  # 等第一个分片
    panel = pg.inner_text(".fixed.bottom-5") if pg.locator(".fixed.bottom-5").count() else ""
    chk(3, "chunk_panel", "分片" in panel or "MB/s" in panel or "25" in panel, panel[:70].replace("\n", "|"))
    pg.wait_for_timeout(30000)  # 等完（25MB 约 25-30s）
    panel2 = pg.inner_text(".fixed.bottom-5") if pg.locator(".fixed.bottom-5").count() else ""
    chk(4, "chunk_done", "完成" in panel2, panel2[:60].replace("\n", "|"))
    pg.wait_for_timeout(500)

    # 5 文件树
    pg.locator(".nav-item:has-text('文件树')").click()
    pg.wait_for_timeout(1200)
    tree_el = pg.locator(".fixed.bottom-0.left-\\[248px\\]")
    tree_txt = tree_el.inner_text() if tree_el.count() else pg.inner_text("aside")
    chk(5, "file_tree", "根目录" in tree_txt and "文件树" in tree_txt, tree_txt[:40].replace("\n", "|"))
    # 在树里新建目录
    tree_el.locator("button[title='在根目录新建']").click()
    pg.wait_for_timeout(600)
    pg.fill(".card input[placeholder*='项目资料']", f"tree_{RUN}")
    pg.click(".card button:has-text('创建')")
    pg.wait_for_timeout(1200)
    chk(6, "tree_mkdir", f"tree_{RUN}" in pg.inner_text("body"), "folder visible")

    # 7 图床：上传一张 png，然后预览里复制图床
    png = os.path.join(HERE, f"host_{RUN}.png")
    # 用 1x1 png（zlib 生成合法）
    import struct, zlib
    def _chunk(t, d):
        c = t + d
        return struct.pack(">I", len(d)) + c + struct.pack(">I", zlib.crc32(c) & 0xffffffff)
    open(png, "wb").write(b"\x89PNG\r\n\x1a\n" + _chunk(b"IHDR", struct.pack(">IIBBBBB", 1, 1, 8, 6, 0, 0, 0)) + _chunk(b"IDAT", zlib.compress(b"\x00\x00\x00\x00\x00")) + _chunk(b"IEND", b""))
    pg.set_input_files("input[type=file]", png)
    pg.wait_for_timeout(3500)
    row = pg.locator(f"div.row:has-text('host_{RUN}.png')")
    row.locator("button[title='预览']").hover()
    row.locator("button[title='预览']").click()
    pg.wait_for_timeout(1000)
    pg.click(".fixed.inset-0 button:has-text('复制图床')")
    pg.wait_for_timeout(500)
    host_items = pg.locator('div[class*="z-[115]"] button')
    host_txt = " | ".join(host_items.nth(i).inner_text() for i in range(host_items.count()))
    chk(7, "host_menu", "复制直链" in host_txt and "复制 <img>" in host_txt, host_txt[:50])
    pg.keyboard.press("Escape")
    pg.wait_for_timeout(400)

    # 8 URL 导入（用本站图床直链自导入，内网必通）
    pg.goto(BASE, wait_until="networkidle", timeout=45000)
    if pg.locator("input[type=email]").count():
        pg.fill("input[type=email]", EMAIL)
        pg.fill("input[type=password]", PWD)
        pg.click("button:has-text('进入')")
        pg.wait_for_timeout(2500)
    else:
        pg.wait_for_timeout(1500)
    # 取一个已有图片的图床直链
    host_link = requests_get_host_link()
    pg.locator("button[title='从链接存入']").click()
    pg.wait_for_timeout(600)
    pg.fill("input[placeholder*='https://']", host_link)
    pg.fill("input[placeholder*='默认取链接末段']", f"imp_{RUN}.png")
    pg.locator(".card button:has-text('存入')").click()
    pg.wait_for_timeout(5000)
    chk(8, "url_import", f"imp_{RUN}" in pg.inner_text("body") or "已存入" in pg.inner_text("body"), "imported")

    # 9 站长工具
    pg.click(".nav-item:has-text('站长工具')")
    pg.wait_for_timeout(1500)
    site_txt = pg.inner_text("body")
    chk(9, "site_panel", "注册通道" in site_txt and "身份组权限矩阵" in site_txt and "邀请码" in site_txt, site_txt[:60].replace("\n", "|"))

    # 10 通知铃铛
    bell = pg.locator("aside button[title='通知']")
    chk(10, "notif_bell", bell.count() == 1, "")

    # 11 目录分享页结构
    pg.click(".nav-item:has-text('全部文件')")
    pg.wait_for_timeout(1200)
    pg.locator(f"div.row:has-text('tree_{RUN}')").first.dblclick()
    pg.wait_for_timeout(1200)
    pg.set_input_files("input[type=file]", [png])
    pg.wait_for_timeout(3000)
    # 回到根，选中 tree_ 目录做分享
    pg.locator("button:has-text('根目录')").first.click()
    pg.wait_for_timeout(1000)
    frow = pg.locator(f"div.row:has-text('tree_{RUN}')")
    more = frow.locator("button[title='更多']")
    more.hover(); more.click()
    pg.wait_for_timeout(400)
    pg.locator('div[class*="z-[115]"] button', has_text="分享").click()
    pg.wait_for_timeout(600)
    pg.click(".card button:has-text('生成链接')")
    pg.wait_for_timeout(800)
    import re
    link_txt = pg.locator(".card").last.inner_text()
    m = re.search(r"/s/([A-Za-z0-9_-]+)", link_txt)
    srtok = m.group(1) if m else None
    pg.click(".card button:has-text('完成')")
    pg.wait_for_timeout(400)

    pg2 = ctx.new_page()
    pg2.goto(f"{BASE}/s/{srtok}", wait_until="networkidle", timeout=30000)
    ptxt = pg2.inner_text("body")
    # 目录结构：tree_ 目录名 + 其内 host_ 文件
    chk(11, "public_tree", f"tree_{RUN}" in ptxt and f"host_{RUN}.png" in ptxt, ptxt[:80].replace("\n", "|"))
    pg2.close()

    # 12 多选复制
    pg.click("button[title='列表']") if pg.locator("button[title='列表']").count() else None
    pg.wait_for_timeout(500)
    boxes = pg.locator("div.row button.grid")
    boxes.nth(0).click(); boxes.nth(1).click()
    pg.wait_for_timeout(400)
    pg.click(".fixed.bottom-5 button:has-text('复制')")
    pg.wait_for_timeout(600)
    pg.locator("button:has-text('复制到这里')").click()
    pg.wait_for_timeout(1500)
    txt = pg.inner_text("body")
    chk(12, "multi_copy", txt.count("tree_") >= 2 or "已复制" in txt, "copy done")

    pg.screenshot(path=os.path.join(HERE, "v3_final.png"), full_page=False)
    b.close()

print()
print("--- JS errors ---")
print("  ", [e for e in errs if "favicon" not in e][:6] or "none")
print()
print(("V3_BROWSER_PASS" if all(ok) else f"FAIL#{ok.index(False)+1}") + f" ({sum(ok)}/{len(ok)})")
