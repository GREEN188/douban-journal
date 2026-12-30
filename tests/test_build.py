import json
import shutil
import subprocess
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
        self.assertEqual(build.pair_pool([book, film])[0]["theme"], "共同标签 · 推理")
        self.assertEqual(build.double_features([book, film]), [])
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
        self.assertEqual([p["theme"] for p in pairs], ["共同标签 · 航海"])
        self.assertEqual(pairs[0]["movie"], film["key"])
        self.assertEqual(pairs[0]["title"], "从五星图书到想看的电影")
        self.assertNotIn("book:21", [p["book"] for p in pairs])

    def test_curated_duets_keep_eight_slots_and_only_safe_fields(self):
        rows = build.demo()
        curated = build.demo_pairs(rows)
        first = curated[0]
        duplicate = dict(first, review="HiddenComment", title="DoNotReplace")
        invalid = dict(first, movie=first["book"])
        curated += [duplicate, invalid]
        first["secret"] = "HiddenValue"
        with TemporaryDirectory() as tmp:
            source = Path(tmp)/"pairs.json"
            source.write_text(json.dumps(curated))
            dest = build.save_reports(rows, list(build.KINDS), [], out=Path(tmp)/"result", pairs=source)
            page = (dest/"private.html").read_text(encoding="utf-8")
            data = json.JSONDecoder().raw_decode(page.split("const data=",1)[1])[0]
            self.assertEqual([p["relation"] for p in data["pairs"]], list(build.RELATIONS))
            self.assertEqual(len({p[k] for p in data["pairs"] for k in ("book","movie")}), 16)
            self.assertEqual(len(data["alternatives"]), 2)
            for secret in ("HiddenComment", "DoNotReplace", "HiddenValue"):
                self.assertNotIn(secret, page)
            for file in ("summary.html", "annual.html"):
                self.assertNotIn(first["question"], (dest/file).read_text(encoding="utf-8"))
        self.assertFalse(build.pair_pool([], [first]))
        conflict = dict(curated[1], book=first["book"])
        self.assertEqual(len(build.lineup([first, conflict, curated[9]])), 2)

    def test_opening_blends_both_directions_and_keeps_new_works(self):
        rows = build.demo()
        pool = build.demo_pairs(rows)
        for i, (kind, rating, date, reviewed) in enumerate([
                ("book", 5, "2025-12-01", False), ("book", 5, "2025-11-01", True),
                ("book", 5, "2025-10-01", True), ("movie", 5, "2025-12-01", False),
                ("movie", 3, "2025-12-02", True), ("movie", 4, "2025-12-03", False)]):
            r = build.normalize(dict(title="渡口"+chr(65+i), status="collect", rating=rating, date=date,
                                     hasReview=reviewed, comment="PrivateText"), kind)
            self.assertNotIn("PrivateText", json.dumps(r))
            self.assertEqual(bool(r.get("hasReview")), reviewed and rating == 5)
            rows.append(r)
            pool.append(dict(pool[i], **{kind:r["key"]}))
        expected = pool[:8]
        expected[1], expected[3] = pool[11], pool[13]
        self.assertEqual(build.opening_pairs(rows, pool, {}, []), expected)
        rows[-5]["stars"] = 3
        self.assertEqual(build.opening_pairs(rows, pool, {}, [])[2], pool[12])

    def test_many_wishes_do_not_hide_new_favorites(self):
        rows = [build.normalize(dict(title=kind+chr(65+i), status="wish", tags=["海风"]), kind)
                for kind in ("book", "movie") for i in range(12)]
        favorites = [build.normalize(dict(title=kind+"风", status="collect", tags=["海风"],
                                          rating=5, date="2026-01-01"), kind) for kind in ("book","movie")]
        rows.extend(favorites)
        pool = build.pair_pool(rows)
        for r in favorites:
            self.assertTrue(any(p[r["kind"]] == r["key"] for p in pool))
        curated = build.pair_pool(rows[:-2])[:1]
        build.extend_curated(rows, curated, {r["key"] for r in favorites})
        self.assertTrue(all(any(p[r["kind"]] == r["key"] for p in curated) for r in favorites))
        self.assertTrue(all(p["theme"] == "共同标签 · 海风" for p in curated))
        count = len(curated)
        build.extend_curated(rows, curated, {r["key"] for r in favorites})
        self.assertEqual(len(curated), count)

    def test_relations_from_verified_metadata(self):
        for index, fields in enumerate([dict(tags="推理"), dict(contrast="议题"), dict(adaptation="原作"),
                                        dict(themes="记忆"), dict(character="邮差"), dict(moods="温暖"),
                                        dict(knowledge="潮汐"), dict(motif="路标")]):
            rows = [build.normalize(dict(title=kind, status="wish", viewpoint=kind, **fields), kind)
                    for kind in ("book","movie")]
            if index==3:
                rows[0]["era"], rows[1]["era"] = "古代", "现代"
            pair = build.double_features(rows)[0]
            self.assertEqual(pair["relation"], build.RELATIONS[index])
            self.assertTrue(pair["question"])

    def test_pair_evidence_and_supplements(self):
        def pair(b, f):
            return build.pair_pool([build.normalize(dict(title=k, status="collect") | r, k)
                                          for k, r in [("book", b), ("movie", f)]])

        for signal, expected in [({"adaptation":"码头"}, "原著与改编"), ({"moods":["晴朗"]}, "相似气质"),
                                 ({"themes":["远行"]}, "共同标签 · 远行")]:
            self.assertEqual(pair(signal, signal)[0]["theme"], expected)
            self.assertEqual(pair(signal, dict(signal, rating=1)), [])
            self.assertEqual(pair(signal, dict(signal, rating=3)), [])
        self.assertFalse(pair({"tags":["经典"]}, {"tags":["经典"]}))
        self.assertFalse(pair({"contrast":"去留"}, {"contrast":"去留"}))
        sides = [dict(contrast="去留", viewpoint=v) for v in ("留下", "离开")]
        self.assertEqual(pair(*sides)[0]["theme"], "观点对照")
        self.assertEqual(pair(dict(tags="山林", status="wish"), dict(tags="山林", rating=5))[0]["title"],
                         "从五星电影到想读的书")
        film = build.normalize(dict(title="月岛", minutes=88, runtimeSource="https://example.org/time?private"), "movie", True)
        self.assertEqual(film["minutes"], 88)
        self.assertNotIn("runtimeSource", film)

    def test_series_only_affect_recommendations(self):
        def item(title, kind="book", **kw):
            return build.normalize(dict(title=title, status="wish") | kw, kind)

        for first, later in [("千页 第一季 / Pages", "千页 第三季 / Pages Season 3"),
                             ("星港（上）","星港（下）"), ("小港 上册", "小港 下册"),
                             ("林中 01","林中2"), ("桥头(01)","桥头 2"), ("旧窗（第一卷）", "旧窗 第十一卷"),
                             ("灯塔", "灯塔 特别篇"), ("Harbor S01", "Harbor Season 2"),
                             ("Cloud Vol. 1", "Cloud Vol. 12"), ("岛 1", "岛 ２（完）")]:
            a, b = item(first), item(later, reason="后续故事")
            with self.subTest(first=first):
                self.assertEqual(build.representatives([b, a]), {b["key"]:a["key"]})
        self.assertEqual(build.representatives([item(s) for s in (
            "纪事 2020", "纪事 2021", "城里", "城里的夏天", "方舟 1.2", "方舟 1.3", "A12", "A13")]), {})
        read = item("浅滩 2", status="collect", rating=5, tags=["海岸"], date="2024")
        wish = item("浅滩 1", tags=["星空"])
        film = item("浅滩 第一季", "movie", tags=["海岸"])
        sequel = item("浅滩 第二季", "movie", tags=["星空"])
        rows = [read, wish, film, sequel]
        self.assertEqual(build.representatives(rows), {wish["key"]:read["key"], sequel["key"]:film["key"]})
        pairs = build.double_features(rows)
        self.assertEqual([(p["book"], p["movie"]) for p in pairs], [(read["key"], film["key"])])
        self.assertEqual(build.aggregate(rows, ["book"]), {"book": {2024:1}})
        self.assertEqual(len(rows), 4)
        a, b = item("风的尽头", series="四季", part=2), item("开端", series="四季", part=1)
        self.assertEqual(build.representatives([a,b]), {a["key"]:b["key"]})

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

    @unittest.skipUnless(shutil.which("node"), "requires Node for offline canvas layout tests")
    def test_wall_layouts_keep_every_record_once(self):
        script = (build.ASSETS / "ticket.js").read_text(encoding="utf-8")
        subprocess.run(["node", "-"], check=True, input=script + """
const assert=require('node:assert/strict');
for(const size of ['portrait','square','long']){
  for(const n of [1,2,6,7,8,13,17,21,24,29,39,126,133,259]){
    const names=Array.from({length:n},(_,i)=>({position:i+1,month:i===0?0:i<n-2?3:12}));
    for(const layout of ['index','focus','calendar','original']){
      const pages=planWall(names,layout,size,n,true);
      const actual=pages.flatMap(page=>page.names);
      assert.deepEqual(actual.slice().sort((a,b)=>a.position-b.position),names);
      if(layout==='focus')assert.equal(actual[0],names.at(-1));
      else assert.deepEqual(actual,names);
      if(layout==='calendar'){
        assert.equal(pages[0].bands[0].month,0);
        for(const page of pages){
          assert.ok(page.units<={portrait:6,square:4,long:21}[size]);
          for(const band of page.bands)assert.ok(band.entries.every(r=>r.month===band.month));
        }
      }
      for(const page of pages){
        assert.ok(page.names.length>0);
        assert.ok(page.height>0&&page.height<6000);
        if(size!=='long')assert.equal(page.height,size==='square'?1080:1440);
      }
    }
  }
}
""", text=True, timeout=10)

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
