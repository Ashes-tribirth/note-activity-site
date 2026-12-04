import asyncio
import json
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parents[1]
ARTIFACTS = Path("artifacts")
API_MATCH = "**/sora-note-log.ashestribirth.chatgpt.site/api/data*"


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def log_message(self, *_args):
        pass


async def inspect_view(browser, name, width, height):
    page = await browser.new_page(viewport={"width": width, "height": height}, device_scale_factor=1)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    await page.goto("http://127.0.0.1:4173/", wait_until="networkidle", timeout=60000)
    await page.locator("#articleRows .article-open").first.wait_for(timeout=45000)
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
