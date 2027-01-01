#!/usr/bin/env python3
"""Read one's own book/movie lists in a temporary browser, then build offline."""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import re
import sys
import tempfile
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


RECHECK = "无法安全合并最新记录。上次手账未变，请选择「完整核对」重新读取。"


def index_path(owner):
    token = hashlib.sha256(("journal:"+owner).encode()).hexdigest()
    return Path.home()/".douban-journal"/".updates"/(token+".json")


def load_index(path):
    if not path.exists():
        return {}
    try:
        index = json.loads(path.read_text(encoding="utf-8"))
        if index.get("account") == path.stem and isinstance(index.get("reports"), dict):
            return index["reports"]
    except (AttributeError, OSError, ValueError):
        pass
    raise Stopped(RECHECK)


def remember_report(path, folder, kinds, *, reset=False):
    # Point at the existing local report, without duplicating the archive or recording a login.
    reports = {} if reset else load_index(path)
    report = folder/"private.html"
    digest = hashlib.sha256(report.read_bytes()).hexdigest()
    for kind in kinds:
        reports[kind] = dict(folder=folder.name, digest=digest)
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(mode="w", dir=path.parent, delete=False, encoding="utf-8") as temp:
        json.dump(dict(account=path.stem, reports=reports), temp)
    os.replace(temp.name, path)


def previous_rows(path, kinds, *, editorial=None):
    index = load_index(path)
    cached, result = {}, {}
    for kind in kinds:
        if kind not in index:
            continue
        try:
            entry = index[kind]
            folder = entry["folder"]
            if not re.fullmatch(r"\d{8}-\d{6}", folder):
                raise Stopped(RECHECK)
            if folder not in cached:
                report = path.parent.parent/folder/"private.html"
                if report.is_symlink() or report.parent.is_symlink():
                    raise Stopped(RECHECK)
                raw = report.read_bytes()
                digest = hashlib.sha256(raw).hexdigest()
                if digest != entry["digest"]:
                    raise Stopped(RECHECK)
                # Decode just the JSON literal. Never run the previous report's JavaScript.
                html = raw.decode()
                marker = "<script>const data="
                data, _ = json.JSONDecoder().raw_decode(html, html.index(marker)+len(marker))
                if data["demo"] or data["partial"]:
                    raise Stopped(RECHECK)
                cached[folder] = (data, digest)
            data, digest = cached[folder]
            if digest != entry["digest"] or kind not in data["kinds"]:
                raise Stopped(RECHECK)
            # Older snapshots kept year labels in tags, including on untouched pages.
            result[kind] = [build.separate_topics(row) for row in data["rows"] if row["kind"] == kind]
        except (OSError, KeyError, TypeError, ValueError):
            raise Stopped(RECHECK)
    if editorial is not None and {"book", "movie"} <= result.keys() and len(cached) == 1:
        # Reuse only a joint, account- and digest-checked snapshot, never another user's pairs.
        data, _ = next(iter(cached.values()))
        editorial["lastSpread"] = data.get("lastSpread", [])
        editorial["edition"] = data.get("edition", 0)
        editorial["shown"] = [[p["book"], p["movie"]] for p in data.get("pairs", [])]
        if data.get("curated"):
            editorial["curated"] = data["pairs"] + data["alternatives"]
    return result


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
READ_LIST = r"""({coversOnly = false, reviewFlags = false} = {}) => {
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
            const stars = rating?.className.match(/\brating([1-5])-t\b/)?.[1] || '';
            const tags = text(row.querySelector('.tags')).replace(/^标签\s*[：:]\s*/, '');
            const credit = text(row.querySelector('.pub')).split(/\s*\/\s*/);
            const director = text(row.querySelector('.director'));
            const length = text(row.querySelector('.runtime, [property="v:runtime"]'));
            return {
                url, title: text(a?.querySelector('em') || a),
                creator: row.matches('li.subject-item') && credit.length>1 ? credit[0] : director,
                minutes: length.match(/^(\d{1,4})\s*分钟$/)?.[1] || '',
                genres: text(row.querySelector('.genre, [property="v:genre"]')).split(/[\s/、,，]+/).filter(Boolean),
                date: text(row.querySelector('.date')).match(/\d{4}-\d{2}-\d{2}/)?.[0] || '',
                rating: stars,
                hasReview: reviewFlags && stars === '5' && !!text(row.querySelector('.comment, .short-note')),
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


def visit_list(page, base, start, owner, *, wish, covers_only=False, review_flags=False):
    responses = {}

    def remember(response):
        if cover_response(response):
            responses[response.url] = response

    # Annual picks come from completed works. Reuse only images already loaded by this page.
    page.on("response", remember)
    try:
        visit(page, base.geturl() + f"?start={start}&sort=time&rating=all&filter=all&mode=grid")
        if not same_page(page.url, base, start):
            raise Stopped("页面已跳转，可能需要重新登录或验证，已停止。")
        data = page.evaluate(READ_LIST, dict(coversOnly=covers_only, reviewFlags=review_flags and not wish))
        if data["blocked"] or not data["signed"] or (data["mine"] and profile(data["mine"]) != owner):
            raise Stopped("遇到验证、会话失效或账号变化，已停止。")
        if data["items"]:
            read_covers(page, responses, data["items"])
        return data
    finally:
        page.remove_listener("response", remember)


def same_page(url, base, start):
    parts = urlsplit(url)
    return (parts.scheme == "https" and parts.netloc == base.netloc
            and parts.path.rstrip("/") == base.path.rstrip("/")
            and parse_qs(parts.query).get("start", ["0"]) == [str(start)])


def read_list(page, owner, kind, status, seen, previous=None, *, review_flags=False):
    base = urlsplit(f"https://{kind}.douban.com/" + f"people/{owner}/{status}/")
    rows = []
    total = None
    label = SECTIONS[kind][status]
    incomplete = f"「{label}」的分页或数量无法核对，已停止，未生成不完整的报告。"
    for _ in range(MAX_PAGES):
        time.sleep(2)
        start = len(rows)
        # Use known endpoints only; never navigate to arbitrary links in a collection.
        data = visit_list(page, base, start, owner, wish=status == "wish", review_flags=review_flags)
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
                return [], 0, False
            raise Stopped(incomplete)
        for item in items:
            row = build.normalize(dict(item, status=status), kind)
            if not row or not re.fullmatch(kind + r":\d+", row["key"]) or row["key"] in seen:
                raise Stopped(incomplete)
            if item.get("thumbnail"):
                row["cover"] = item["thumbnail"]
            elif previous and previous.get(row["key"], {}).get("cover"):
                row["cover"] = previous[row["key"]]["cover"]
            seen.add(row["key"])
            rows.append(row)
        if not data["next"]:
            if total is not None and total != len(rows):
                raise Stopped(incomplete)
            return rows, total, False
        if (total is not None and len(rows) >= total) or not same_page(data["next"], base, len(rows)):
            raise Stopped(incomplete)
        if previous:
            if any(row["key"] in previous for row in rows[start:]):
                return rows, total, True
            # Do not turn an inconsistent snapshot into an unrequested full scan.
            if total is None or len(rows) > total - len(previous):
                raise Stopped(RECHECK)
    raise Stopped("单份清单页数超过自动读取上限，已停止。可改用本地文件导入。")


def merge_recent(pages, old):
    # Read both heads before merging: a new completion can remove a wish many pages back.
    fresh = {r["key"] for head, _, _ in pages.values() for r in head}
    result = []
    for status, (head, total, has_tail) in pages.items():
        merged = list(head)
        if has_tail:
            if total is None:
                raise Stopped(RECHECK)
            prior = old[status]
            anchor = next(r["key"] for r in reversed(head) if r["key"] in prior)
            tail = iter(prior)
            for key in tail:
                if key == anchor:
                    break
            merged.extend(prior[key] for key in tail if key not in fresh)
            if len(merged) != total:
                raise Stopped(RECHECK)
        result.extend(merged)
    return result


def collect(page, kinds, full=False, *, review_flags=False):
    owner = login(page)
    path = index_path(owner)
    editorial = {}
    previous = {} if full else previous_rows(path, kinds, editorial=editorial)
    records, uncertain, seen = [], [], set()
    for kind in kinds:
        old = {status: {r["key"]: r for r in previous.get(kind, []) if r["status"] == status}
               for status in SECTIONS[kind]}
        pages = {}
        for status, label in SECTIONS[kind].items():
            mode = "更新最新页" if kind in previous else "完整读取"
            print(f"正在{mode}「{label}」…", flush=True)
            pages[status] = read_list(page, owner, kind, status, seen, old[status], review_flags=review_flags)
            if pages[status][1] is None and kind not in uncertain:
                uncertain.append(kind)
        merged = merge_recent(pages, old)
        # Preserve verified supplemental information even on a wish -> completion.
        known = {r["key"]: r for r in previous.get(kind, [])}
        for row in merged:
            prior = known.get(row["key"], {})
            for key in ("cover", "creator", "work", "series", "part", "themes", "moods", "contrast", "viewpoint", "adaptation",
                        "era", "character", "knowledge", "motif", "reading"):
                if prior.get(key) and not row.get(key):
                    row[key] = prior[key]
            if prior and row["status"] == "wish":
                for key in ("reason", "pickOrder", "focusFor"):
                    if key in prior:
                        row[key] = prior[key]
            if prior.get("usRating") and not row.get("usRating"):
                row["usRating"] = prior["usRating"]
                if prior.get("usRatingSource"):
                    row["usRatingSource"] = prior["usRatingSource"]
            if prior.get("minutes"):
                row.setdefault("minutes", prior["minutes"])
                if row["minutes"] == prior["minutes"] and prior.get("runtimeSource"):
                    row["runtimeSource"] = prior["runtimeSource"]
        records.extend(merged)
        outside = [r for r in known.values() if r["status"] == "outside"]
        if outside:
            build.append_unlisted(records, outside)
    if identify(page) != owner:
        raise Stopped("登录账号已变化，未生成报告。")
    if not records:
        raise Stopped("没有找到所选范围的书影记录，未生成报告。")
    if uncertain:
        print("部分清单没有显示总数，报告已标注覆盖未核实。")
    if not review_flags:
        for row in records:
            row.pop("hasReview", None)

    def snapshot(rows):
        return {(r["key"], r["status"], r["date"], r["stars"], tuple(r["tags"]), r.get("hasReview")) for r in rows}

    if "shown" in editorial and snapshot(records) != snapshot(r for group in previous.values() for r in group):
        editorial["lastSpread"] = editorial["shown"]
        editorial["edition"] += 1
        if editorial.get("curated"):
            old_stars = {r["key"] for group in previous.values() for r in group if r["stars"] == 5}
            new_stars = {r["key"] for r in records if r["stars"] == 5} - old_stars
            build.extend_curated(records, editorial["curated"], new_stars)
    return records, kinds, uncertain, path, editorial


def from_browser(kinds, full=False, *, review_flags=False):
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
            return collect(context.new_page(), kinds, full, review_flags=review_flags)
        except TimeoutError:
            raise Stopped("等待登录或页面加载超时，未生成报告。")
        except Error:
            raise Stopped("浏览器已关闭或豆瓣页面无法读取，未生成报告。")
        finally:
            browser.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--only", choices=SECTIONS, help="只读取图书或影视")
    parser.add_argument("--full", action="store_true", help="完整核对所选清单，包括旧记录的改分和删除")
    parser.add_argument("--candidates", type=Path, help="本机清单外候选文件")
    parser.add_argument("--pairs", type=Path, help="本机核对过的书影策划文件")
    parser.add_argument("--review-flags", action="store_true", help="仅识别五星条目是否写过短评，不导出正文")
    args = parser.parse_args()
    os.umask(0o077)
    kinds = [args.only] if args.only else list(SECTIONS)
    rows, kinds, uncertain, path, editorial = from_browser(kinds, args.full, review_flags=args.review_flags)
    if args.candidates:
        rows = [r for r in rows if r["status"] != "outside"]
        build.add_candidates(rows, kinds, args.candidates)
    output = build.save_reports(rows, kinds, uncertain, pairs=args.pairs, previous=editorial)
    if not uncertain:
        try:
            remember_report(path, output, kinds, reset=args.full and not args.only)
        except (Stopped, OSError):
            print("手账已生成，但未能更新本机索引。下次请完整核对。")
    else:
        print("未更新本机索引，下次请完整核对。")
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
