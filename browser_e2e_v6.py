"""v6 E2E: 移动端抽屉导航 / 退出无黑屏 / 红点铃铛无黑屏 / 失效按钮点检。"""
import os, time
from playwright.sync_api import sync_playwright

BASE = "https://zzhx.cc.cd"
EMAIL, PWD = "Sifangzhiji@qq.com", "Pipi20100817"
HERE = os.path.dirname(os.path.abspath(__file__))
ok, results = [], []


def chk(n, label, cond, detail=""):
    ok.append(bool(cond)); results.append(f"{n:>2} {label:<18}: {detail}  {'OK' if cond else 'FAIL'}")
    print(f"{n:>2} {label:<18}: {detail}  {'OK' if cond else 'FAIL'}", flush=True)


with sync_playwright() as p:
    b = p.chromium.launch(headless=True, executable_path=r"C:\Program Files\Google\Chrome\Application\chrome.exe", args=["--no-proxy-server"])

    # ---------- 移动端 ----------
    mctx = b.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 16_0) Mobile")
    m = mctx.new_page()
    merr = []
    m.on("pageerror", lambda e: merr.append(str(e)))
    m.goto(BASE, wait_until="networkidle", timeout=45000)
    m.fill("input[type=email]", EMAIL); m.fill("input[type=password]", PWD)
    m.click("button:has-text('进入')"); m.wait_for_timeout(2500)

    # 1 移动端汉堡导航
    ham = m.locator("header button[aria-label='导航']")
    chk(1, "mobile_hamburger", ham.count() == 1, f"count={ham.count()}")
    ham.click(); m.wait_for_timeout(500)
    drawer = m.inner_text("aside")
    chk(2, "mobile_drawer", "全部文件" in drawer and "下载中心" in drawer and "信息" in drawer, drawer[:40].replace("\n", "|"))
    # 切到下载中心（移动端）
    m.locator(".nav-item:has-text('下载中心')").click(); m.wait_for_timeout(800)
    chk(3, "mobile_switch_view", "下载中心" in m.inner_text("main"), "switched")

    # 移动端退出无黑屏
    ham2 = m.locator("header button[aria-label='导航']")
    ham2.wait_for(state="visible", timeout=8000)
    ham2.click(); m.wait_for_timeout(500)
    m.locator("aside button[title='退出']").click(); m.wait_for_timeout(500)
    conf = m.locator(".card button:has-text('退出')")
    if conf.count(): conf.click()
    m.wait_for_timeout(1500)
    mblank = m.evaluate("() => document.body.innerText.trim().length < 15")
    chk(4, "mobile_exit_no_blank", not mblank and m.locator("input[type=email]").count() > 0, f"blank={mblank}")
    print("mobile JS errs:", [e for e in merr if "favicon" not in e][:4] or "none")
    m.screenshot(path=os.path.join(HERE, "v6_mobile.png"), full_page=False)
    mctx.close()

    # ---------- 桌面：铃铛红点 + 全按钮点检 ----------
    ctx = b.new_context(viewport={"width": 1440, "height": 900})
    pg = ctx.new_page()
    derr = []
    pg.on("pageerror", lambda e: derr.append(str(e)))
    pg.goto(BASE, wait_until="networkidle", timeout=45000)
    pg.fill("input[type=email]", EMAIL); pg.fill("input[type=password]", PWD)
    pg.click("button:has-text('进入')"); pg.wait_for_timeout(2500)

    # 5 铃铛（红点）点击不黑屏
    bell = pg.locator("aside button[title='消息（系统/站长/提权）']")
    bell.click(); pg.wait_for_timeout(800)
    dblock = pg.evaluate("() => document.body.innerText.trim().length < 15")
    chk(5, "bell_no_blank", not dblock and "消息中心" in pg.inner_text("main"), f"blank={dblock}")

    # 6 逐个视图切换不黑屏
    for label, kw in [("全部文件", "根目录"), ("收藏", "收藏"), ("回收站", "回收站"), ("下载中心", "下载中心"), ("分享", "分享"), ("身份组管理", "身份组管理"), ("设置", "设置"), ("信息", "信息")]:
        try:
            pg.locator(".nav-item", has_text=label).first.click()
            pg.wait_for_timeout(700)
            txt = pg.evaluate("() => document.body.innerText.trim().length")
            chk(6, f"view_{label}", txt > 30, f"len={txt}")
        except Exception as e:
            chk(6, f"view_{label}", False, str(e)[:40])

    # 7 退出（桌面）无黑屏
    pg.locator("aside button[title='退出']").wait_for(timeout=8000)
    pg.locator("aside button[title='退出']").click(); pg.wait_for_timeout(500)
    c2 = pg.locator(".card button:has-text('退出')")
    if c2.count(): c2.click()
    pg.wait_for_timeout(1500)
    dblank = pg.evaluate("() => document.body.innerText.trim().length < 15")
    chk(7, "desktop_exit_no_blank", not dblank and pg.locator("input[type=email]").count() > 0, f"blank={dblock}")
    print("desktop JS errs:", [e for e in derr if "favicon" not in e][:4] or "none")
    b.close()

print()
print(("V6_PASS" if all(ok) else f"FAIL#{ok.index(False)+1}") + f" ({sum(ok)}/{len(ok)})")
