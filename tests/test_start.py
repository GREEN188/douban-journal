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
        snapshots = iter(pages)
        page.evaluate.side_effect = lambda script, *args: [] if script == start.THUMBNAILS else next(snapshots)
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

    def test_incremental_keeps_runtime_and_removes_listed_candidates(self, _):
        def movie(title, **fields):
            return start.build.normalize(dict(title=title) | fields, "movie", not fields.get("status"))

        previous = [movie("海岛", id="1", status="wish", minutes=89, runtimeSource="https://example.org/a",
                          usRating="pg", usRatingSource="https://example.org/film"),
                    movie("夏夜"), movie("冬夜", work="winter"), movie("落叶")]
        done = movie("海岛", id="1", status="collect")
        previous[0]["cover"] = "data:image/jpeg;base64,AABB"
        wishes = [movie("夏夜", id="2", status="wish"), movie("冬季", id="3", status="wish", work="winter")]
        with patch.object(start, "login", return_value=OWNER), patch.object(start, "identify", return_value=OWNER), \
                patch.object(start, "previous_rows", return_value={"movie":previous}), \
                patch.object(start, "read_list", side_effect=[([done], 1, False), (wishes, 2, False)]):
            rows = start.collect(None, ["movie"])[0]
        self.assertEqual([r["title"] for r in rows], ["海岛", "夏夜", "冬季", "落叶"])
        self.assertEqual(rows[0]["minutes"], 89)
        self.assertEqual(rows[0]["cover"], previous[0]["cover"])
        self.assertEqual(rows[0]["runtimeSource"], "https://example.org/a")
        self.assertEqual(rows[0]["usRating"], "PG")
        self.assertEqual(rows[0]["usRatingSource"], "https://example.org/film")
        self.assertNotIn("usRating", movie("山丘", rating=5, usRating="TV-G"))
        self.assertNotIn("usRatingSource", movie("水塘", usRating="G", usRatingSource="javascript:alert()"))

    def test_joint_update_keeps_editorial_pool_but_refreshes_the_spread(self, _):
        rows = start.build.demo()
        curated = start.build.demo_pairs(rows)
        kinds = ["book", "movie"]
        rows = [r for r in rows if r["kind"] in kinds]
        with TemporaryDirectory() as temp, patch.object(Path, "home", return_value=Path(temp)):
            path = start.index_path(OWNER)
            folder = path.parent.parent/dt.datetime(2025, 1, 1).strftime("%Y%m%d-%H%M%S")
            folder.mkdir(parents=True)
            report = start.build.personal(rows, kinds, [], False, pairs=curated)
            (folder/"private.html").write_text(report, encoding="utf-8")
            start.remember_report(path, folder, kinds)

            def refresh():
                def page(_page, _owner, kind, status, *_args, **_options):
                    items = [r.copy() for r in rows if r["kind"] == kind and r["status"] == status]
                    return items, len(items), False

                with patch.object(start, "login", return_value=OWNER), patch.object(start, "identify", return_value=OWNER), \
                        patch.object(start, "read_list", side_effect=page):
                    return start.collect(None, kinds)[-1]

            self.assertEqual(refresh()["edition"], 0)
            film = next(r for r in rows if r["key"] == curated[0]["movie"])
            film.update(status="collect", stars=3, date="2026-02-01")
            editorial = refresh()
            self.assertEqual(editorial["edition"], 1)
            self.assertEqual(len(editorial["curated"]), len(curated))
            updated = start.build.personal(rows, kinds, [], False, pairs=editorial["curated"], previous=editorial)
            data = json.JSONDecoder().raw_decode(updated.split("const data=", 1)[1])[0]
            self.assertEqual(len(data["pairs"]), 8)
            self.assertNotIn(film["key"], [p["movie"] for p in data["pairs"]])
            other = {}
            start.previous_rows(start.index_path("other"), kinds, editorial=other)
            self.assertFalse(other)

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
    def test_wall_groups_chronologically_and_exports_one_medium_offline(self):
        import zipfile
        from playwright.sync_api import sync_playwright, expect

        base = dict(kind="book", title="飞行手册", date="2025-09", status="collect", tags=["虚构"], stars=5)
        rows = [base, dict(base, title="云海", date="2025-01-06", cover="data:image/jpeg;base64,AAAA"),
                dict(base, title="未读", status="wish"), dict(base, title="旧日", date="2024", tags=[])]
        rows.extend(dict(base, title="动画"+str(i), kind="movie", stars=None) for i in range(31))
        with TemporaryDirectory() as tmp, sync_playwright() as pw:
            browser = pw.chromium.launch(channel=os.getenv("JOURNAL_TEST_CHANNEL"), headless=True,
                                         chromium_sandbox=True)
            view = browser.new_page(viewport={"width":390,"height":820})
            view.context.set_offline(True)
            view.set_default_timeout(5000)
            errors = []
            view.on("pageerror", lambda err: errors.append(str(err)))
            path = Path(tmp)/"annual.html"
            path.write_text(start.build.annual(rows, ["book","movie"], [], True), encoding="utf-8")
            view.goto(path.as_uri())

            def click(label):
                view.get_by_role("button", name=label, exact=True).click()

            proof = view.locator(".proof-area")
            entries = view.locator(".wall-name")
            expect(proof).to_contain_text("仅统计数字")
            click("年度封面墙")
            expect(view.locator(".wall-editions button")).to_have_text(["封面目录", "单作特写", "书影月历"])
            expect(view.locator(".swatches")).to_be_hidden()
            expect(entries).to_have_count(2)
            expect(entries.first).to_contain_text("云海")
            expect(view.locator(".wall-panel")).to_contain_text("加载失败 1")
            self.assertFalse(view.get_by_label("标记日期", exact=True).is_checked())
            view.get_by_label("仅看缺图").check()
            with view.expect_file_chooser() as chooser:
                view.locator(".wall-list .cover-edit").first.click()
            chooser.value.set_files(dict(name="art.png", mimeType="image/png",
                                         buffer=view.screenshot(clip=dict(x=0,y=0,width=60,height=90))))
            expect(entries).to_have_count(1)
            expect(view.locator(".wall-panel")).to_contain_text("手动补图 1")
            view.get_by_label("仅看缺图").uncheck()
            view.get_by_label("年度关键词").select_option("")
            click("观影墙")
            expect(entries).to_have_count(31)
            expect(proof).to_contain_text("共 2 页")
            entries.last.click()
            expect(view.locator(".pages [aria-pressed=true]")).to_contain_text("17–31")
            click("朋友圈 1:1")
            with view.expect_download() as download:
                click("下载整套 ZIP")
            with zipfile.ZipFile(download.value.path()) as archive:
                self.assertEqual(archive.namelist(), ["01.png","02.png"])
                for name in archive.namelist():
                    self.assertEqual(archive.read(name)[16:24], (1620).to_bytes(4,"big")*2)
            click("全年长图")
            expect(proof).to_contain_text("共 1 页")
            click("单作特写")
            feature = view.get_by_label("特写作品", exact=True)
            feature.select_option(index=4)
            expect(feature).to_have_value(feature.locator("option").nth(4).get_attribute("value"))
            click("书影月历")
            click("书影合刊")
            expect(entries).to_have_count(33)
            click("朋友圈 1:1")
            expect(proof).to_contain_text("共 3 页")
            entries.last.click()
            expect(view.locator(".pages [aria-pressed=true]")).to_contain_text("03")
            click("封面目录")
            expect(entries).to_have_count(2)
            expect(view.get_by_role("button", name="书影合刊")).to_be_hidden()
            self.assertLessEqual(view.evaluate("document.documentElement.scrollWidth"), 390)
            view.get_by_label("报告年份").select_option("2024")
            expect(entries).to_have_count(1)
            expect(entries.first).to_contain_text("旧日")
            expect(view.get_by_label("年度关键词")).to_be_disabled()
            click("制作分享海报")
            expect(proof).to_contain_text("仅统计数字")
            self.assertEqual(errors, [])
            browser.close()

    def test_annual_lists_are_independent_and_cover_edits_are_local(self):
        from playwright.sync_api import sync_playwright, expect

        kinds = ["book", "movie"]
        rows = [dict(kind=k, title=k+chr(65+i), status="collect", date="2025-02-01",
                     tags=["科幻"], stars=4) for k in kinds for i in range(11)]
        with TemporaryDirectory() as tmp, sync_playwright() as pw:
            browser = pw.chromium.launch(channel=os.getenv("JOURNAL_TEST_CHANNEL"), headless=True,
                                         chromium_sandbox=True)
            view = browser.new_page(viewport={"width":931, "height":788})
            view.context.set_offline(True)
            view.set_default_timeout(4500)
            errors = []
            view.on("pageerror", lambda err: errors.append(str(err)))
            path = Path(tmp)/"annual.html"
            path.write_text(start.build.annual(rows, kinds, [], True), encoding="utf-8")
            view.goto(path.as_uri())

            def click(label):
                view.get_by_role("button", name=label, exact=True).click()

            click("年度评选")
            click("文艺年鉴")
            canvas = view.locator("canvas.ticket")
            for ratio in ("朋友圈 1:1", "小红书 3:4"):
                click(ratio)
                expect(canvas).to_be_visible()
                # With the monthly chart on, sample the top, middle and bottom beside each count.
                for x, rgb in ((100, (199,223,236)), (600, (212,227,202))):
                    samples = canvas.evaluate("""(c,x)=>[.20,.34,.48].map(f=>
                        Array.from(c.getContext('2d').getImageData(x,c.height*f,1,1).data))""", x)
                    for pixel in samples:
                        self.assertTrue(all(abs(a-b)<10 for a,b in zip(pixel,rgb)), pixel)
            click("年度画刊")
            self.assertEqual(view.locator(".swatch").count(), 13)
            for color in ("彩铅浅格", "彩铅海湾", "彩铅杏橙"):
                click(color)
                self.assertTrue(view.locator(".ticket").evaluate("""canvas=>{
                    const data=canvas.getContext('2d').getImageData(0,0,40,40).data;
                    return [0,1,2].some(channel=>new Set(data.filter((_,i)=>i%4===channel)).size>35);
                }"""))
            for medium in ("图书", "影视"):
                click(medium)
                click("年度十佳")
                for i in range(10):
                    view.locator(".nominee:enabled").first.click()
                self.assertEqual(view.locator(".nominee:enabled").count(), 0)
                click("分类最爱")
                view.get_by_label("奖项名称").fill("同名奖")
                view.locator(".nominee:enabled").first.click()
                self.assertEqual(view.locator(".nominee:enabled").count(), 0)
            self.assertEqual(view.locator(".pages button").count(), 5)
            click("图书年度十佳 01–10")
            self.assertEqual(view.locator(".ballot-row").count(), 10)
            self.assertIn("bookA", view.locator(".ballot").inner_text())
            click("下一页")
            self.assertEqual(view.locator(".pages [aria-pressed=true]").inner_text(), "图书分类最爱 01")
            self.assertEqual(view.locator(".ballot-row").count(), 1)
            with view.expect_file_chooser() as picker:
                view.locator(".ballot .cover-edit").click()
            picker.value.set_files(dict(name="test.png", mimeType="image/png",
                                        buffer=view.screenshot(clip=dict(x=0,y=0,width=80,height=120))))
            expect(view.locator(".proof-area")).to_contain_text("2 张封面、20 张设计封面")
            click("上一页")
            click("移除第 1 名")
            self.assertIn("图书年度精选", view.locator(".pages").inner_text())
            self.assertIn("影视年度十佳", view.locator(".pages").inner_text())
            view.once("dialog", lambda dialog: dialog.accept())
            view.get_by_label("图书", exact=True).uncheck()
            expect(view.locator(".pages button")).to_have_count(3)
            self.assertNotIn("book", view.locator(".ballot").inner_text())
            self.assertIn("movieA", view.locator(".ballot").inner_text())
            for width in (320, 390, 931):
                view.set_viewport_size(dict(width=width, height=800))
                self.assertLessEqual(view.evaluate("document.documentElement.scrollWidth"), width)
                self.assertTrue(view.locator(".swatch").evaluate_all(
                    "buttons=>buttons.every(b=>b.offsetHeight<=44&&b.scrollWidth<=b.clientWidth)"))
            view.reload()
            click("年度评选")
            self.assertEqual(view.locator(".ballot-row").count(), 0)
            self.assertEqual(errors, [])
            browser.close()

    def test_themes_and_ten_per_sheet_offline(self):
        import zipfile
        from playwright.sync_api import sync_playwright, expect

        kinds = ["book", "movie"]
        with TemporaryDirectory() as tmp, sync_playwright() as pw:
            browser = pw.chromium.launch(channel=os.getenv("JOURNAL_TEST_CHANNEL"), headless=True,
                                         chromium_sandbox=True)
            view = browser.new_page()
            view.context.set_offline(True)
            view.set_default_timeout(5000)
            errors = []
            view.on("pageerror", lambda err: errors.append(str(err)))
            cover = view.evaluate("""() => {
                const c=document.createElement('canvas');c.width=120;c.height=180;
                c.getContext('2d').fillRect(0,0,120,180);
                return c.toDataURL();
            }""")
            rows = [start.build.normalize(dict(title=k+chr(65+i), status="collect", date="2025"), k)
                    for k in kinds for i in range(10)]
            for r in rows:
                r["cover"] = cover
            home = Path(tmp)/"private.html"
            home.write_text(start.build.personal(rows, kinds, [], True), encoding="utf-8")
            home.with_name("annual.html").write_text(start.build.annual(rows, kinds, [], True), encoding="utf-8")
            view.goto(home.as_uri())
            theme = view.get_by_label("手账配色")
            expect(theme).to_have_value("lime")
            for value in ("petal","sky","island","latte","lime"):
                theme.select_option(value)
                expect(view.locator("html")).to_have_attribute("data-theme", value)
            theme.select_option(label="晴日小岛")
            view.reload()
            expect(theme).to_have_value("island")
            expect(view.locator("body")).to_have_css("background-color", "rgb(254, 250, 238)")
            view.get_by_text("年度报告", exact=True).click()
            expect(theme).to_have_value("island")
            theme.select_option(label="海盐拿铁")
            view.get_by_text("手账总览", exact=True).click()
            expect(theme).to_have_value("latte")
            expect(view.locator("body")).to_have_css("background-color", "rgb(255, 253, 248)")
            theme.select_option("sky")
            view.get_by_text("年度报告", exact=True).click()
            def click(label):
                view.get_by_role("button", name=label, exact=True).click()
            pages = view.locator(".pages button")
            click("年度评选")
            for media in ("图书","影视"):
                click(media)
                for _ in range(10):
                    view.locator(".nominee:enabled").first.click()
            expect(pages).to_have_count(3)
            click("手账拼贴")
            expect(pages).to_have_count(3)
            click("影视年度十佳 01–10")
            click("春日画刊")
            selected = view.locator(".pages [aria-pressed=true]")
            expect(selected).to_have_text("影视年度十佳 01–10")
            click("上移第 3 名")
            expect(view.locator(".ballot-name").nth(1)).to_contain_text("movieC")
            canvas = view.locator("canvas.ticket")
            for name in ("春日画刊", "文艺年鉴", "手账拼贴", "年度画刊"):
                click(name)
                if name in ("手账拼贴", "年度画刊"):
                    for label, rgb in (("青柠蜜桃", (197,217,148)), ("花信奶黄", (235,163,175)),
                                       ("薄荷晴空", (155,191,219)), ("晴日小岛", (198,234,248)),
                                       ("海盐拿铁", (238,223,201))):
                        click(label)
                        expect(view.locator(".swatch[aria-pressed=true]")).to_have_text(label)
                        expect(canvas).to_be_visible()
                        pixel = canvas.evaluate("c=>Array.from(c.getContext('2d').getImageData(5,5,1,1).data)")
                        self.assertTrue(all(abs(a-b)<15 for a,b in zip(pixel,rgb)))
                    expect(theme).to_have_value("sky")
                else:
                    expect(view.locator(".swatches")).to_be_hidden()
                expect(pages).to_have_count(3)
                expect(selected).to_have_text("影视年度十佳 01–10")
                expect(view.locator(".ballot-name").nth(1)).to_contain_text("movieC")
                for ratio, height in (("小红书 3:4",1440), ("朋友圈 1:1",1080)):
                    click(ratio)
                    expect(canvas).to_be_visible()
                    # Allow for the paper grain on black covers, but exclude colored frames.
                    widths = canvas.evaluate("""c=>{
                        const ctx=c.getContext("2d");
                        return [.38,.63,.8].map(f=>{
                            const p=ctx.getImageData(0,c.height*f,c.width,1).data;
                            const runs=[];let n=0;
                            for(let i=0;i<p.length;i+=4){
                                if(Math.max(p[i],p[i+1],p[i+2])<40)n++;else if(n){runs.push(n);n=0}
                            }
                            return runs;
                        });
                    }""")
                    self.assertEqual(list(map(len,widths)), [2,4,4])
                    self.assertGreater(min(widths[0]), 1.45 * max(widths[1]+widths[2]))
                    with view.expect_download() as archive:
                        click("下载整套 ZIP")
                    with zipfile.ZipFile(archive.value.path()) as pngs:
                        self.assertEqual(pngs.namelist(), ["01.png","02.png","03.png"])
                        self.assertEqual(int.from_bytes(pngs.read("03.png")[20:24],"big"), height)
                        with view.expect_download() as png:
                            click("下载 PNG")
                        self.assertEqual(png.value.path().read_bytes(), pngs.read("03.png"))
            click("图书年度十佳 01–10")
            click("移除第 1 名")
            expect(selected).to_have_text("图书年度精选 01–09")
            click("分类最爱")
            view.get_by_label("奖项名称").fill("年度新发现")
            view.locator(".nominee:enabled").first.click()
            click("年度画刊")
            expect(selected).to_have_text("图书分类最爱 01")
            click("文艺年鉴")
            expect(selected).to_have_text("图书分类最爱 01")
            for width in (320,390,740,930):
                view.set_viewport_size(dict(width=width,height=820))
                self.assertLessEqual(view.evaluate("document.documentElement.scrollWidth"),width)
            self.assertEqual(errors, [])
            browser.close()

    def test_annual_ballot_pages_and_png_archive(self):
        import zipfile
        from playwright.sync_api import sync_playwright

        rows = [start.build.normalize(dict(title="云朵"+chr(65+i), rating=3, date="2024-05-01",
                                            tags=["动画" if i%2 else "科幻"], status="collect"), "movie")
                for i in range(11)]
        rows.append(dict(rows[0], date="2023", title="旧作"))
        rows.append(dict(rows[0], status="wish", title="未完成"))
        with TemporaryDirectory() as tmp, sync_playwright() as pw:
            browser = pw.chromium.launch(channel=os.getenv("JOURNAL_TEST_CHANNEL"), headless=True,
                                         chromium_sandbox=True)
            view = browser.new_page()
            view.context.set_offline(True)
            view.set_default_timeout(4500)
            errors = []
            view.on("pageerror", lambda err: errors.append(str(err)))
            dest = Path(tmp)/"annual.html"
            dest.write_text(start.build.annual(rows, ["movie"], [], True), encoding="utf-8")
            view.goto(dest.as_uri())

            def click(name):
                view.get_by_role("button", name=name, exact=True).click()

            click("年度评选")
            click("手账拼贴")
            self.assertEqual(view.locator(".pages button").count(), 1)
            self.assertEqual(view.locator(".nominee").count(), 11)
            for i in range(10):
                view.locator(".nominee:enabled").first.click()
            self.assertEqual(view.locator(".nominee:enabled").count(), 0)
            self.assertEqual(view.locator(".pages button").count(), 2)
            click("上移第 6 名")
            self.assertIn("云朵F", view.locator(".ballot-row").nth(4).inner_text())
            click("分类最爱")
            click("动画片")
            self.assertEqual(view.locator(".nominee").count(), 5)
            self.assertEqual(view.get_by_label("奖项名称").input_value(), "我最喜欢的动画片")
            view.locator(".nominee").first.click()
            self.assertEqual(view.locator(".nominee:enabled").count(), 0)
            click("科幻片")
            for i in range(4):
                view.get_by_label("奖项名称").fill("特别奖"+str(i))
                view.locator(".nominee").nth(i).click()
            click("朋友圈 1:1")
            click("预览整套")
            self.assertEqual(view.locator(".pages button").count(), 4)
            with view.expect_download() as download:
                click("下载整套 ZIP")
            with zipfile.ZipFile(download.value.path()) as archive:
                self.assertEqual(archive.namelist(), [f"{i:02}.png" for i in range(1,5)])
                self.assertIsNone(archive.testzip())
                for name in archive.namelist():
                    self.assertEqual(archive.read(name)[16:24], (1080).to_bytes(4,"big")*2)
            for year, pages in (("2023",1), ("2024",4)):
                view.get_by_label("报告年份").select_option(year)
                self.assertEqual(view.locator(".pages button").count(), pages)
            click("移除第 1 名")
            self.assertIn("年度精选", view.locator(".pages").inner_text())
            view.once("dialog", lambda dialog: dialog.accept())
            click("仅数字")
            self.assertEqual(view.locator(".ballot-row").count(), 0)
            self.assertEqual(view.locator(".pages button").count(), 1)
            self.assertEqual(view.locator(".nominee:enabled").count(), 11)
            click("单张海报")
            self.assertIn("仅统计数字", view.locator(".proof-area").inner_text())
            self.assertEqual(errors, [])
            browser.close()

    def test_annual_prints_are_opt_in_offline_and_scoped(self):
        from playwright.sync_api import sync_playwright

        kinds = list(start.build.KINDS)
        rows = [start.build.normalize(dict(title="纸船"+chr(65+i), rating=5 if i < 6 else 3,
                                           date="2025-04-01", tags=["虚构"], status="collect"), kinds[i % 3])
                for i in range(7)]
        rows.append(dict(rows[0], date="2024", title="去年的纸船", stars=4))
        with TemporaryDirectory() as tmp, sync_playwright() as pw:
            browser = pw.chromium.launch(channel=os.getenv("JOURNAL_TEST_CHANNEL"), headless=True,
                                         chromium_sandbox=True)
            view = browser.new_page()
            view.context.set_offline(True)
            view.set_default_timeout(5000)
            rows[0]["cover"] = view.evaluate("""() => {
                const c=document.createElement('canvas');
                const ctx=c.getContext('2d');ctx.fillStyle='#f000be';ctx.fillRect(0,0,300,150);
                return c.toDataURL();
            }""")
            rows[1]["cover"] = "https://example.invalid/private.jpg"
            rows[2]["cover"] = "data:image/jpeg;base64,AAAA"
            page = start.build.annual(rows, kinds, [], False)
            self.assertNotIn(rows[1]["cover"], page)
            path = Path(tmp)/"annual.html"
            path.write_text(page, encoding="utf-8")
            errors = []
            view.on("pageerror", lambda err: errors.append(str(err)))
            view.add_init_script("""{
                const proto=CanvasRenderingContext2D.prototype, write=proto.fillText;
                window.printed=[];
                proto.fillText=function(text,...args){
                    window.printed.push(String(text));return write.call(this,text,...args);
                };
            }""")
            view.goto(path.as_uri())
            canvas = view.locator("canvas.ticket")
            def click(name):
                view.get_by_role("button", name=name, exact=True).click()
                view.wait_for_selector(".export-bar button:enabled")
            def art_present():
                return canvas.evaluate("""c => {
                    const ctx=c.getContext('2d'),p=ctx.getImageData(0,0,c.width,c.height).data;
                    for(let i=0;i<p.length;i+=40)if(p[i]>220&&p[i+1]<20&&p[i+2]>165)return true;
                    return false;
                }""")
            self.assertEqual(view.locator(".strip-art").count(), 1)
            click("下一项图书")
            self.assertIn("纸船D", view.locator(".strip.book").inner_text())
            click("制作分享海报")
            initial = view.evaluate("printed.splice(0)")
            self.assertFalse(any("纸船" in s for s in initial))
            self.assertFalse(art_present())
            click("精选五星")
            self.assertTrue(art_present())
            self.assertIn("纸船A", view.evaluate("printed.splice(0)"))
            self.assertIn("6 个作品名、1 张封面、5 张设计封面", view.locator(".studio").inner_text())
            click("仅数字")
            self.assertEqual(view.evaluate("printed.splice(0)"), initial)
            self.assertFalse(art_present())
            click("精选五星")
            click("朋友圈 1:1")
            for name in ("彩铅浅格", "手绘蓝绿", "水绿蓝", "青柠蜜桃", "花信奶黄", "薄荷晴空",
                         "晴日小岛", "海盐拿铁", "蓝瓷深绿"):
                click(name)
                self.assertTrue(art_present())
                self.assertEqual(canvas.evaluate("c=>[c.width,c.height]"), [1080,1080])
                self.assertEqual(view.locator(".swatch[aria-pressed=true]").inner_text(), name)
            click("年度画刊")
            self.assertTrue(art_present())
            self.assertEqual(canvas.evaluate("c=>[c.width,c.height]"), [1080,1080])
            for width in (320,390,720,1280):
                view.set_viewport_size(dict(width=width, height=800))
                self.assertLessEqual(view.evaluate("document.documentElement.scrollWidth"), width)
            view.get_by_label("图书", exact=True).uncheck()
            view.wait_for_selector(".export-bar button:enabled")
            self.assertFalse(art_present())
            self.assertIn("4 个作品名", view.locator(".studio").inner_text())
            click("经典票根")
            self.assertEqual(canvas.evaluate("c=>c.height"), 1440)
            for label, rgb in (("晴日小岛", [159,213,238]), ("海盐拿铁", [209,173,141])):
                click(label)
                self.assertEqual(canvas.evaluate("c=>Array.from(c.getContext('2d').getImageData(5,5,1,1).data)"), rgb+[255])
            click("杏桃粉")
            click("手账拼贴")
            self.assertEqual(view.locator(".swatch[aria-pressed=true]").inner_text(), "蓝瓷深绿")
            click("经典票根")
            self.assertEqual(view.locator(".swatch[aria-pressed=true]").inner_text(), "杏桃粉")
            view.get_by_label("报告年份").select_option("2024")
            self.assertTrue(view.get_by_role("button", name="精选五星").is_disabled())
            self.assertIn("仅统计数字", view.locator(".studio").inner_text())
            self.assertEqual(errors, [])
            browser.close()

    def test_five_star_anchors_are_not_recommended_again(self):
        from playwright.sync_api import sync_playwright

        rows = start.build.demo()
        pairs = start.build.demo_pairs(rows)
        for i, (kind, rating) in enumerate([("book", 5), ("movie", 5), ("movie", 3)]):
            r = start.build.normalize(dict(title="归途"+chr(65+i), status="collect", rating=rating,
                                           date="2025-10-01", hasReview=True), kind)
            rows.append(r)
            pairs.append(dict(pairs[i+1], **{kind:r["key"]}))
        newer = start.build.normalize(dict(title="新岸", status="collect", rating=5, date="2026-01-01"), "book")
        rows.append(newer)
        pairs.append(dict(pairs[1], book=newer["key"]))
        with TemporaryDirectory() as tmp, sync_playwright() as pw:
            browser = pw.chromium.launch(channel=os.getenv("JOURNAL_TEST_CHANNEL"), headless=True,
                                         chromium_sandbox=True)
            view = browser.new_page()
            view.context.set_offline(True)
            view.set_default_timeout(4000)
            path = Path(tmp)/"private.html"
            path.write_text(start.build.personal(rows, list(start.build.KINDS), [], False, pairs=pairs), encoding="utf-8")
            view.goto(path.as_uri())
            stage = view.locator(".dt-stage")
            tabs = view.locator(".dt-nav button")
            for i, direction in [(1,"从五星书到新电影"), (2,"从五星电影到新书")]:
                tabs.nth(i).click()
                self.assertIn(direction, stage.inner_text())
                self.assertIn("写过评价", stage.inner_text())
                self.assertEqual(stage.locator(".mark").count(), 1)
            view.get_by_text("双拼筛选").click()
            status = view.get_by_label("双拼作品状态")
            status.select_option("全部未看未读")
            self.assertEqual(stage.locator(".mark").count(), 2)
            status.select_option("五星旧爱带新作")
            self.assertEqual(view.locator(".dt-nav button:enabled").count(), 2)
            tabs.nth(1).click()
            self.assertIn("归途A", stage.inner_text())
            stage.get_by_text("换个搭配").click()
            self.assertIn("新岸", stage.inner_text())
            stage.locator(".book").get_by_text("编辑评价").click()
            stage.get_by_label("随笔", exact=True).fill("只在本地")
            stage.get_by_text("保存", exact=True).click()
            view.reload()
            tabs.nth(1).click()
            self.assertIn("新岸", stage.inner_text())
            self.assertNotIn("只在本地", stage.inner_text())
            view.get_by_text("双拼筛选").click()
            status.select_option("五星旧爱带新作")
            tabs.nth(2).click()
            stage.locator(".movie").get_by_text("编辑评价").click()
            stage.get_by_label("我的评分").select_option("3")
            stage.get_by_text("保存", exact=True).click()
            view.reload()
            view.get_by_text("双拼筛选").click()
            status.select_option("五星旧爱带新作")
            self.assertEqual(view.locator(".dt-nav button:enabled").count(), 1)
            status.select_option("全部状态")
            for i in (2,3):
                tabs.nth(i).click()
                self.assertNotIn("归途", stage.inner_text())
                self.assertTrue(stage.get_by_text("换个搭配").is_disabled())
            browser.close()

    def test_new_ratings_override_old_order_and_finished_alternatives(self):
        from playwright.sync_api import sync_playwright

        def work(title, topic, kind="movie", **extra):
            return start.build.normalize(dict(title=title, tags=[topic], status="wish") | extra, kind)

        seen = work("昨日来信", "航海", status="collect", rating=3, date="2026-02-01")
        liked = work("雨港", "城市", status="collect", rating=5, date="2026-01-31")
        first = dict(work("晚灯", "航海", reason="远航"), pickOrder=1)
        second = dict(work("长街", "城市", reason="归途"), pickOrder=2)
        book = work("潮水", "航海", "book")
        rows = [seen, liked, first, second, book]
        pairs = [dict(book=book["key"], movie=r["key"], relation="灵魂共振", title=r["title"],
                      theme="远行", note="潮声", question="归期？") for r in (seen, first, second)]
        weights = start.build.recent_weights(rows)
        self.assertNotIn(first["key"], weights)
        self.assertGreater(weights[second["key"]], 0)
        link = dict(key=seen["key"], stars=3, edition=2)
        first["focusFor"] = link
        self.assertGreater(start.build.recent_weights(rows, 2)[first["key"]], 0)
        self.assertNotIn(first["key"], start.build.recent_weights(rows, 3))
        with TemporaryDirectory() as tmp, sync_playwright() as pw:
            browser = pw.chromium.launch(channel=os.getenv("JOURNAL_TEST_CHANNEL"), headless=True,
                                         chromium_sandbox=True)
            view = browser.new_page()
            view.context.set_offline(True)
            view.set_default_timeout(4000)
            path = Path(tmp)/"private.html"
            path.write_text(start.build.personal(rows, ["book","movie"], [], False, pairs=pairs), encoding="utf-8")
            view.goto(path.as_uri())
            self.assertEqual(view.locator(".pick-list.movie .pick h3").first.text_content(), second["title"])
            view.get_by_text("锁定图书").click()
            for _ in range(3):
                view.get_by_text("换电影", exact=True).click()
                self.assertNotIn(seen["title"], view.locator(".dt-stage").inner_text())
            second["status"] = "collect"
            second["stars"] = 3
            path.write_text(start.build.personal(rows, ["book","movie"], [], False, pairs=pairs), encoding="utf-8")
            view.reload()
            self.assertEqual(view.locator(".pick-list.movie .pick h3").text_content(), first["title"])
            self.assertEqual(view.locator(".dt-stage .movie h3").text_content(), first["title"])
            browser.close()

    def test_curated_reason_and_series_survive_filters_marks_and_undo(self):
        from playwright.sync_api import sync_playwright

        def book(title, **kw):
            return start.build.normalize(dict(title=title, tags=["推理"], status="wish") | kw, "book")

        note = "从《纸城》里那扇窗出发，这次留意谁拿着钥匙。"
        rows = [book("纸城", status="collect", rating=5), book("风铃"),
                book("旧城 第二卷", tags=["漫画"]), book("旧城 第一卷", reason=note, tags=["建筑"]),
                book("沿岸 1", status="do"), book("沿岸 2"),
                start.build.normalize(dict(title="旧城 3", reason="终篇"), "book", True)]
        with TemporaryDirectory() as tmp, sync_playwright() as pw:
            browser = pw.chromium.launch(channel=os.getenv("JOURNAL_TEST_CHANNEL"), headless=True,
                                         chromium_sandbox=True)
            view = browser.new_page()
            view.context.set_offline(True)
            view.set_default_timeout(3500)
            path = Path(tmp)/"private.html"
            path.write_text(start.build.personal(rows, ["book"], [], True), encoding="utf-8")
            view.goto(path.as_uri())
            view.get_by_role("button", name="筛选", exact=True).click()
            self.assertEqual(view.locator(".pick p").first.inner_text(), note)
            view.get_by_label("图书题材").select_option("漫画")
            self.assertEqual(view.locator(".pick").count(), 0)
            view.get_by_text("清除筛选").click()
            view.get_by_label("图书来源").select_option("outside")
            self.assertEqual(view.locator(".pick").count(), 0)
            view.get_by_text("清除筛选").click()
            view.get_by_text("只看一本", exact=True).click()
            self.assertEqual(view.locator(".pick h3").all_text_contents(), ["旧城 第一卷"])
            view.get_by_text("展开更多", exact=True).click()
            self.assertEqual(view.locator(".pick h3").all_text_contents(), ["旧城 第一卷", "风铃"])
            view.locator(".pick").first.get_by_text("标为已读").click()
            view.locator(".pick").first.get_by_text("保存", exact=True).click()
            view.reload()
            self.assertEqual(view.locator(".pick h3").inner_text(), "风铃")
            view.get_by_text("书影记录与备份").click()
            view.locator(".section").filter(has_text="下载备份").get_by_text("编辑评价").click()
            view.get_by_text("撤销本地修改").click()
            self.assertEqual(view.locator(".pick p").first.inner_text(), note)
            browser.close()

    def test_tonight_fits_one_row_with_filters_and_retains_the_active_work(self):
        from playwright.sync_api import sync_playwright

        rows = [start.build.normalize(dict(title=name, status="wish", tags=["动画","喜剧"],
                     reason="从窗边看出去，留意画面里有哪些变化。"), k)
                for k in start.build.KINDS for name in ("流云", "平原", "海港", "山谷", "晨光", "湖畔")]
        with TemporaryDirectory() as tmp, sync_playwright() as pw:
            browser = pw.chromium.launch(channel=os.getenv("JOURNAL_TEST_CHANNEL"), headless=True,
                                         chromium_sandbox=True)
            view = browser.new_page(viewport={"width":931,"height":720})
            view.context.set_offline(True)
            view.set_default_timeout(3500)
            path = Path(tmp)/"private.html"
            path.write_text(start.build.personal(rows, list(start.build.KINDS), [], True), encoding="utf-8")
            view.goto(path.as_uri())
            section = view.locator(".tonight")
            section.get_by_role("button", name="筛选").click()
            films = section.locator(".pick-list.movie")
            covers = films.locator(".mat")
            titles = films.locator("h3")
            first = titles.all_text_contents()
            self.assertEqual(len(first), 3)
            self.assertLessEqual(section.bounding_box()["height"], 720)
            section.get_by_role("button", name="换一组").click()
            other = titles.all_text_contents()
            self.assertFalse(set(first) & set(other))
            for w in (320, 390, 768, 931, 1230):
                view.set_viewport_size(dict(width=w, height=720))
                section.evaluate("s=>s.scrollIntoView()")
                rects = [c.bounding_box() for c in covers.all()]
                self.assertTrue(all(r["y"] == rects[0]["y"] for r in rects))
                self.assertTrue(all(t.bounding_box()["y"] < 700 for t in titles.all()))
                self.assertTrue(view.evaluate("document.documentElement.scrollWidth <= innerWidth"))
            view.set_viewport_size(dict(width=390, height=780))
            films.locator(".inspect").last.click()
            self.assertTrue(films.locator(".pick").last.locator("p").is_visible())
            self.assertEqual(films.locator(".mark:visible").count(), 1)
            for name in ("音乐", "图书", "电影"):
                section.get_by_role("button", name=name, exact=True).click()
            self.assertEqual(titles.all_text_contents(), other)
            self.assertTrue(films.locator(".pick-controls").is_visible())
            films.get_by_text("只看一部").click()
            self.assertEqual(titles.all_text_contents(), [other[-1]])
            browser.close()

    def test_independent_filters_backup_and_years(self):
        from playwright.sync_api import sync_playwright

        def item(title, kind="book", *, outside=False, **extra):
            return start.build.normalize(dict(title=title, status="wish", tags=["科幻"]) | extra, kind, outside)

        rows = [
            item("星岛", status="collect", rating=5, date="2024-11", work="island"),
            item("星岛新版", work="island"),
            item("山风", status="collect", date="2022-06", tags=["随笔"]),
            item("港口", status="collect", date="2023-01", tags=["随笔"]),
            item("彼岸", id="21"), item("海岛", tags=["漫画"]), item("纸舟", outside=True),
            item("海底风", "movie", minutes=90, runtimeSource="https://example.org/film"),
            item("海上风", "movie", minutes=110), item("山谷", "movie"),
            item("火山", "movie", tags=["动画","喜剧"], usRating="G"),
            item("海星", "movie", tags=["动画","喜剧"], usRating="PG"),
            item("礁石", "movie", tags=["动画","喜剧","恐怖"], usRating="R"),
            item("雨林", "movie", tags=["动画","喜剧","惊悚"], usRating="PG-13"),
            item("雨点", "movie", tags=["动画","喜剧"], usRating="NC-17"),
            item("晴空", "movie", tags=["动画","喜剧"]),
            item("圆舞", "movie", tags=["歌舞"], usRating="PG"),
            item("欢声", "movie", tags=["脱口秀"]),
        ]
        with TemporaryDirectory() as tmp, sync_playwright() as pw:
            browser = pw.chromium.launch(channel=os.getenv("JOURNAL_TEST_CHANNEL"), headless=True,
                                         chromium_sandbox=True)
            view = browser.new_page()
            view.context.set_offline(True)
            view.set_default_timeout(3500)
            errors = []
            view.on("pageerror", lambda e: errors.append(str(e)))
            path = Path(tmp)/"private.html"
            path.write_text(start.build.personal(rows, ["book", "movie"], [], True), encoding="utf-8")
            view.goto(path.as_uri())
            books, films = (view.locator(".pick-list."+key) for key in ("book", "movie"))
            tabs = view.locator(".pick-switch")
            def choose(label):
                tab = tabs.get_by_role("button", name=label)
                tab.click()
                self.assertEqual(tab.get_attribute("aria-pressed"), "true")
                self.assertEqual(view.locator(".pick-list:visible").count(), 1)
            self.assertTrue(films.is_visible())
            choose("图书")
            books.get_by_text("筛选", exact=True).click()
            self.assertFalse(films.locator(".pick-controls").is_visible())
            self.assertEqual(books.locator("select").count(), 3)
            self.assertEqual(films.locator("select").count(), 6)
            self.assertEqual(view.get_by_label("图书心情").locator("option").count(), 6)
            self.assertEqual(view.get_by_label("影视心情").locator("option").count(), 10)
            self.assertEqual(view.get_by_label("影视最多时长").locator("option").evaluate_all(
                "nodes=>nodes.map(n=>n.value)"), ["", "90", "120", "150"])
            self.assertIn("共 3 本", books.inner_text())
            self.assertIn("星岛", books.locator(".pick p").first.inner_text())
            self.assertEqual(books.locator(".copy h3 a").count(), 1)
            books.get_by_text("只看一本").click()
            books.get_by_text("标为已读").click()
            books.get_by_label("随笔").fill("书页上有风")
            choose("电影")
            films.get_by_text("筛选", exact=True).click()
            self.assertEqual(films.locator(".pick").count(), 3)
            view.get_by_label("影视心情").select_option("搞笑")
            self.assertIn("共 7 部", films.inner_text())
            view.get_by_label("影视风格").select_option("喜剧")
            self.assertIn("共 6 部", films.inner_text())
            view.get_by_label("影视题材").select_option("动画")
            view.get_by_label("不看惊悚").check()
            view.get_by_label("不看恐怖").check()
            self.assertIn("共 4 部", films.inner_text())
            grade = view.get_by_label("影视美国分级")
            grade.select_option("unknown")
            self.assertEqual(films.locator(".pick h3").inner_text(), "晴空")
            grade.select_option("family")
            self.assertIn("共 2 部", films.inner_text())
            self.assertEqual(films.locator(".pick").count(), 2)
            films.get_by_text("只看一部").click()
            current = films.locator(".pick h3").inner_text()
            films.get_by_text("筛选", exact=True).click()
            choose("图书")
            self.assertTrue(books.locator(".pick-controls").is_visible())
            choose("电影")
            self.assertEqual(grade.input_value(), "family")
            films.get_by_text("换一组", exact=True).click()
            self.assertEqual({current, films.locator(".pick h3").inner_text()}, {"火山", "海星"})
            films.get_by_text("清除筛选").click()
            films.get_by_text("筛选", exact=True).click()
            self.assertEqual(grade.input_value(), "")
            self.assertFalse(view.get_by_label("不看惊悚").is_checked())
            view.get_by_label("影视最多时长").select_option("90")
            view.get_by_label("影视心情").select_option("想动脑")
            self.assertIn("共 1 部", films.inner_text())
            self.assertEqual(films.get_by_text("片长来源").get_attribute("href"), "https://example.org/film")
            choose("图书")
            self.assertEqual(books.get_by_label("随笔").input_value(), "书页上有风")
            books.get_by_text("取消").click()
            view.get_by_label("图书心情").select_option("换个世界")
            view.get_by_label("图书题材").select_option("科幻")
            self.assertIn("共 2 本", books.inner_text())
            books.get_by_text("换一组", exact=True).click()
            self.assertEqual(books.locator(".pick h3").text_content(), "纸舟")
            self.assertEqual(films.locator(".pick h3").text_content(), "海底风")
            view.get_by_label("图书来源").select_option("wish")
            self.assertEqual(books.locator(".pick h3").text_content(), "彼岸")
            self.assertEqual(view.get_by_label("影视最多时长").input_value(), "90")
            books.get_by_text("清除筛选").click()
            choose("电影")
            self.assertEqual(view.get_by_label("影视心情").input_value(), "想动脑")
            self.assertTrue(films.get_by_text("换一组", exact=True).is_disabled())
            for w in (320, 390, 980, 1230):
                view.set_viewport_size(dict(width=w, height=850))
                self.assertTrue(view.evaluate("document.documentElement.scrollWidth <= innerWidth"))
            view.get_by_text("兴趣变化", exact=True).click()
            view.get_by_label("对比年份 A").select_option("2022")
            self.assertIn("2024 均分", view.locator(".trend-table").inner_text())
            self.assertIn("+100.0", view.locator(".trend-table").inner_text())
            view.get_by_text("我的评分", exact=True).first.click()
            view.get_by_role("button", name="图书 5 星").click()
            library = view.locator("#library")
            self.assertEqual(library.get_by_label("星级").input_value(), "5")
            library.get_by_label("标记年份").select_option("2024")
            self.assertEqual(library.locator("article").count(), 1)
            library.get_by_text("写读后感").click()
            library.get_by_label("我的随笔").fill("这一页")
            library.get_by_text("回到手账").click()
            view.get_by_text("书影记录与备份").click()
            with view.expect_download() as event:
                view.get_by_text("下载备份").click()
            backup = json.loads(event.value.path().read_text())
            self.assertEqual(list(backup["reflections"].values()), ["这一页"])
            upload = view.locator('input[type=file]')
            old = {"version":1, "records":{"book:21":{"date":"2024-05-15","rating":4,"review":"风声"}}}
            upload.set_input_files(dict(name="data.json", mimeType="application/json", buffer=json.dumps(old).encode()))
            view.get_by_text("恢复 1 项", exact=False).wait_for()
            upload.set_input_files(event.value.path())
            view.get_by_text("恢复 0 项", exact=False).wait_for()
            view.get_by_placeholder("搜索书影标题、短评或随笔").fill("风声")
            self.assertEqual(view.locator(".writing").all_text_contents(), ["风声"])
            self.assertFalse(errors)
            browser.close()

    def test_double_feature_navigation_and_local_edits(self):
        from playwright.sync_api import sync_playwright

        with TemporaryDirectory() as tmp, sync_playwright() as pw:
            browser = pw.chromium.launch(channel=os.getenv("JOURNAL_TEST_CHANNEL"), headless=True,
                                         chromium_sandbox=True)
            context = browser.new_context()
            context.set_offline(True)
            view = context.new_page()
            view.set_default_timeout(4000)
            rows = [start.build.normalize(dict(title=name, status="wish", tags=[topic],
                                               moods=["微风"] if topic=="航海" else []), kind)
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
            self.assertTrue(pair.locator(".pair-pager").is_hidden())
            self.assertNotIn("风帆", pair.inner_text())
            view.get_by_text("双拼筛选").click()
            view.get_by_label("双拼作品状态").select_option("经典重温")
            self.assertEqual(pair.locator(".movie h3").text_content(), "风帆")
            pair.locator(".movie").get_by_text("编辑评价").click()
            self.assertEqual(pair.get_by_label("随笔", exact=True).input_value(), "晚风吹过")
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

    def test_duet_filters_pins_and_pair_journal(self):
        from playwright.sync_api import sync_playwright

        with TemporaryDirectory() as tmp, sync_playwright() as pw:
            browser = pw.chromium.launch(channel=os.getenv("JOURNAL_TEST_CHANNEL"), headless=True,
                                         chromium_sandbox=True)
            view = browser.new_page()
            view.context.set_offline(True)
            view.set_default_timeout(4000)
            errors = []
            view.on("pageerror", lambda e: errors.append(str(e)))
            rows = start.build.demo()
            pool = start.build.demo_pairs(rows)
            by_key = {r["key"]:r for r in rows}
            by_key[pool[2]["movie"]].pop("minutes")
            favorite = start.build.normalize(dict(title="归航", status="collect", rating=5), "book")
            rows.append(favorite)
            pool.append(dict(pool[3], book=favorite["key"]))
            # After both works are marked, only a fully distinct alternative remains.
            pool.append(dict(pool[8], book=pool[9]["book"]))
            by_key[pool[4]["movie"]].update(status="outside")
            path = Path(tmp)/"private.html"
            path.write_text(start.build.personal(rows, list(start.build.KINDS), [], True, pairs=pool), encoding="utf-8")
            view.goto(path.as_uri())
            section = view.locator(".duets")
            tabs = section.locator(".dt-nav button:enabled")
            self.assertEqual(tabs.count(), 8)
            for i, relation in enumerate(start.build.RELATIONS):
                tabs.nth(i).click()
                self.assertEqual(section.locator(".dt-kicker>small").text_content(), relation)
            tabs.first.click()
            section.get_by_text("双拼筛选").click()
            self.assertEqual(section.locator("select").count(), 8)
            for w in (320, 390, 980, 1280):
                view.set_viewport_size(dict(width=w, height=860))
                self.assertTrue(view.evaluate("document.documentElement.scrollWidth <= innerWidth"))
            for field, value, expected in [("作品状态","五星旧爱带新作",3), ("推荐来源","混合推荐",4),
                                           ("今晚的心情","想逃离现实",5), ("探索主题","潮汐",6),
                                           ("阅读负担","深度阅读",6), ("探索程度","意外惊喜",6)]:
                section.get_by_label("双拼"+field).select_option(value)
                self.assertEqual(section.locator(".pair-story h3").text_content(), pool[expected]["title"])
                section.get_by_text("清除条件").click()
            section.get_by_label("双拼配对关系").select_option("原著与改编")
            section.get_by_label("双拼电影时长").select_option("90 分钟内")
            self.assertTrue(section.locator(".dt-empty").is_visible())
            section.get_by_text("清除条件").click()
            for pin, swap, fixed, other in [("图书", "换电影", "book", "movie"), ("电影", "换书", "movie", "book")]:
                section.get_by_text("锁定"+pin).click()
                section.get_by_text(swap, exact=True).click()
                self.assertEqual(section.locator("."+fixed+" h3").text_content(), by_key[pool[0][fixed]]["title"])
                self.assertNotEqual(section.locator("."+other+" h3").text_content(), by_key[pool[0][other]]["title"])
                section.get_by_text("清除条件").click()
            section.get_by_text("收藏整组").click()
            for label in ("标为已读", "标为已看"):
                section.get_by_text(label).click()
                section.get_by_role("button", name="保存", exact=True).click()
            section.get_by_label("双拼手记").fill("第一盏灯")
            section.get_by_text("已收藏").click()
            section.get_by_text("换个搭配").click()
            self.assertEqual(section.get_by_label("双拼手记").count(), 0)
            view.reload()
            section.locator(".dt-shelf summary").click()
            self.assertIn("0 组收藏 · 1 篇手记", section.inner_text())
            section.locator(".dt-saved button").click()
            self.assertEqual(section.get_by_label("双拼手记").input_value(), "第一盏灯")
            view.get_by_text("书影记录与备份").click()
            with view.expect_download() as event:
                view.get_by_text("下载备份").click()
            view.evaluate("localStorage.clear()")
            view.reload()
            view.locator("input[type=file]").set_input_files(event.value.path())
            section.locator(".dt-shelf summary").click()
            section.locator(".dt-saved button").click()
            self.assertEqual(section.get_by_label("双拼手记").input_value(), "第一盏灯")
            self.assertFalse(errors)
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
                title = "渔港来信" if wish else f"晴屿笔记 {number}"
                link = f'<a href="/{path}?from=list"><em>{title}</em></a>'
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
            history = urlsplit(BOOK+f"people/{OWNER}/collect/")
            plain = start.visit_list(page, history, 0, OWNER, wish=False)
            flagged = start.visit_list(page, history, 0, OWNER, wish=False, review_flags=True)
            self.assertFalse(plain["items"][0]["hasReview"])
            self.assertTrue(flagged["items"][0]["hasReview"])
            self.assertNotIn("PrivateReview", json.dumps(flagged))
            output = Path(tmp)/".douban-journal"/dt.datetime(2025, 1, 1).strftime("%Y%m%d-%H%M%S")
            log = io.StringIO()
            with patch.object(sys, "argv", ["start.py"]), patch("start.time.sleep"), \
                    patch.object(Path, "home", return_value=Path(tmp)), \
                    patch.object(start, "from_browser", side_effect=lambda *a, **kw: start.collect(page, *a, **kw)), \
                    patch.object(start.build, "output_folder", return_value=output), \
                    patch.object(start.webbrowser, "open") as op, redirect_stdout(log):
                output.mkdir(parents=True)
                start.main()
                op.assert_called_once_with((output/"private.html").as_uri())
                self.assertEqual(len(start.previous_rows(start.index_path(OWNER), ["book"])["book"]), 3)
                visits.clear()
                refreshed = start.collect(page, ["book", "movie"], review_flags=True)
                self.assertEqual(len(refreshed[0]), 4)
                self.assertEqual(sum(r.get("hasReview", False) for r in refreshed[0]), 2)
                self.assertNotIn("PrivateReview", json.dumps(refreshed[0]))
                self.assertEqual(visits, [(True,False,False), (True,True,False),
                                         (False,False,False), (False,True,False)])
                visits.clear()
                start.collect(page, ["book"], full=True)
                self.assertIn((True,False,True), visits)
            self.assertEqual({p.name for p in output.iterdir()}, {"private.html", "annual.html", "summary.html"})
            report = (output/"private.html").read_text(encoding="utf-8")
            rows = json.JSONDecoder().raw_decode(report.split("const data=", 1)[1])[0]["rows"]
            self.assertCountEqual([r["status"] for r in rows if "cover" in r], ["collect","collect","wish"])
            self.assertNotIn(address, report)
            annual = (output/"annual.html").read_text(encoding="utf-8")
            self.assertNotIn(address, annual)
            self.assertEqual(annual.count('"cover":"data:image/jpeg'), 2)
            self.assertEqual(report.count('"status":"collect"'), 3)
            self.assertEqual(report.count('"status":"wish"'), 1)
            self.assertFalse(any("hasReview" in r for r in rows))
            self.assertIn('"tags":["航海","漫画"]', report)
            self.assertIn('"stars":5', report)
            self.assertNotIn("晴屿笔记", log.getvalue())
            self.assertNotIn("渔港来信", (output/"annual.html").read_text(encoding="utf-8"))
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
            self.assertEqual(view.locator('select[aria-label="图书题材"] option').all_text_contents(),
                             ["不限", "航海", "漫画"])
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
