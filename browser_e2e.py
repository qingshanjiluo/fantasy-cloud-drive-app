"""v2 browser E2E - light luxury UI, 14 checks"""
import os, time, urllib.request, re
from playwright.sync_api import sync_playwright

BASE = "https://zzhx.cc.cd"
EMAIL, PWD = "Sifangzhiji@qq.com", "Pipi20100817"
HERE = os.path.dirname(os.path.abspath(__file__))
RUN = str(int(time.time()))
UP = os.path.join(HERE, f"v2_{RUN}.txt")
open(UP, "w", encoding="utf-8").write("v2-browser-payload")
RUNID = RUN

ok, results = [], []


def chk(n, label, cond, detail=""):
    ok.append(bool(cond))
    results.append(f"{n:>2} {label:<20}: {detail}  {'OK' if cond else 'FAIL'}")


def login(pg):
    pg.fill("input[type=email]", EMAIL)
    pg.fill("input[type=password]", PWD)
    pg.click("button:has-text('进入')")
    pg.wait_for_timeout(2800)


with sync_playwright() as p:
    b = p.chromium.launch(headless=True,
                          executable_path=r"C:\Program Files\Google\Chrome\Application\chrome.exe",
                          args=["--no-proxy-server"])
    errs = []
    ctx = b.new_context(accept_downloads=True)
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)

    # 1 open + login
    pg.goto(BASE, wait_until="networkidle", timeout=45000)
    login(pg)
    txt = pg.inner_text("body")
    chk(1, "login", "退出" in txt and "长存区" not in txt[:300] or "全部文件" in txt, txt[:60].replace("\n", "|"))

    # 2 brand + storage meter in sidebar
    chk(2, "sidebar", "幻想云盘" in txt and "存储" in txt, "")

    # 3 create folder
    pg.click("button:has-text('新建目录')")
    pg.fill(".card input[placeholder*='项目资料']", f"brow_{RUNID}")
    pg.click(".card button:has-text('创建')")
    pg.wait_for_timeout(1800)
    txt = pg.inner_text("body")
    chk(3, "mkdir", f"brow_{RUNID}" in txt, f"brow_{RUNID} visible")

    # 4 open folder (breadcrumb shows the folder name at main-area start)
    pg.locator(f"div.row:has-text('brow_{RUNID}')").first.dblclick()
    pg.wait_for_timeout(1500)
    crumb_btns = pg.locator("button.btn-ghost.btn-sm")
    folder_name = f"brow_{RUNID}"
    found = any(folder_name in crumb_btns.nth(i).inner_text() for i in range(min(6, crumb_btns.count())))
    chk(4, "open_folder", found, "breadcrumb contains folder")

    # 5 upload two files inside folder (topbar 上传 button)
    up1 = os.path.join(HERE, f"v2a_{RUNID}.txt")
    up2 = os.path.join(HERE, f"v2b_{RUNID}.txt")
    open(up1, "w", encoding="utf-8").write("v2-browser-payload-a")
    open(up2, "w", encoding="utf-8").write("v2-browser-payload-b")
    pg.set_input_files("input[type=file]", [up1, up2])
    pg.wait_for_timeout(5000)
    txt = pg.inner_text("body")
    chk(5, "upload", f"v2a_{RUNID}.txt" in txt and f"v2b_{RUNID}.txt" in txt, "both files in folder")

    # 6 grid view
    pg.click("button[title='网格']")
    pg.wait_for_timeout(800)
    tiles = pg.locator(".tile").count()
    chk(6, "grid_view", tiles >= 2, f"tiles={tiles}")
    pg.click("button[title='列表']")
    pg.wait_for_timeout(500)

    # 7 multi-select via checkbox
    boxes = pg.locator("div.row button.grid")
    boxes.nth(0).click()
    pg.wait_for_timeout(150)
    boxes.nth(1).click()
    pg.wait_for_timeout(300)
    bar = pg.inner_text(".fixed.bottom-5")
    chk(7, "multi_select", "已选 2 项" in bar, bar[:50].replace("\n", "|"))

    # 8 batch delete + confirm
    pg.click(".fixed.bottom-5 button:has-text('删除')")
    pg.wait_for_timeout(500)
    pg.click(".card button:has-text('确认')")
    pg.wait_for_timeout(2000)

    # 9 trash view
    pg.click(".nav-item:has-text('回收站')")
    pg.wait_for_timeout(1500)
    txt = pg.inner_text("body")
    chk(9, "trash", f"v2a_{RUNID}.txt" in txt and f"v2b_{RUNID}.txt" in txt, "both in trash")

    # 10 restore (buttons carry title, no text; opacity-0 until hover -> Playwright auto-hovers on click)
    pg.locator(f"div.row:has-text('v2a_{RUNID}.txt') button[title='还原']").hover()
    pg.locator(f"div.row:has-text('v2a_{RUNID}.txt') button[title='还原']").click()
    pg.wait_for_timeout(1200)
    pg.locator(f"div.row:has-text('v2b_{RUNID}.txt') button[title='还原']").hover()
    pg.locator(f"div.row:has-text('v2b_{RUNID}.txt') button[title='还原']").click()
    pg.wait_for_timeout(1800)
    pg.click(".nav-item:has-text('全部文件')")
    pg.wait_for_timeout(1200)
    pg.locator(f"div.row:has-text('brow_{RUNID}')").first.dblclick()
    pg.wait_for_timeout(1500)
    txt = pg.inner_text("body")
    chk(10, "restore", f"v2a_{RUNID}.txt" in txt and f"v2b_{RUNID}.txt" in txt, "restored into folder")

    # 11 share (更多 button has title only, opacity-0 until hover)
    row = pg.locator(f"div.row:has-text('v2a_{RUNID}.txt')")
    more_btn = row.locator("button[title='更多']")
    more_btn.hover()
    more_btn.click()
    pg.wait_for_timeout(400)
    pg.locator('div[class*="z-[115]"] button', has_text="分享").click()
    pg.wait_for_timeout(600)
    pg.fill("input[placeholder*='留空则无']", "p@ss1")
    pg.click(".card button:has-text('生成链接')")
    pg.wait_for_timeout(1200)
    modal_txt = pg.locator(".card").last.inner_text()
    link_txt = modal_txt
    m = re.search(r"/s/([A-Za-z0-9_-]+)", link_txt)
    share_token = m.group(1) if m else None
    chk(11, "share_link", bool(share_token), (share_token or "no token") + " | " + modal_txt.replace("\n", "|")[:70])
    # 关闭分享弹窗，避免遮罩挡住后续操作
    pg.click(".card button:has-text('完成')")
    pg.wait_for_timeout(400)

    # 12 public share page (new tab)
    pg2 = ctx.new_page()
    pg2.goto(f"{BASE}/s/{share_token}", wait_until="networkidle", timeout=30000)
    ptxt = pg2.inner_text("body")
    chk(12, "public_page", f"v2a_{RUNID}.txt" in ptxt and "提取码" in ptxt, ptxt[:60].replace("\n", "|"))

    # 13 users panel (admin)
    pg2.close()
    pg.click(".nav-item:has-text('用户管理')")
    pg.wait_for_timeout(1500)
    pg.click("button:has-text('新建用户')")
    pg.wait_for_timeout(400)
    pg.fill(".card input[placeholder*='user@']", f"ui_{RUNID}@test.local")
    pg.fill(".card input[placeholder*='至少 6 位']", "ui123456")
    pg.click(".card button:has-text('创建')")
    pg.wait_for_timeout(1500)
    txt = pg.inner_text("body")
    chk(13, "user_create", f"ui_{RUNID}@test.local" in txt, f"ui_{RUNID}@test.local listed")

    # 14 theme toggle
    pg.click(".nav-item:has-text('设置')")
    pg.wait_for_timeout(1000)
    pg.click("button:has-text('墨夜')")
    pg.wait_for_timeout(400)
    theme = pg.evaluate("document.documentElement.dataset.theme")
    chk(14, "theme_dark", theme == "dark", theme)

    pg.screenshot(path=os.path.join(HERE, "v2_final.png"), full_page=True)
    pg.screenshot(path=os.path.join(HERE, "v2_login.png"), full_page=False)
    b.close()

print()
print("\n".join(results))
print("--- JS errors ---")
print("  ", errs[:6] or "none")
print()
print(("BROWSER_ALL_PASS" if all(ok) else f"FAIL#{ok.index(False)+1}") + f" ({sum(ok)}/{len(ok)})")
