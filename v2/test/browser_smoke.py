import asyncio
import json
import threading
import urllib.request
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parents[1]
REPO_ROOT = ROOT.parent
ARTIFACTS = Path("artifacts")
API_MATCH = "**/sora-note-log.ashestribirth.chatgpt.site/api/data*"
API_URL = "https://sora-note-log.ashestribirth.chatgpt.site/api/data"


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(REPO_ROOT), **kwargs)

    def log_message(self, *_args):
        pass


async def inspect_view(browser, name, width, height):
    page = await browser.new_page(viewport={"width": width, "height": height}, device_scale_factor=1)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    async def provide_api(route):
        await route.fulfill(status=200, content_type="application/json", headers={"access-control-allow-origin": "*"}, body=API_DATA)
    await page.route(API_MATCH, provide_api)
    await page.goto("http://127.0.0.1:4173/", wait_until="networkidle", timeout=60000)
    assert page.url.endswith("/v2/"), f"root entry did not route to v2: {page.url}"
    try:
        await page.locator("#articleRows .article-open").first.wait_for(timeout=45000)
    except Exception as error:
        health = await page.locator("#health").inner_text()
        raise AssertionError(f"dashboard did not render: {health}; page errors={errors}") from error
    await page.screenshot(path=str(ARTIFACTS / f"pulse-v2-{name}.png"), full_page=True)
    state = await page.evaluate("""() => ({
      title: document.title,
      width: window.innerWidth,
      bodyWidth: document.documentElement.scrollWidth,
      articleRows: document.querySelectorAll('#articleRows tr').length,
      health: document.querySelector('#health')?.innerText || '',
      sections: [...document.querySelectorAll('.section-head h2')].map(x => x.innerText),
      chartCount: document.querySelectorAll('.chart-frame svg').length
    })""")
    assert state["bodyWidth"] <= state["width"], f"horizontal page overflow: {state}"
    assert state["articleRows"] > 0, "live article table is empty"
    assert state["chartCount"] >= 2, "expected daily and follower charts"
    assert not errors, f"uncaught page errors: {errors}"
    if name == "mobile":
        assert state["width"] == 390
        assert await page.get_by_label("記事を検索").count() == 1
        hidden_columns = await page.locator("#articleRows tr:first-child td:nth-child(3)").evaluate("(el) => getComputedStyle(el).display === \"none\"")
        assert hidden_columns, "mobile article table exposes clipped columns instead of the compact view"

    await page.get_by_role("button", name="ダーク表示").click()
    assert await page.locator("body[data-theme='dark']").count() == 1, "dark theme did not switch on"
    assert await page.get_by_role("button", name="ライト表示").get_attribute("aria-pressed") == "true"
    state["darkMode"] = True

    await page.get_by_role("button", name="次へ").click()
    assert "26–50" in await page.locator("#articlePagination").inner_text(), "article pagination did not advance"
    await page.get_by_label("分類").select_option(label="音楽・曲")
    rows = await page.locator("#articleRows tr").all_inner_texts()
    assert rows and all("音楽・曲" in row for row in rows), "category filter did not constrain the article list"
    await page.get_by_label("分類").select_option(label="すべて")
    title = await page.locator("#articleRows .article-open").first.inner_text()
    await page.get_by_label("記事を検索").fill(title)
    assert await page.locator("#articleRows tr").count() >= 1, "article search did not return a matching result"
    await page.locator("#articleRows .article-open").first.click()
    assert await page.locator("#articleDialog[open]").count() == 1, "article detail did not open"
    await page.locator("#articleDialog .dialog-close").click()
    await page.unroute(API_MATCH)

    async def abort_api(route):
        await route.abort()

    await page.route(API_MATCH, abort_api)
    await page.reload(wait_until="domcontentloaded")
    await page.wait_for_function("document.querySelector('#health')?.innerText.includes('前回読み込んだデータ')", timeout=15000)
    state["offlineFallback"] = True
    await page.close()
    return state


async def main():
    global API_DATA
    with urllib.request.urlopen(API_URL, timeout=30) as response:
        if response.status != 200:
            raise RuntimeError(f"production API returned HTTP {response.status}")
        API_DATA = json.dumps(json.load(response), ensure_ascii=False)
    ARTIFACTS.mkdir(exist_ok=True)
    server = ThreadingHTTPServer(("127.0.0.1", 4173), Handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        async with async_playwright() as p:
            browser = await p.chromium.launch()
            results = [
                await inspect_view(browser, "desktop", 1440, 1000),
                await inspect_view(browser, "mobile", 390, 844),
            ]
            await browser.close()
        print(json.dumps(results, ensure_ascii=False, indent=2))
    finally:
        server.shutdown()


asyncio.run(main())
