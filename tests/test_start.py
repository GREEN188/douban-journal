"""Synthetic pages only: no accounts, browser profiles or live traffic."""
from contextlib import redirect_stdout
import datetime as dt
import io
import json
import os
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import Mock, patch
from urllib.parse import parse_qs, urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import start

OWNER = "fictional-reader"
PROFILE = start.HOME + f"people/{OWNER}/"
BOOK = "https://book.douban.com/"
LIST = BOOK + f"people/{OWNER}/collect/"


def sample(**changes):
    snapshot = dict(range="1-1 / 1", count="", next="", signed=True, blocked=False,
                    mine=PROFILE, empty=False, items=[
                        dict(url=BOOK+"subject/12/", title="纸船", date="2025-01-02", rating="4")])
    snapshot.update(changes)
    return snapshot


@patch("start.time.sleep", return_value=None)
class AutoTests(unittest.TestCase):
    def read(self, *pages, previous=None):
        page = Mock()
        page.goto.side_effect = lambda url, **kw: setattr(page, "url", url) or Mock(ok=True)
        page.evaluate.side_effect = pages
        return start.read_list(page, OWNER, "book", "collect", set(), previous)

    def test_all_pages_reach_the_report(self, _):
        first = sample(range="1-1 / 2", next=LIST+"?start=1")
        last = sample(range="2-2 / 2", items=[dict(url=BOOK+"subject/23/", title="云上的邮局", date="2024-05-02")])
        rows, total, tail = self.read(first, last)
        self.assertEqual((total, tail), (2, False))
        self.assertEqual(start.build.aggregate(rows, ["book"]), {"book": {2024: 1, 2025: 1}})
        self.assertIn("云上的邮局", start.build.annual(rows, ["book"], [], False))

    def test_no_silent_truncation(self, _):
        for page in [sample(range="1-1 / 2"), sample(count="2"), sample(range="2-2 / 2"),
                     sample(signed=False), sample(blocked=True), sample(mine=PROFILE+"other"),
                     sample(items=[], range=""), sample(next=LIST+"?start=1"),
                     sample(range="1-1 / 2", next="https://example.invalid/?start=1"),
                     sample(range="1-1 / 2", next=LIST+"?start=2")]:
            with self.subTest(page=page), self.assertRaises(start.Stopped):
                self.read(page)
        with self.assertRaises(start.Stopped):
            self.read(sample(range="1-1 / 2", next=LIST+"?start=1"), sample(range="2-2 / 2"))

    def test_empty_or_unverified(self, _):
        self.assertEqual(self.read(sample(items=[], range="0-0 / 0")), ([], 0, False))
        self.assertEqual(self.read(sample(items=[], range="", empty=True)), ([], 0, False))
        self.assertFalse(self.read(sample(range=""))[1])

    def test_latest_page_only_and_status_move(self, _):
        old = {"collect": {"book:12": {"key":"book:12", "stars":1},
                           "book:13": {"key":"book:13"}},
               "wish": {"book:20": {"key":"book:20"}, "book:21": {"key":"book:21"},
                        "book:22": {"key":"book:22"}}}
        # No second page supplied: accessing it would fail the test.
        latest = self.read(sample(range="1-1 / 2", next=LIST+"?start=1"), previous=old["collect"])
        rows = start.merge_recent({"collect": latest}, old)
        self.assertEqual([r["key"] for r in rows], ["book:12","book:13"])
        self.assertEqual(rows[0]["stars"], 4)
        first = sample(range="1-1 / 3", next=LIST+"?start=1",
                       items=[dict(url=BOOK+"subject/22/", title="晴屿", date="2025-04-20")])
        second = sample(range="2-2 / 3", next=LIST+"?start=2")
        pages = {"collect": self.read(first, second, previous=old["collect"]),
                 "wish": ([{"key":"book:20"}], 2, True)}
        rows = start.merge_recent(pages, old)
        self.assertEqual([r["key"] for r in rows], ["book:22","book:12","book:13","book:20","book:21"])
        self.assertIn("book:22", old["wish"])

    def test_unknown_or_inconsistent_tail_stops(self, _):
        previous = {"book:12": {}, "book:13": {}, "book:14": {}}
        for span in ("1-1 / 2", ""):
            page = sample(range=span, next=LIST+"?start=1")
            head = self.read(page, previous=previous)
            with self.assertRaisesRegex(start.Stopped, "完整核对"):
                start.merge_recent({"collect":head}, {"collect":previous})

    def test_local_index_is_per_account_per_medium_and_detects_changes(self, _):
        with TemporaryDirectory() as temp, patch.object(Path, "home", return_value=Path(temp)):
            path = start.index_path(OWNER)
            by_kind = {}
            for n, kind in enumerate(("book", "movie"), 1):
                folder = path.parent.parent/dt.datetime(2025, 1, 1, second=n).strftime("%Y%m%d-%H%M%S")
                folder.mkdir(parents=True)
                row = start.build.normalize(dict(id=str(n), title="纸船", status="wish"), kind)
                by_kind[kind] = [row]
                (folder/"private.html").write_text(start.build.personal([row], [kind], [], False), encoding="utf-8")
                start.remember_report(path, folder, [kind])
            self.assertNotIn(OWNER, path.read_text())
            self.assertNotIn("纸船", path.read_text())
            self.assertEqual(start.previous_rows(path, ["movie","book"]), by_kind)
            self.assertEqual(start.previous_rows(start.index_path("other"), ["movie"]), {})
            (folder/"private.html").write_text("changed")
            with self.assertRaisesRegex(start.Stopped, "完整核对"):
                start.previous_rows(path, ["movie"])

    def test_older_tail_keeps_year_tags_only_in_the_index(self, _):
        with TemporaryDirectory() as temp, patch.object(Path, "home", return_value=Path(temp)):
            path = start.index_path(OWNER)
            folder = path.parent.parent/dt.datetime(2025, 1, 1).strftime("%Y%m%d-%H%M%S")
            folder.mkdir(parents=True)
            old = [start.build.normalize(dict(id=str(n), title="白塔", status="collect"), "book")
                   for n in (12, 13)]
            old[1]["tags"] = ["2024", "科幻"]
            (folder/"private.html").write_text(start.build.personal(old, ["book"], [], False), encoding="utf-8")
            start.remember_report(path, folder, ["book"])
            cached = {r["key"]: r for r in start.previous_rows(path, ["book"])["book"]}
            page = self.read(sample(range="1-1 / 2", next=LIST+"?start=1"), previous=cached)
            merged = start.merge_recent({"collect": page}, {"collect": cached})
            self.assertEqual(merged[1]["tags"], ["科幻"])
            self.assertEqual(merged[1]["indexTags"], ["2024"])

    def test_thumbnail_scope_and_missing_images(self, _):
        valid = "https://img1.doubanio.com/view/photo/s_ratio_poster/public/p42.webp"
        response = Mock(status=200, url=valid)
        response.request.resource_type = "image"
        self.assertTrue(start.cover_response(response))
        for url in [valid+"?secret", valid.replace("io.com", "io.com.invalid"),
                    valid.replace("photo", "avatar"), valid.replace("https:", "http:")]:
            self.assertFalse(start.cover_response(Mock(status=200, request=response.request, url=url)))
        page = Mock()
        page.evaluate.return_value = [[BOOK+"subject/12", valid]]
        for raw in [b"not an image", b"\xff\xd8\xff"+bytes(100*1024)]:
            response.body.return_value = raw
            items = sample()["items"]
            start.read_covers(page, {valid:response}, items)
            self.assertNotIn("thumbnail", items[0])
        response.body.side_effect = RuntimeError("evicted")
        start.read_covers(page, {valid:response}, items)
        self.assertNotIn("thumbnail", items[0])

    def test_profile_only_from_douban(self, _):
        self.assertEqual(start.profile(PROFILE), OWNER)
        for url in [PROFILE.replace("www.", "fake."), PROFILE.replace("https:", "http:"),
                    PROFILE+"other", PROFILE.replace(OWNER, ".."), PROFILE.replace(OWNER, "%2F")]:
            self.assertIsNone(start.profile(url))

    def test_switch_or_expired_login(self, _):
        page = Mock()
        page.url = start.LOGIN
        with self.assertRaises(start.Stopped):
            start.collect(page, ["book"])
        page.evaluate.assert_not_called()
        with patch.object(start, "identify", side_effect=[OWNER, "other"]), \
                patch.object(start, "previous_rows", return_value={}), \
                patch.object(start, "read_list", return_value=([{"key":"movie:1"}], 1, False)), self.assertRaises(start.Stopped):
            start.collect(page, ["movie"])

    def test_failure_never_opens_or_writes(self, _):
        with patch.object(sys, "argv", ["start.py"]), \
                patch.object(start, "from_browser", side_effect=start.Stopped), \
                patch.object(start.build, "save_reports") as save, patch.object(start.webbrowser, "open") as op:
            with self.assertRaises(start.Stopped):
                start.main()
            save.assert_not_called()
            op.assert_not_called()


@unittest.skipUnless(os.environ.get("JOURNAL_BROWSER_TEST") == "1", "optional offline Playwright test")
class BrowserTests(unittest.TestCase):
    def test_double_feature_navigation_and_local_edits(self):
        from playwright.sync_api import sync_playwright

        with TemporaryDirectory() as tmp, sync_playwright() as pw:
            browser = pw.chromium.launch(channel=os.getenv("JOURNAL_TEST_CHANNEL"), headless=True,
                                         chromium_sandbox=True)
            context = browser.new_context()
            context.set_offline(True)
            view = context.new_page()
            view.set_default_timeout(4000)
            rows = [start.build.normalize(dict(title=name, status="wish", tags=[topic]), kind)
                    for topic, book, film in [("城市", "纸上街道", "晚风"), ("航海", "木船", "风帆")]
                    for kind, name in [("book", book), ("movie", film)]]
            path = Path(tmp)/"private.html"
            path.write_text(start.build.personal(rows, ["book", "movie"], [], True), encoding="utf-8")
            view.goto(path.as_uri())
            pair = view.locator(".pair")
            self.assertTrue(pair.is_visible())
            self.assertEqual(pair.locator(".cover img").count(), 2)
            pair.get_by_role("button", name="上一组书影").click()
            self.assertEqual(pair.locator(".book h3").text_content(), "木船")
            view.set_viewport_size(dict(width=320, height=780))
            for kind, label in [("book", "标为已读"), ("movie", "标为已看")]:
                section = pair.locator("article."+kind)
                section.get_by_text(label).click()
                section.get_by_label("我的评分").select_option("4")
                section.get_by_label("随笔").fill("晚风吹过")
                self.assertTrue(view.evaluate("document.documentElement.scrollWidth <= innerWidth"))
                section.get_by_role("button", name="保存").click()
                self.assertIn("★ 4", section.inner_text())
                self.assertEqual(pair.locator(".pair-pager small").text_content(), "02 / 02")
            self.assertEqual(view.locator(".pick h3").all_text_contents(), ["纸上街道", "晚风"])
            pair.get_by_role("button", name="下一组书影").click()
            self.assertEqual(pair.locator(".movie h3").text_content(), "晚风")
            view.reload()
            pair.get_by_role("button", name="下一组书影").click()
            pair.locator(".movie").get_by_text("编辑评价").click()
            self.assertEqual(pair.get_by_label("随笔").input_value(), "晚风吹过")
            pair.get_by_text("撤销本地修改").click()
            self.assertTrue(pair.get_by_text("标为已看").is_visible())
            path.write_text(start.build.personal(rows[:2], ["book", "movie"], [], True), encoding="utf-8")
            view.reload()
            self.assertTrue(pair.is_visible())
            self.assertTrue(pair.locator(".pair-pager").is_hidden())
            path.write_text(start.build.personal(rows[:1], ["book"], [], True), encoding="utf-8")
            view.reload()
            self.assertEqual(view.get_by_text("书影双拼").count(), 0)
            browser.close()

    def test_from_login_to_reports(self):
        from playwright.sync_api import sync_playwright

        address = "https://img3.doubanio.com/view/subject/s/public/s123.jpg"
        visits = []

        def serve(route):
            url = route.request.url
            if url == address:
                return route.fulfill(content_type="image/jpeg", body=thumbnail)
            if url == start.LOGIN:
                return route.fulfill(content_type="text/html", body='<script>setTimeout(()=>location.replace("' + PROFILE + '"), 50)</script>')
            if url == start.MINE:
                return route.fulfill(content_type="text/html", body=f'<a class="lnk-mine" href="{PROFILE}">Mock name</a>')
            if url == PROFILE:
                return route.fulfill(content_type="text/html", body="Mock profile")
            parts = urlsplit(url)
            if parts.hostname not in ("book.douban.com", "movie.douban.com"):
                return route.abort()
            book = parts.hostname == "book.douban.com"
            wish = parts.path.endswith("/wish/")
            second = parse_qs(parts.query)["start"] == ["1"]
            visits.append((book, wish, second))
            header = f'<meta charset="utf-8"><a class="lnk-mine" href="{PROFILE}">Mock name</a>'
            if wish and not book:
                body = '<span class="subject-num">0-0 / 0</span>'
            else:
                number = 3 if wish else 2 if second else 1
                path = f"subject/{number}/"
                link = f'<a href="/{path}?from=list"><em>晴屿笔记 {number}</em></a>'
                details = ('<span class="rating5-t"></span><span class="date">2025-04-15 读过</span>'
                           '<span class="tags">标签: 2022 航海 漫画</span><p class="comment">PrivateReview</p>')
                total = 2 if book and not wish else 1
                pos = 2 if second else 1
                body = f'<span class="subject-num">{pos}-{pos} / {total}</span>'
                if book:
                    picture = f'<div class="pic"><a href="/{path}"><img src="{address}"></a></div>'
                    body += f'<li class="subject-item">{picture}<h2>{link}</h2>{details}</li>'
                else:
                    body += f'<div class="grid-view"><div class="item"><p class="title">{link}</p>{details}</div></div>'
                if total > pos:
                    body += '<span class="next"><a href="?start=1">后页</a></span>'
            route.fulfill(content_type="text/html", body=header+body)

        with TemporaryDirectory() as tmp, sync_playwright() as pw:
            browser = pw.chromium.launch(channel=os.getenv("JOURNAL_TEST_CHANNEL"), headless=True,
                                         chromium_sandbox=True)
            context = browser.new_context(service_workers="block")
            context.set_offline(True)
            context.route("**/*", serve)
            page = context.new_page()
            page.set_content('<body style="background:#326699">')
            thumbnail = page.screenshot(type="jpeg", clip=dict(x=0,y=0,width=80,height=120))
            base = urlsplit(BOOK+f"people/{OWNER}/wish/")
            result = start.visit_list(page, base, 0, OWNER, wish=True, covers_only=True)
            self.assertEqual(set(result["items"][0]), {"url", "thumbnail"})
            output = Path(tmp)/".douban-journal"/dt.datetime(2025, 1, 1).strftime("%Y%m%d-%H%M%S")
            log = io.StringIO()
            with patch.object(sys, "argv", ["start.py"]), patch("start.time.sleep"), \
                    patch.object(Path, "home", return_value=Path(tmp)), \
                    patch.object(start, "from_browser", side_effect=lambda kinds, full: start.collect(page, kinds, full)), \
                    patch.object(start.build, "output_folder", return_value=output), \
                    patch.object(start.webbrowser, "open") as op, redirect_stdout(log):
                output.mkdir(parents=True)
                start.main()
                op.assert_called_once_with((output/"private.html").as_uri())
                self.assertEqual(len(start.previous_rows(start.index_path(OWNER), ["book"])["book"]), 3)
                visits.clear()
                refreshed = start.collect(page, ["book", "movie"])
                self.assertEqual(len(refreshed[0]), 4)
                self.assertEqual(visits, [(True,False,False), (True,True,False),
                                         (False,False,False), (False,True,False)])
                visits.clear()
                start.collect(page, ["book"], full=True)
                self.assertIn((True,False,True), visits)
            self.assertEqual({p.name for p in output.iterdir()}, {"private.html", "annual.html", "summary.html"})
            report = (output/"private.html").read_text(encoding="utf-8")
            rows = json.JSONDecoder().raw_decode(report.split("const data=", 1)[1])[0]["rows"]
            self.assertEqual([r["status"] for r in rows if "cover" in r], ["wish"])
            self.assertNotIn(address, report)
            self.assertNotIn("data:image/jpeg", (output/"annual.html").read_text(encoding="utf-8"))
            self.assertEqual(report.count('"status":"collect"'), 3)
            self.assertEqual(report.count('"status":"wish"'), 1)
            self.assertIn('"tags":["航海","漫画"]', report)
            self.assertIn('"stars":5', report)
            self.assertNotIn("晴屿笔记", log.getvalue())
            self.assertNotIn("晴屿笔记 3", (output/"annual.html").read_text(encoding="utf-8"))
            for secret in (OWNER, "PrivateReview", "Mock name"):
                self.assertNotIn(secret, log.getvalue()+"".join(p.read_text(encoding="utf-8") for p in output.iterdir()))
            context.close()
            preview = browser.new_context()
            preview.set_offline(True)
            view = preview.new_page()
            view.goto((output/"private.html").as_uri())
            image = view.locator(".pick .cover img")
            image.evaluate("img => img.decode()")
            self.assertTrue(image.get_attribute("src").startswith("data:image/jpeg;base64,"))
            image.evaluate("img => { img.src = 'data:image/jpeg;base64,AAAA'; }")
            view.wait_for_selector('.pick img[alt$="设计封面"]', timeout=3000)
            image.evaluate("img => img.decode()")
            self.assertTrue(image.get_attribute("src").startswith("data:image/svg+xml;"))
            self.assertEqual(view.locator("button.topic").count(), 2)
            self.assertEqual(view.locator('select[aria-label="题材"] option').all_text_contents(),
                             ["全部题材", "航海", "漫画"])
            view.locator("button.topic").filter(has_text="漫画").click()
            self.assertIn("漫画", view.locator(".pick p").inner_text())
            view.get_by_role("button", name="作品索引").click()
            view.get_by_label("标签", exact=True).select_option("2022")
            self.assertEqual(view.locator("#library article").count(), 3)
            self.assertIn("2022", view.locator("#library article").first.inner_text())
            view.goto((output/"annual.html").as_uri())
            self.assertEqual(view.locator(".genres .rank span").all_text_contents(), ["航海", "漫画"])
            preview.close()
            browser.close()
