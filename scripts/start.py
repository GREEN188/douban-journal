#!/usr/bin/env python3
"""Read one's own book/movie lists in a temporary browser, then build offline."""
import argparse
import base64
import os
import re
import sys
import time
from urllib.parse import parse_qs, urlsplit
import webbrowser

import build

HOME = "https://www.douban.com/"
MINE = HOME + "mine/"
LOGIN = "https://accounts.douban.com/passport/login?redir=" + MINE
SECTIONS = {"book": {"collect": "读过", "wish": "想读"},
            "movie": {"collect": "看过", "wish": "想看"}}
MAX_PAGES = 200


class Stopped(Exception):
    """Only fixed, non-personal messages may reach the agent."""


def profile(url):
    parts = urlsplit(url)
    if parts.scheme == "https" and parts.netloc == "www.douban.com":
        match = re.fullmatch(r"people/([\w.-]+)", parts.path.strip("/"))
        if match and match[1] not in (".", ".."):
            return match[1]


def visit(page, url):
    response = page.goto(url, wait_until="domcontentloaded", timeout=45000)
    if not response or not response.ok:
        raise Stopped("豆瓣未正常返回页面，可能需要验证或已限流。已停止，请勿连续重试。")


def identify(page):
    # Trust only the official "my profile" redirect or its own navigation link.
    visit(page, MINE)
    owner = profile(page.url)
    if not owner and page.url in (MINE, HOME):
        owner = profile(page.locator("a.lnk-mine").first.get_attribute("href", timeout=5000) or "")
    if not owner:
        raise Stopped("无法确认本次登录的账号，未生成报告。")
    return owner


def login(page):
    print("请在新窗口登录自己的豆瓣。登录后会自动整理，请保留窗口。", flush=True)
    visit(page, LOGIN)
    page.wait_for_url(re.compile(r"^https://www\.douban\.com/"), timeout=300000,
                      wait_until="domcontentloaded")
    return identify(page)


# Extract selected collection fields in the page. Never serialize HTML, comments or forms.
READ_LIST = r"""(coversOnly = false) => {
    const text = el => el?.textContent.trim().replace(/\s+/g, ' ') || '';
    const main = document.querySelector('#content') || document;
    const area = main.querySelector('.article') || main;
    const rows = [...area.querySelectorAll('li.subject-item, .grid-view .item, .list-view .item')];
    const mine = document.querySelector('a.lnk-mine');
    const account = document.querySelector('#db-global-nav .nav-user-account, a.lnk-logout');
    const heading = text(main.querySelector('h1'));
    return {
        signed: !!(mine || account), mine: mine?.href || '',
        blocked: !!document.querySelector('#captcha_image, form[action*="captcha"]') ||
            /安全验证|异常请求|访问过于频繁|访问受限/.test(document.title),
        range: text(main.querySelector('.subject-num')),
        count: heading.match(/[（(]\s*([\d,]+)\s*[)）]\s*$/)?.[1] || '',
        empty: !coversOnly && /还没有(?:看过|读过|想看|想读)|暂无记录|没有任何条目/.test(
            heading + ' ' + text(area.querySelector('.pl, .empty, .note, .mt10, p'))),
        next: main.querySelector('.next a[href]')?.href || document.querySelector('link[rel="next"]')?.href || '',
        items: rows.map(row => {
            const a = row.querySelector('h2 a[href*="/subject/"], .title a[href*="/subject/"]');
            const url = a ? a.origin + a.pathname : '';
            if (coversOnly) return {url};
            const rating = row.querySelector('[class*="rating"][class*="-t"]');
            const tags = text(row.querySelector('.tags')).replace(/^标签\s*[：:]\s*/, '');
            return {
                url, title: text(a?.querySelector('em') || a),
                date: text(row.querySelector('.date')).match(/\d{4}-\d{2}-\d{2}/)?.[0] || '',
                rating: rating?.className.match(/\brating([1-5])-t\b/)?.[1] || '',
                tags: tags.split(/[\s,，;；]+/).filter(Boolean)
            };
        })
    };
}"""


# Only consume images the browser already loaded for matching subject links.
THUMBNAILS = r"""async () => {
    const pictures = [...document.querySelectorAll(
        'li.subject-item .pic img, .grid-view .item .pic img, .list-view .item .pic img'
    )].slice(0, 60);
    for (const img of pictures) img.loading = 'eager';
    await Promise.race([Promise.allSettled(pictures.map(img=>img.decode())),
                        new Promise(resolve=>setTimeout(resolve, 2500))]);
    return pictures.flatMap(img => {
        const link = img.closest('a');
        if (!link || !img.complete || img.naturalWidth < 40 || img.naturalHeight < 50) return [];
        const row = img.closest('.subject-item, .item');
        const title = row.querySelector('h2 a[href*="/subject/"], .title a[href*="/subject/"]');
        const subject = a => a.origin + a.pathname.replace(/\/$/, '');
        if (!title || subject(title) !== subject(link)) return [];
        return [[subject(link), img.currentSrc]];
    });
}"""


def cover_response(response):
    return (response.status == 200 and response.request.resource_type == "image"
            and re.fullmatch(r"https://img\d+\.doubanio\.com/view/(?:subject|photo|movie_poster_cover)/"
                             r"[a-zA-Z0-9_]+/public/[sp]\d+\.(?:jpe?g|png|webp)", response.url))


def read_covers(page, responses, items):
    links = dict(page.evaluate(THUMBNAILS))
    for item in items:
        image = responses.get(links.get(item["url"].rstrip("/")))
        if image is None:
            continue
        try:
            # A missing or evicted browser response must not drop the work.
            content = image.body()
        except Exception:
            continue
        if len(content) > 96 * 1024:
            continue
        if content.startswith(b"\xff\xd8\xff"):
            mime = "jpeg"
        elif content.startswith(b"\x89PNG\r\n\x1a\n"):
            mime = "png"
        elif content.startswith(b"RIFF") and content[8:12] == b"WEBP":
            mime = "webp"
        else:
            continue
        item["thumbnail"] = "data:image/" + mime + ";base64," + base64.b64encode(content).decode()


def visit_list(page, base, start, owner, *, wish, covers_only=False):
    responses = {}

    def remember(response):
        if cover_response(response):
            responses[response.url] = response

    if wish:
        page.on("response", remember)
    try:
        visit(page, base.geturl() + f"?start={start}&sort=time&rating=all&filter=all&mode=grid")
        if not same_page(page.url, base, start):
            raise Stopped("页面已跳转，可能需要重新登录或验证，已停止。")
        data = page.evaluate(READ_LIST, covers_only)
        if data["blocked"] or not data["signed"] or (data["mine"] and profile(data["mine"]) != owner):
            raise Stopped("遇到验证、会话失效或账号变化，已停止。")
        if wish:
            read_covers(page, responses, data["items"])
        return data
    finally:
        if wish:
            page.remove_listener("response", remember)


def same_page(url, base, start):
    parts = urlsplit(url)
    return (parts.scheme == "https" and parts.netloc == base.netloc
            and parts.path.rstrip("/") == base.path.rstrip("/")
            and parse_qs(parts.query).get("start", ["0"]) == [str(start)])


def read_list(page, owner, kind, status, seen):
    base = urlsplit(f"https://{kind}.douban.com/" + f"people/{owner}/{status}/")
    rows = []
    total = None
    label = SECTIONS[kind][status]
    incomplete = f"「{label}」的分页或数量无法核对，已停止，未生成不完整的报告。"
    for _ in range(MAX_PAGES):
        time.sleep(2)
        start = len(rows)
        # Use known endpoints only; never navigate to arbitrary links in a collection.
        data = visit_list(page, base, start, owner, wish=status == "wish")
        items = data["items"]
        numbers = data["range"].replace(",", "").replace("，", "")
        span = re.search(r"(\d+)\s*[-–]\s*(\d+)\s*/\s*(\d+)", numbers)
        count = data["count"].replace(",", "")
        if span:
            first, last, size = map(int, span.groups())
            if size and (first != start + 1 or last != start + len(items)):
                raise Stopped(incomplete)
            if count and int(count) != size:
                raise Stopped(incomplete)
            count = str(size)
        if count:
            if total is not None and total != int(count):
                raise Stopped(incomplete)
            total = int(count)
        if not items:
            if not start and not data["next"] and (total == 0 or (total is None and data["empty"])):
                return [], True
            raise Stopped(incomplete)
        for item in items:
            row = build.normalize(dict(item, status=status), kind)
            if not row or not re.fullmatch(kind + r":\d+", row["key"]) or row["key"] in seen:
                raise Stopped(incomplete)
            if status == "wish" and item.get("thumbnail"):
                row["cover"] = item["thumbnail"]
            seen.add(row["key"])
            rows.append(row)
        if not data["next"]:
            if total is not None and total != len(rows):
                raise Stopped(incomplete)
            return rows, total is not None
        if (total is not None and len(rows) >= total) or not same_page(data["next"], base, len(rows)):
            raise Stopped(incomplete)
    raise Stopped("单份清单页数超过自动读取上限，已停止。可改用本地文件导入。")


def collect(page, kinds):
    owner = login(page)
    records, uncertain, seen = [], [], set()
    for kind in kinds:
        for status, label in SECTIONS[kind].items():
            print(f"正在整理「{label}」…", flush=True)
            rows, verified = read_list(page, owner, kind, status, seen)
            records.extend(rows)
            if not verified and kind not in uncertain:
                uncertain.append(kind)
    if identify(page) != owner:
        raise Stopped("登录账号已变化，未生成报告。")
    if not records:
        raise Stopped("没有找到所选范围的书影记录，未生成报告。")
    if uncertain:
        print("部分清单没有显示总数，报告已标注覆盖未核实。")
    return records, kinds, uncertain


def from_browser(kinds):
    try:
        from playwright.sync_api import sync_playwright, Error, TimeoutError
    except ImportError:
        raise Stopped("自动模式需要 Playwright，请按教程准备本机环境。")
    with sync_playwright() as driver:
        for channel in ("chrome", "msedge", None):
            try:
                browser = driver.chromium.launch(channel=channel, headless=False, chromium_sandbox=True)
                break
            except Error:
                continue
        else:
            raise Stopped("无法打开浏览器，请检查本机的 Chrome、Edge 或 Playwright Chromium。")
        try:
            context = browser.new_context(accept_downloads=False)
            return collect(context.new_page(), kinds)
        except TimeoutError:
            raise Stopped("等待登录或页面加载超时，未生成报告。")
        except Error:
            raise Stopped("浏览器已关闭或豆瓣页面无法读取，未生成报告。")
        finally:
            browser.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--only", choices=SECTIONS, help="只读取图书或影视")
    args = parser.parse_args()
    os.umask(0o077)
    output = build.save_reports(*from_browser([args.only] if args.only else list(SECTIONS)))
    try:
        if webbrowser.open((output / "private.html").as_uri()):
            return
    except (webbrowser.Error, OSError):
        pass
    print("报告已生成，请在上面的文件夹中打开 private.html。")


if __name__ == "__main__":
    try:
        main()
    except Stopped as exc:
        sys.exit(str(exc))
    except KeyboardInterrupt:
        sys.exit("已取消。")
    except Exception:
        # Browser and filesystem errors can contain private URLs, paths and page text.
        sys.exit("自动流程中断。请检查本机浏览器、网络和私人目录写入权限。")
