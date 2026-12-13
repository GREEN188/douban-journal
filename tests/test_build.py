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


if __name__ == "__main__":
    unittest.main()
