"""Browser end-to-end acceptance: login -> upload -> list -> rename -> download -> delete -> short zone."""
import os
from playwright.sync_api import sync_playwright

BASE = "https://zzhx.cc.cd"
EMAIL, PWD = "sifangzhiji@qq.com", "Pipi20100817"
HERE = os.path.dirname(os.path.abspath(__file__))
UP = os.path.join(HERE, "_up.txt")
open(UP, "w", encoding="utf-8").write("browser-upload-payload")

api, errs, ok = [], [], []


def chk(n, label, cond, detail=""):
    ok.append(bool(cond))
    print(f"{n:>2} {label:<16}: {detail}  {'OK' if cond else 'FAIL'}")


with sync_playwright() as p:
    b = p.chromium.launch(headless=True,
                          executable_path=r"C:\Program Files\Google\Chrome\Application\chrome.exe",
                          args=["--no-proxy-server"])
    ctx = b.new_context(accept_downloads=True)
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.on("response", lambda r: api.append((r.request.method, r.url.split(BASE)[-1], r.status))
          if "/api/" in r.url else None)

    pg.goto(BASE, wait_until="networkidle", timeout=45000)
    chk(1, "page_open", pg.locator("input[type=email]").count() == 1, pg.title())

    pg.fill("input[type=email]", EMAIL)
    pg.fill("input[type=password]", PWD)
    pg.click("button[type=submit]")
    pg.wait_for_timeout(3000)
    txt = pg.inner_text("body")
    chk(2, "login_ok", "\u957f\u5b58\u533a" in txt and "\u9000\u51fa" in txt, txt[:50].replace("\n", "|"))
    chk(3, "token_saved", pg.evaluate("(localStorage.getItem('fcd_token')||'').length") > 100, "")

    chk(4, "upload_btn", pg.get_by_role("button", name="\u9009\u62e9\u6587\u4ef6\u4e0a\u4f20").count() == 1, "")
    pg.set_input_files("input[type=file]", UP)
    pg.wait_for_timeout(4000)
    txt = pg.inner_text("body")
    chk(5, "uploaded", "_up.txt" in txt, [l for l in txt.split("\n") if "_up.txt" in l][:1])

    pg.get_by_role("button", name="\u91cd\u547d\u540d").first.click()
    pg.wait_for_timeout(800)
    inp = pg.locator("input[type=text]").first
    inp.fill("renamed.txt")
    pg.keyboard.press("Enter")
    pg.wait_for_timeout(2500)
    txt = pg.inner_text("body")
    chk(6, "renamed", "renamed.txt" in txt, [l for l in txt.split("\n") if "renamed" in l][:1])

    try:
        with pg.expect_download(timeout=15000) as dl:
            pg.get_by_role("button", name="\u4e0b\u8f7d").first.click()
        content = open(dl.value.path(), "rb").read()
        chk(7, "download_ok", content == b"browser-upload-payload", f"{len(content)}B")
    except Exception as e:
        chk(7, "download_ok", False, str(e)[:70])

    pg.get_by_role("button", name="\u5220\u9664").first.click()
    pg.wait_for_timeout(2500)
    txt = pg.inner_text("body")
    chk(8, "deleted", "renamed.txt" not in txt, txt[:60].replace("\n", "|"))

    pg.get_by_role("button", name="\u77ed\u5b58\u533a").first.click()
    pg.wait_for_timeout(2000)
    txt = pg.inner_text("body")
    chk(9, "short_zone", "\u8fc7\u671f" in txt, txt[:70].replace("\n", "|"))

    pg.screenshot(path=os.path.join(HERE, "browser_final.png"), full_page=True)
    print("--- API ---")
    for a in api[-12:]:
        print("  ", a)
    print("--- JS errors ---")
    print("  ", errs[:5] or "none")
    b.close()

print()
print(("BROWSER_ALL_PASS" if all(ok) else f"FAIL#{ok.index(False)+1}") + f" ({sum(ok)}/{len(ok)})")
