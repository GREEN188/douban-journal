import json
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import build


class JournalTests(unittest.TestCase):
    def test_isolation(self):
        with TemporaryDirectory() as tmp:
            path = Path(tmp) / "items.json"
            title = "PrivateTitle</script><script>alert(1)</script>"
            item = {"title": title, "id": "43210", "status": "collect", "tags": ["PrivateLabel"],
                    "comment": "PrivateComment", "date": "2024-02-29", "rating": 4,
                    "cover": "https://example.invalid/tracker"}
            path.write_text(json.dumps({"metadata": {"userId": "SecretIdentity", "partial": True},
                                        "items": [item, item, {"title":"BadRow"}]}), encoding="utf-8")
            candidates = Path(tmp) / "candidates.json"
            candidates.write_text(json.dumps([{"title": title, "kind": "book"}]), encoding="utf-8")
            args = SimpleNamespace(demo=False, books=path, movies=None, music=None,
                                   candidates=candidates, covers=None)
            rows, kinds, flags = build.collect(args)
            self.assertEqual(flags, ["book"])
            self.assertEqual(len(rows), 1)
            self.assertEqual(build.aggregate(rows, kinds), {"book": {2024:1}})
            private = build.personal(rows, kinds, flags, False)
            summary = build.poster(build.aggregate(rows, kinds), True, False)
            for value in ("PrivateComment", "SecretIdentity", "example.invalid", "BadRow"):
                self.assertNotIn(value, private + summary)
            self.assertIn("PrivateTitle", private)
            self.assertEqual(private.count("</script>"), 1)
            for value in ("PrivateTitle", "PrivateLabel", "43210", "<script", "file://"):
                self.assertNotIn(value, summary)

    def test_music_and_missing_dates(self):
        row = build.normalize({"专辑名": "Test", "状态": "听过", "日期": "2022-02-30"}, "music")
        wish = build.normalize({"title": "Other", "status": "wish", "date": "2023"}, "music")
        self.assertEqual(build.aggregate([row, wish], ["music"]), {"music":{0:1}})
        self.assertEqual(row["date"], "")

    def test_calendar_tags_do_not_affect_topics_pairs_or_calendar_counts(self):
        book = build.normalize(dict(title="浅滩笔记", status="collect", date="2025-03-04",
                              tags=["2024", "２０２３年", "2025年2月", "2025-03-04", "推理", "80年代文学"]), "book")
        film = build.normalize(dict(title="窗台", status="wish", tags="2024;待分类;推理"), "movie")
        other = build.normalize(dict(title="灯光", tags=["2024年度"]), "movie", True)
        self.assertEqual(book["tags"], ["推理", "80年代文学"])
        self.assertEqual(book["indexTags"], ["2024", "２０２３年", "2025年2月", "2025-03-04"])
        self.assertEqual(film["tags"], ["推理"])
        self.assertEqual(other["tags"], [])
        self.assertEqual(build.separate_topics(book), book)
        self.assertEqual(build.double_features([book, film])[0]["theme"], "共同标签 · 推理")
        page = build.annual([book], ["book"], [], False)
        report = json.JSONDecoder().raw_decode(page.split("const report=", 1)[1])[0]
        self.assertEqual(report["years"], [2025])
        self.assertEqual(report["items"][0]["tags"], book["tags"])
        self.assertNotIn("indexTags", report["items"][0])

    def test_repository_guard(self):
        with TemporaryDirectory() as tmp:
            repo = Path(tmp)
            (repo / ".git").mkdir()
            with self.assertRaises(ValueError):
                build.output_folder(repo / "reports")
            with self.assertRaises(ValueError):
                build.output_folder(build.ROOT / "outputs")

    def test_demo_is_self_contained(self):
        rows = build.demo()
        self.assertEqual({r["kind"] for r in rows}, set(build.KINDS))
        self.assertEqual(len({r["key"] for r in rows}), len(rows))
        self.assertFalse(any("cover" in r for r in rows))

    def test_double_features_use_distinct_entries_and_only_known_connections(self):
        def item(kind, title, **extra):
            return build.normalize({"title": title, "status": "collect", **extra}, kind)

        book = item("book", "白纸港", tags=["航海"], rating=5)
        film = item("movie", "纸帆", tags=["航海"], status="wish")
        other = item("movie", "灰色风帆", tags=["航海"], rating=5)
        outside = build.normalize(dict(title="蓝色风帆", tags=["航海"]), "movie", True)
        self.assertEqual(build.double_features([book, outside]), [])
        rows = [book, other, film, item("book", "白纸港", id="21"),
                item("book", "小镇", date="2025-03"), item("movie", "塔", date="2025-03-18"),
                item("book", "树影"), item("book", "第五页"), item("movie", "雨中")]
        pairs = build.double_features(rows)
        self.assertEqual([p["theme"] for p in pairs], ["共同标签 · 航海", "2025-03 · 同月标记", "自由配对"])
        self.assertEqual(pairs[0]["movie"], film["key"])
        for kind in ("book", "movie"):
            self.assertEqual(len({p[kind] for p in pairs}), 3)
        self.assertNotIn("book:21", [p["book"] for p in pairs])

    def test_annual_limits_fields_and_escapes_html(self):
        title = "A</script><script>bad()</script>"
        item = build.normalize(dict(title=title, status="collect", date="2023-05-10",
                                    author="PrivateAuthor", id="54321", comment="MyComment"), "book")
        item["cover"] = "PrivateImage"
        wish = build.normalize(dict(title="MyWish", status="wish", date="2024"), "book")
        undated = build.normalize(dict(title="NoDate", status="collect"), "book")
        page = build.annual([item, wish, undated], ["book"], [], False)
        self.assertEqual(page.count("</script>"), 1)
        data = json.JSONDecoder().raw_decode(page.split("const report=", 1)[1])[0]
        self.assertEqual(data["unknown"], 1)
        self.assertEqual(data["years"], [2023])
        self.assertEqual(data["items"], [dict(title=title, kind="book", tags=[], stars=0, date="2023-05-10")])
        for value in ("MyWish", "NoDate", "MyComment", "PrivateAuthor", "PrivateImage"):
            self.assertNotIn(value, page)

    def test_annual_year_selection(self):
        rows = build.demo()
        self.assertIn('"initial":2024', build.annual(rows, list(build.KINDS), [], True, 2024))
        with self.assertRaisesRegex(ValueError, "所选年份"):
            build.annual(rows, list(build.KINDS), [], True, 2019)
        page = build.annual([], ["movie"], [], False)
        self.assertIn("没有带年份", page)
        self.assertNotIn("<script>", page)


if __name__ == "__main__":
    unittest.main()
