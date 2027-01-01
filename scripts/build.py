#!/usr/bin/env python3
"""Build an offline personal journal and a separate counts-only print poster."""
import argparse
import base64
import csv
import datetime as dt
import hashlib
import html
import json
import os
from pathlib import Path
import re
import sys
import unicodedata
from urllib.parse import urlsplit
from collections import Counter

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "assets"
KINDS = {"book": ("图书", "读过", "想读", "在读", "本"),
         "movie": ("影视", "看过", "想看", "在看", "部"),
         "music": ("音乐", "听过", "想听", "在听", "张")}
STATES = ("collect", "wish", "do")
STATUS = {name: key for key, names in zip(STATES, (
    "collect collected read watched seen listened done 读过 看过 听过 已读 已看 已听",
    "wish want wishlist 想读 想看 想听",
    "do doing reading watching listening 在读 在看 在听")) for name in names.split()}


def read_rows(path, kind=None):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        if path.suffix.lower() in (".csv", ".tsv"):
            return list(csv.DictReader(stream, delimiter="\t" if path.suffix.lower() == ".tsv" else ",")), True
        raw = json.load(stream)
    if isinstance(raw, list):
        return raw, True
    if not isinstance(raw, dict):
        raise ValueError("需要 JSON 数组、导出对象或 CSV")
    meta = raw.get("metadata") or {}
    if kind and meta.get("kind") in KINDS and meta["kind"] != kind:
        raise ValueError("导出文件的媒介与参数不一致")
    uncertain = meta.get("partial") is not False or bool(meta.get("warnings") or raw.get("warnings") or raw.get("partial"))
    for key in ("items", "records", "data", "collection", "collections"):
        if isinstance(raw.get(key), list):
            return raw[key], uncertain or str(meta.get("count", len(raw[key]))) != str(len(raw[key]))
    raise ValueError("未找到记录数组，请核对导出版本")


def field(row, *names):
    for name in names:
        value = row.get(name)
        if type(value) in (str, float, int) and str(value).strip():
            return str(value).strip()
    return ""


def labels(row):
    result = []
    for key in ("tags", "genres", "genre", "标签"):
        value = row.get(key)
        if isinstance(value, str):
            value = re.split(r"[，,;/；|、]+", value)
        if isinstance(value, list):
            result.extend(t.strip()[:40] for t in value if isinstance(t, str) and t.strip())
    return list(dict.fromkeys(result))[:20]


# A personal filing date is searchable, but is not a genre or a marking date.
CALENDAR_TAG = re.compile(
    r"#?\s*[12]\d{3}(?:年度?|年\d{1,2}月(?:\d{1,2}日)?|[-./]\d{1,2}(?:[-./]\d{1,2})?)?"
)


def separate_topics(row):
    topics, other = [], list(row.get("indexTags", []))
    for tag in row["tags"]:
        value = unicodedata.normalize("NFKC", tag).strip()
        if CALENDAR_TAG.fullmatch(value) or value in {"待分类", "未分类"}:
            other.append(tag)
        else:
            topics.append(tag)
    if not other:
        return row
    return dict(row, tags=topics, indexTags=list(dict.fromkeys(other)))


def date_of(row):
    text = field(row, "date", "marked_at", "markedAt", "日期", "标记日期")
    match = re.match(r"^((?:19|20)\d\d)(?:[-/.年](\d{1,2})(?:[-/.月](\d{1,2}))?)?(?=$|[ T年月日])", text)
    if not match:
        return ""
    y, m, d = match.groups()
    try:
        date = dt.date(int(y), int(m or 1), int(d or 1))
        return date.isoformat()[:10 if d else 7 if m else 4]
    except ValueError:
        return ""


def normalize(row, kind, candidate=False):
    if not isinstance(row, dict):
        return None
    title = field(row, "title", "name", "标题", "书名", "片名", "专辑名")
    status = "outside" if candidate else STATUS.get(field(row, "status", "state", "状态", "标记").lower())
    if not title or not status:
        return None
    subject = field(row, "id", "subject_id", "subjectId")
    if not re.fullmatch("[0-9]+", subject):
        match = re.fullmatch(r"https?://" + kind + r"\.douban\.com/subject/([0-9]+)/?", field(row, "url"))
        subject = match[1] if match else ""
    name = unicodedata.normalize("NFKC", title).casefold()
    name = re.sub(r"[\s\W_]+", "", name.split(":")[0]) or title
    key = kind + ":" + (subject or hashlib.sha256(name.encode()).hexdigest()[:20])
    rating = field(row, "my_rating", "我的评分", "rating", "评分")
    stars = int(float(rating)) if re.fullmatch(r"[1-5](?:\.0+)?", rating) else 0
    item = dict(kind=kind, key=key, name=name, title=title, status=status,
                date="" if candidate else date_of(row), tags=labels(row),
                creator=field(row, "creator", "author", "director", "artist", "作者", "导演", "歌手"),
                stars=stars if status == "collect" else 0)
    if subject:
        item["subject"] = subject
    if item["stars"] == 5 and (row.get("hasReview") is True or field(row, "hasReview").lower() in ("true", "1")):
        item["hasReview"] = True
    for key in ("work", "series", "adaptation", "reason"):
        if field(row, key):
            item[key] = field(row, key)[:300]
    if item.get("series") and re.fullmatch(r"[1-9]\d{0,3}", field(row, "part")):
        item["part"] = int(field(row, "part"))
    for key in ("themes", "moods"):
        values = labels({"tags": row.get(key)})
        if values:
            item[key] = separate_topics({"tags": values})["tags"]
    code = field(row, "usRating", "美国分级").upper()
    if kind == "movie" and code in ("G", "PG", "PG-13", "R", "NC-17"):
        item["usRating"] = code
        source = field(row, "usRatingSource")
        if re.fullmatch(r"https://[a-zA-Z0-9.-]+/[^\s?#\\]*", source) and urlsplit(source).hostname:
            item["usRatingSource"] = source
    minutes = field(row, "minutes", "片长")
    if kind == "movie" and re.fullmatch(r"[1-9]\d{0,3}", minutes):
        item["minutes"] = int(minutes)
        source = field(row, "runtimeSource")
        if re.fullmatch(r"https://[a-zA-Z0-9.-]+/[^\s?#\\]*", source) and urlsplit(source).hostname:
            item["runtimeSource"] = source
    if field(row, "contrast", "opposingView") and field(row, "viewpoint"):
        item.update(contrast=field(row, "contrast", "opposingView")[:60], viewpoint=field(row, "viewpoint")[:100])
    for key in ("era", "character", "knowledge", "motif", "reading"):
        if field(row, key):
            item[key] = field(row, key)[:60]
    return separate_topics(item)


def demo():
    # Invented names, generated counts. Never sample from a real export.
    rows = []
    for k, kind in enumerate(KINDS):
        genres = (("航海", "推理", "城市", "漫画"), ("城市", "航海", "动画", "推理"),
                  ("器乐", "爵士", "民谣", "电子"))[k]
        months = ((3, 2, 4, 1, 5, 3, 4, 6, 2, 3, 4, 2),
                  (5, 7, 3, 4, 2, 6, 8, 5, 4, 7, 6, 3),
                  (1, 4, 2, 3, 2, 1, 4, 3, 1, 2, 3, 2))[k]
        titles = (("纸页上的港湾", "雨落在第七码头", "玻璃风向标"),
                  ("等海风来信", "胶片里的夏日", "晚班渡轮"),
                  ("蓝色候车室", "小岛的晨雾", "云层来信"))[k]
        for i, n in enumerate(((3, 8, 5, 12, 32), (7, 5, 13, 4, 49), (2, 6, 3, 7, 24))[k]+(sum(months),)):
            dates = [m for m, size in enumerate(months, 1) for _ in range(size)]
            for j in range(n):
                tag = genres[(0, 1, 2, 0, 3, 1, 0)[(j+k+i) % 7]]
                recent = i == 5 and n-j <= 3
                title = titles[n-j-1] if recent else ("晴屿笔记", "长街放映室", "小港录音带")[k]+f" {i+1}.{j+1}"
                month = dates[j] if i == 5 else 12-j%12
                rows.append(normalize(dict(title=title, date=f"{2020+i}-{month:02d}-{26-(n-j)%21:02d}",
                                           tags=[tag], rating=5 if recent else (2,4,3,5,4,3,4)[j%7], status="collect"), kind))
        for j, place in enumerate(("云上", "北岸", "长街", "山谷", "雨中", "小岛", "海边", "旧城", "林间")):
            rows.append(normalize(dict(title=place+("的邮局", "灯塔的第七夜", "的铜管")[k],
                                       tags=[genres[j%4]], status="wish"), kind))
    for i, row in enumerate(r for r in rows if r["kind"] == "movie" and r["status"] == "wish"):
        row["minutes"] = (84, 108, 139)[i % 3]
    for kind, title, topic in (("book", "拾潮日记", "航海"), ("movie", "港湾以北", "航海")):
        rows.append(normalize(dict(title=title, tags=[topic], minutes=88), kind, True))
    return rows


def assets(folder, rows):
    # Cover paths cannot come from untrusted exports. Only local, explicitly chosen files.
    folder = folder.resolve()
    for row in rows:
        for ext, magic, mime in (("jpg", b"\xff\xd8\xff", "jpeg"), ("png", b"\x89PNG\r\n\x1a\n", "png")):
            path = folder / (row["key"].replace(":", "-")+"."+ext)
            if path.is_symlink() or not path.is_file() or path.stat().st_size > 1_000_000:
                continue
            content = path.read_bytes()
            if content.startswith(magic):
                row["cover"] = "data:image/"+mime+";base64,"+base64.b64encode(content).decode()
                break


def collect(args):
    if args.demo:
        if args.books or args.movies or args.music or args.candidates or args.covers or getattr(args, "pairs", None):
            raise ValueError("演示模式不能混用个人文件")
        return demo(), list(KINDS), []
    rows, kinds, warnings = {}, [], []
    for kind, path in zip(KINDS, (args.books, args.movies, args.music)):
        if not path:
            continue
        items, uncertain = read_rows(path, kind)
        bad = 0
        for item in items:
            r = normalize(item, kind)
            if not r:
                bad += 1
                continue
            prev = rows.get(r["key"])
            if not prev or (r["date"], r["status"]=="collect") >= (prev["date"], prev["status"]=="collect"):
                rows[r["key"]] = r
        if bad == len(items) and bad:
            raise ValueError(KINDS[kind][0]+"没有可用记录，请核对标题、状态和格式")
        kinds.append(kind)
        if uncertain or bad:
            warnings.append(kind)
        print(KINDS[kind][0], "输入", len(items), "跳过", bad,
              "覆盖未核实" if kind in warnings else "未检测到导出缺页标记")
    if not rows:
        raise ValueError("没有可用记录；可用 --demo 测试")
    result = list(rows.values())
    if args.candidates:
        add_candidates(result, kinds, args.candidates)
    if args.covers:
        assets(args.covers, result)
    return result, kinds, warnings


def add_candidates(rows, kinds, path):
    items = (normalize(item, item["kind"], True) for item in read_rows(path)[0]
             if isinstance(item, dict) and item.get("kind") in kinds)
    append_unlisted(rows, items)


def append_unlisted(rows, candidates):
    def identities(r):
        return {(r["kind"], k, r[k]) for k in ("key", "name", "work") if r.get(k)}

    known = {item for row in rows for item in identities(row)}
    for r in candidates:
        if r and known.isdisjoint(identities(r)):
            known.update(identities(r))
            rows.append(r)


def document(title, body, script="", extra_css=""):
    css = (ASSETS / "journal.css").read_text(encoding="utf-8")
    if extra_css:
        css += "\n" + (ASSETS / extra_css).read_text(encoding="utf-8")
    policy = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'"
    if script:
        digest = base64.b64encode(hashlib.sha256(script.encode()).digest()).decode()
        policy += "; script-src 'sha256-"+digest+"'"
    return ('<!doctype html><html lang="zh-CN"><meta charset="utf-8">'
            '<meta http-equiv="Content-Security-Policy" content="'+policy+'">'
            '<meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width,initial-scale=1">'
            '<title>'+html.escape(title)+'</title><style>'+css+'</style><body>'+body+
            ('<script>'+script+'</script>' if script else '')+'</body></html>')


PART = r"(?:\d{1,3}|[一二三四五六七八九十百零〇两]{1,5})"
VOLUME = re.compile(
    rf"[\s·•.:(\-]*(?:第?\s*(?P<cn>{PART})\s*[季卷册部集篇]|"
    r"(?P<section>[上中下])(?:卷|册|篇|部)(?=$|\s|\))|"
    r"(?:\bseason|\bvol(?:ume)?|\bpart|\bs|年番|ova)\.?\s*(?P<en>\d{1,3})(?!\d)|"
    rf"\((?P<bracket>{PART}|[上中下])\)|\((?:全|共){PART}[卷册本集部]\)|"
    r"(?<![\d.])(?P<num>\d{1,3})(?:[-~]\d{1,3})?$|"
    r"(?P<extra>续章|续篇|特别篇|特別篇|番外篇|剧场版|最终季|完结篇))", re.I)


def part_number(text):
    if not text:
        return 1
    if text.isdigit():
        return int(text)
    if text in ("上", "中", "下"):
        return "上中下".index(text) + 1
    if not re.fullmatch(PART, text):
        return 1000
    value, digit = 0, 0
    for c in text.replace("〇", "零").replace("两", "二"):
        if c in "十百":
            value += (digit or 1) * (10 if c == "十" else 100)
            digit = 0
        else:
            digit = "零一二三四五六七八九".index(c)
    return value + digit


def series_part(row):
    """Only strip identifiable volume markers, never titles like a year or a decimal."""
    if row.get("series"):
        return ("explicit", row["series"]), row.get("part", 1)
    title = unicodedata.normalize("NFKC", row["title"]).split(" / ")[0].split(":")[0].strip()
    title = re.sub(r"(?<=\d)\s*\((?:完|完结)\)$", "", title)
    match = VOLUME.search(title)
    # A bare number on an English title needs a boundary (not a model name).
    if match and match["num"] and re.search(r"(?:[a-z]|\d\.)$", title[:match.start("num")], re.I):
        match = None
    stem = title[:match.start()].strip() if match else title
    if not stem or (stem.isdecimal() and match and match["num"]):
        stem, match = title, None
    key = re.sub(r"[\W_]+", "", stem.casefold()) or row["key"]
    part = part_number(next((v for v in match.groups() if v), None)) if match else 1
    return ("title", key), part


def representatives(rows):
    """Map non-leading entries to one representative without altering the archive."""
    groups, parents, order = {}, {}, {}

    def root(k):
        while parents[k] != k:
            parents[k] = parents[parents[k]]
            k = parents[k]
        return k

    for r in rows:
        k = r["key"]
        parents[k] = k
        series, part = series_part(r) if r["kind"] != "music" else (("title", r["name"]), 1)
        order[k] = ({"collect":0, "do":1, "wish":2, "outside":2}[r["status"]],
                    part, r["status"] == "outside", not r.get("reason"), r.get("pickOrder", 1000))
        ids = [series, ("name", r["name"])]
        if r.get("work"):
            ids.append(("work", r["work"]))
        for identity in ids:
            first = groups.setdefault((r["kind"], identity), k)
            parents[root(k)] = root(first)
    winners = {}
    for k in parents:
        group = root(k)
        if group not in winners or order[k] < order[winners[group]]:
            winners[group] = k
    return {k: winners[root(k)] for k in parents if k != winners[root(k)]}


RELATIONS = ("灵魂共振", "一体两面", "原著与改编", "跨越时空", "人物镜像", "美学同频", "知识延伸", "意外相遇")


def demo_pairs(rows):
    # Fictional editorial copy for the demo only.
    books, films = ([r["key"] for r in rows if r["kind"] == k and r["status"] == "wish"]
                    for k in ("book", "movie"))
    stories = [
        (0, 0, 0, "为谁留一盏灯", "等待", "想被治愈", "短篇",
         "一封信寄给离岛的人，灯塔也朝着同一个方向亮起。", "等到回信和看见归船，哪一个更让你安心？"),
        (1, 1, 1, "岸的两边", "远行", "想动脑", "长篇",
         "守塔人盼着船回来，邮差却盼着自己能登船。", "如果他们交换一天，会改变主意吗？"),
        (2, 2, 2, "读信的人", "改编", "想理解自己", "长篇",
         "银幕把原著最后的那封信，放在了故事的开头。", "提前知道答案，改变了你对谁的看法？"),
        (3, 3, 3, "两次日落", "时间", "想独处", "漫画",
         "百年前的山谷靠马车送信，如今的守塔人等着屏幕亮起。", "等待的滋味变了吗？"),
        (4, 4, 4, "两个守夜人", "孤独", "想理解自己", "轻阅读",
         "一个替人写信，一个为人引航。他们都不肯谈起自己的家。", "谁先向陌生人说了真话？"),
        (5, 5, 5, "把风留在纸上", "海岛", "想逃离现实", "短篇",
         "书里短促的句子，像海风吹过塔窗时忽明忽暗的光。", "哪一页读起来最像一阵风？"),
        (6, 6, 6, "潮水的刻度", "潮汐", "想动脑", "深度阅读",
         "从邮差画下的潮汐表里，找一找渡船出发的时刻。", "为什么那趟船偏在天黑以后开？"),
        (7, 7, 7, "一抹蓝", "记忆", "想被震撼", "漫画",
         "旧邮票褪了色，塔上的蓝玻璃却正好补上那一块天空。", "什么颜色会让你想起一座城？"),
        (0, 0, 8, "寄往林间", "等待", "想独处", "短篇",
         "云上的信没有落款，林间的灯也没有人来认领。", "无人回复的信还值得写吗？"),
        (0, 8, 0, "遥远的回声", "等待", "想被治愈", "轻阅读",
         "山林和云海里，回信都要走上很久。", "你愿意等多久？"),
    ]
    return [dict(relation=RELATIONS[i], book=books[b], movie=films[f], title=title, theme=theme,
                 moods=[mood], reading=reading, explore=("熟悉口味", "适度拓展", "意外惊喜")[min(i//3, 2)],
                 note=note, question=question)
            for i, b, f, title, theme, mood, reading, note, question in stories]


def duet_type(book, film):
    """Return the anchor medium, 'new', or None for history-only pairs."""
    fresh = ("wish", "outside")
    if book["status"] in fresh and film["status"] in fresh:
        return "new"
    for anchor, other in ((book, film), (film, book)):
        if anchor["status"] == "collect" and anchor["stars"] == 5 and other["status"] in fresh:
            return anchor["kind"]
    return None


def pair_pool(rows, curated=(), *, anchors=None):
    """Build an evidence-backed shortlist. Never pair by date or title alone."""
    def signals(row):
        for key in ("adaptation", "contrast", "character", "knowledge", "motif"):
            if row.get(key):
                yield key, row[key]
        for key in ("themes", "tags", "moods"):
            for tag in row.get(key, []):
                if tag not in {"剧情", "经典", "电影", "图书", "动画", "漫画", "文学小说", "小说", "文学"}:
                    yield key, tag

    others = representatives(rows)
    # Previously curated pairs can still own a saved note after a rating changes.
    eligible = {r["key"]: r for r in rows if r["kind"] in ("book", "movie") and r["key"] not in others
                and r["status"] != "do" and (curated or r["stars"] not in (1, 2, 3))}
    pairs, included = [], set()
    for item in curated:
        if not isinstance(item, dict) or item.get("relation") not in RELATIONS:
            raise ValueError("双拼缺少有效配对关系")
        keys = tuple(field(item, k) for k in ("book","movie"))
        if not all(eligible.get(key, {}).get("kind") == kind for key, kind in zip(keys, ("book","movie"))):
            continue
        record = {k:field(item,k)[:500] for k in ("book","movie","relation","title","theme","note","question")}
        if not all(record.values()):
            raise ValueError("双拼需要标题、主题、配对理由和手记问题")
        if keys not in included:
            pairs.append(dict(record, moods=labels({"tags":item.get("moods")}),
                              reading=field(item,"reading"), explore=field(item,"explore")))
            included.add(keys)
    if curated:
        return pairs
    # Keep a few representatives per signal and status; don't compare every book with every film.
    ordered = sorted(eligible.values(), key=lambda r: (r["stars"], bool(r.get("hasReview")), r["date"]), reverse=True)
    films = {}
    for film in ordered:
        if film["kind"] == "movie":
            for signal in signals(film):
                group = films.setdefault(signal, {}).setdefault(film["status"], [])
                if len(group) < 6:
                    group.append(film)
    candidates = []
    for book in ordered:
        if book["kind"] != "book":
            continue
        for signal in signals(book):
            key, topic = signal
            for group in films.get(signal, {}).values():
                for film in group:
                    if anchors is not None:
                        if (book["key"] in anchors) == (film["key"] in anchors):
                            continue
                    if key == "contrast" and book["viewpoint"] == film["viewpoint"]:
                        continue
                    if "outside" in (film["status"],book["status"]) and key == "tags":
                        continue
                    score = {"adaptation": 40, "contrast": 35, "themes": 10, "moods": 5, "tags": 0}.get(key, 25)
                    score += book["stars"] + film["stars"] + 8 * ((book["status"] == "wish") != (film["status"] == "wish"))
                    candidates.append((score, key, topic, book, film))
    counts = Counter()
    # Separate quotas keep a large wish list from crowding out either direction.
    for _, key, topic, b, f in sorted(candidates, key=lambda c: c[0], reverse=True):
        ids = b["key"], f["key"]
        if ids in included:
            continue
        relation = {"adaptation":2, "contrast":1, "character":4, "moods":5, "knowledge":6, "motif":7}.get(key, 0)
        if key in ("tags","themes") and b.get("era") and f.get("era") and b["era"] != f["era"]:
            relation = 3
        bucket = relation, duet_type(b, f)
        if counts[bucket] >= 48 or counts[bucket,topic] >= 8:
            continue
        counts[bucket] += 1
        counts[bucket,topic] += 1
        included.add(ids)
        theme = "共同标签 · " + topic
        title = "同一主题，两种视角"
        note = f"《{b['title']}》与《{f['title']}》都标有「{topic}」。书里哪段文字，和电影里的哪一幕最能互相回应？"
        if key == "adaptation":
            theme, title = "原著与改编", "从文字到镜头"
            note = f"《{b['title']}》和《{f['title']}》有明确的改编关系。哪一处删改让你对人物有了不同的理解？"
        elif key == "contrast":
            theme, title = "观点对照", topic
            note = f"《{b['title']}》：{b['viewpoint']}。而《{f['title']}》：{f['viewpoint']}。你更认同哪一边？"
        elif key == "moods":
            theme, title = "相似气质", topic
            note = f"两部作品都标注了「{topic}」。哪一页的文字节奏，最像电影里的一个长镜头？"
        elif relation == 3:
            title, theme = b["era"]+" 与 "+f["era"], topic
            note = f"把两个时代关于「{topic}」的故事并排放好。换一个年代，人物还有同样的选择吗？"
        elif key in ("character", "knowledge", "motif"):
            title, theme = {"character":"两个人的选择", "knowledge":"带着书里的问题看", "motif":"一处小小的巧合"}[key], topic
            note = {"character":f"两位人物都面对「{topic}」。在哪个决定上，他们走向了不同的方向？",
                    "knowledge":f"从书里的「{topic}」出发，哪一幕让你重新理解了这个概念？",
                    "motif":f"试着在书页和镜头里寻找「{topic}」。它在两边分别意味着什么？"}[key]
        elif b["stars"] == 5 and f["status"] == "wish":
            title = "从五星图书到想看的电影"
        elif f["stars"] == 5 and b["status"] == "wish":
            title = "从五星电影到想读的书"
        intro, question = note.rsplit("。", 1) if "。" in note else (title, note)
        mood_tags = set(b["tags"] + f["tags"] + b.get("moods", []) + f.get("moods", []) + [topic])
        hints = {"想被治愈":{"治愈","温暖"}, "想独处":{"孤独","独处"}, "想动脑":{"推理","悬疑","思想实验"},
                 "想被震撼":{"震撼","史诗"}, "想逃离现实":{"奇幻","冒险"}, "想理解自己":{"心理学","自我探索"}}
        pairs.append(dict(book=b["key"], movie=f["key"], theme=theme, title=title, note=intro+"。",
                          relation=RELATIONS[relation], question=question,
                          moods=[m for m, tags in hints.items() if m in mood_tags or tags & mood_tags],
                          explore="意外惊喜" if key=="motif" else "熟悉口味" if 5 in (b["stars"],f["stars"]) else "适度拓展",
                          reading=b.get("reading","")))
    return pairs


def extend_curated(rows, curated, new_stars):
    """Supplement a verified, reused list only where a new favorite has no new partner."""
    by_key = {r["key"]: r for r in rows}
    missing = set(new_stars)
    for p in curated:
        if p["book"] in by_key and p["movie"] in by_key:
            kind = duet_type(by_key[p["book"]], by_key[p["movie"]])
            if kind in ("book", "movie"):
                missing.discard(p[kind])
    if not missing:
        return
    # Apply series exclusions before limiting the search to these anchors.
    others = representatives(rows)
    candidates = [r for r in rows if r["key"] not in others and
                  (r["key"] in missing or r["status"] in ("wish", "outside"))]
    added = Counter()
    for p in pair_pool(candidates, anchors=missing):
        for key in (p["book"], p["movie"]):
            if key in missing and added[key] < 3:
                curated.append(p)
                added[key] += 1


def lineup(pool, preferred=()):
    groups = {kind: [] for kind in RELATIONS}
    for pair in pool:
        groups[pair["relation"]].append(pair)
    slots = sorted(filter(bool, groups.values()), key=lambda options: (options[0] not in preferred, len(options)))
    best, budget = {}, 3000

    # With very sparse catalogues the same book can be the only option for two slots.
    def visit(index, chosen, used):
        nonlocal best, budget
        if len(chosen) > len(best):
            best = chosen
        if len(chosen) + len(slots) - index <= len(best):
            return
        for p in slots[index]:
            budget -= 1
            if budget < 0 or len(best) == len(slots):
                return
            works = {p["book"], p["movie"]}
            if used.isdisjoint(works):
                visit(index + 1, {**chosen, p["relation"]:p}, used | works)
        visit(index + 1, chosen, used)

    visit(0, {}, set())
    return [best[k] for k in RELATIONS if k in best]


def opening_pairs(rows, pool, weights, recent):
    by_key = {r["key"]: r for r in rows}
    fresh, extensions = [], []
    for p in pool:
        kind = duet_type(by_key[p["book"]], by_key[p["movie"]])
        if kind == "new":
            fresh.append(p)
        elif kind:
            extensions.append((by_key[p[kind]], p))

    def priority(p):
        keys = [p["book"], p["movie"]]
        return sum(weights.get(k, 0) for k in keys) - (4 if keys in recent else 0)

    fresh.sort(key=priority, reverse=True)
    extensions.sort(key=lambda item: (bool(item[0].get("hasReview")), item[0]["date"], priority(item[1])),
                    reverse=True)
    preferred, directions = [], set()
    for anchor, p in extensions:
        if anchor["kind"] not in directions and all(q["relation"] != p["relation"] for q in preferred):
            preferred.append(p)
            directions.add(anchor["kind"])
    # Prefer one of each direction, but let the solver backtrack for a full, distinct spread.
    opening = lineup(preferred + fresh, preferred)
    candidates = preferred + fresh + [p for _, p in extensions if p not in preferred]
    if len(opening) < len({p["relation"] for p in candidates}):
        fallback = lineup(candidates, preferred)
        if len(fallback) > len(opening):
            return fallback
    return opening


def double_features(rows, curated=()):
    return opening_pairs(rows, pair_pool(rows, curated), recent_weights(rows), [])


def recent_weights(rows, edition=0):
    """Use only dated completions. A neutral rating is not a genre preference."""
    dated = sorted((r for r in rows if r["status"] == "collect" and r["date"]),
                   key=lambda r: r["date"], reverse=True)
    counts, interests, feedback = Counter(), Counter(), {}
    for r in dated:
        kind = r["kind"]
        counts[kind] += 1
        if counts[kind] > 12 or not r["stars"]:
            continue
        weight = (13 - counts[kind]) / 12
        feedback[r["key"]] = (r["stars"], weight)
        for tag in set(r["tags"] + r.get("themes", [])) - {"剧情", "经典", "电影", "图书", "小说", "文学"}:
            interests[kind, tag] += weight * (r["stars"] - 3)

    result = {}
    for r in rows:
        if r["status"] not in ("wish", "outside"):
            continue
        tags = set(r["tags"] + r.get("themes", []))
        score = sum(interests[r["kind"], t] for t in tags) / max(len(tags), 1)
        # An optional, explicitly curated connection, never the text of a review.
        link = r.get("focusFor", {})
        stars, weight = feedback.get(link.get("key"), (0, 0))
        if stars and stars == link.get("stars") and link.get("edition") == edition:
            score += 6 * weight
        if score:
            result[r["key"]] = round(score, 3)
    return result


def personal(rows, kinds, uncertain, is_demo, *, pairs=None, previous=None):
    icons = json.loads((ASSETS / "icons.json").read_text(encoding="utf-8"))
    pool = pair_pool(rows, pairs or ())
    edition = (previous or {}).get("edition", 0)
    weights = recent_weights(rows, edition)
    recent = (previous or {}).get("lastSpread", [])

    selected = opening_pairs(rows, pool, {} if is_demo else weights, recent)
    payload = dict(rows=rows, kinds=kinds, labels=KINDS, partial=uncertain, demo=is_demo,
                   related=representatives(rows), curated=bool(pairs), lastSpread=recent,
                   edition=edition,
                   pairs=selected, alternatives=[p for p in pool if p not in selected],
                   icons={k:base64.b64encode(v.encode()).decode() for k,v in icons.items()})
    data = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).replace("<", r"\u003c")
    script = "\n".join((ASSETS / name).read_text(encoding="utf-8") for name in ("theme.js", "duets.js", "film-filters.js", "journal.js"))
    return document("豆瓣手账 · 私人版",
                    '<main id="journal"></main><main id="library" hidden></main>'
                    '<noscript>请使用支持 JavaScript 的浏览器打开。</noscript>',
                    'const data='+data+';\n'+script, "duets.css")


def aggregate(rows, kinds):
    # This is the only input to poster(). Never include titles, tags, IDs or text fields.
    return {kind:Counter(int(r["date"][:4]) if r["date"] else 0 for r in rows
                         if r["kind"] == kind and r["status"] == "collect") for kind in kinds}


def annual(rows, kinds, uncertain, is_demo, year=None):
    # Only dated completions belong in the private retrospective. Never fetch artwork.
    completed = [r for r in rows if r["status"] == "collect"]
    items = []
    for row in completed:
        if not row["date"]:
            continue
        item = {k:row[k] for k in ("kind", "date", "title", "tags", "stars")}
        art = row.get("cover")
        if (isinstance(art, str) and len(art) < 1_334_000 and
                re.fullmatch(r"data:image/(?:jpeg|png|webp);base64,[a-zA-Z0-9+/]+={0,2}", art)):
            item["cover"] = art
        items.append(item)
    years = sorted({int(item["date"][:4]) for item in items}, reverse=True)
    if year is not None and year not in years:
        raise ValueError("所选年份没有带日期的已完成记录。可用年份：" + (", ".join(map(str, years)) or "无"))
    if not years:
        return document("年度报告", '<main><h1>年度报告</h1><p>没有带年份的已完成记录，暂时无法生成年度报告和海报。</p></main>')
    icons = json.loads((ASSETS / "icons.json").read_text(encoding="utf-8"))
    payload = dict(items=items, years=years, initial=year or years[0], kinds=kinds, labels=KINDS,
                   unknown=len(completed)-len(items), partial=uncertain, demo=is_demo,
                   icons={k:base64.b64encode(icons[k].encode()).decode() for k in
                          ("printer","download","book-open","film","music-2","chevron-down",
                           "chevron-left","chevron-right","star","refresh-cw","upload","check")})
    data = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).replace("<", r"\u003c")
    js = "\n".join((ASSETS / name).read_text(encoding="utf-8") for name in ("theme.js","ticket.js","annual.js"))
    return document("书影音年度报告 · 私人版",
                    '<main id="annual"></main><noscript>请使用支持 JavaScript 的浏览器打开。</noscript>',
                    "'use strict';\nconst report="+data+";\n"+js, "annual.css")


def poster(counts, incomplete, is_demo):
    years = sorted({year for c in counts.values() for year in c if year})
    peak = max([v for c in counts.values() for y,v in c.items() if y]+[1]) or 1
    heading = "书影音手账" if len(counts)==3 else "我的豆瓣手账"
    lead = "虚构示例" if is_demo else "已导入记录 · 覆盖未核实" if incomplete else "已导入记录"
    blocks = ['<main class="poster"><header><h1>'+heading+'</h1><span>'+lead+'</span></header><div class="stats">']
    for kind, tally in counts.items():
        _, done, _, _, unit = KINDS[kind]
        blocks.append(f'<div class="{kind}">{done}<div class="amount"><strong>{sum(tally.values())}</strong>{unit}</div></div>')
    blocks.append('</div><h2>历年足迹 <em>Year by year</em></h2>')
    for i in range(0,len(years),9):
        blocks.append('<div class="plot">')
        for year in years[i:i+9]:
            blocks.append('<div class="year"><div class="bars">')
            for kind, tally in counts.items():
                blocks.append(f'<i class="{kind}" style="height:{100*tally[year]/peak:.2f}%"><b>{tally[year]}</b></i>')
            blocks.append(f'</div><span>{year}</span></div>')
        blocks.append('</div>')
    blocks.append('<footer>按标记年份统计 · 未标年份 '+str(sum(c[0] for c in counts.values()))+' 条</footer></main>')
    return document("豆瓣手账 · 汇总", "".join(blocks))


def output_folder(path):
    path = path.expanduser().resolve()
    if path==ROOT or ROOT in path.parents or any((p/".git").exists() for p in (path,*path.parents)):
        raise ValueError("请使用 Skill 和 Git 仓库以外的私人目录")
    path.mkdir(mode=0o700, parents=True, exist_ok=True)
    return path


def save_reports(rows, kinds, uncertain, *, out=None, is_demo=False, year=None, pairs=None, previous=None):
    curated = read_rows(pairs)[0] if pairs else demo_pairs(rows) if is_demo else (previous or {}).get("curated")
    files = {"private.html":personal(rows,kinds,uncertain,is_demo,pairs=curated,previous=previous),
             "annual.html":annual(rows,kinds,uncertain,is_demo,year),
             "summary.html":poster(aggregate(rows,kinds),bool(uncertain),is_demo)}
    output = output_folder(out or Path.home()/".douban-journal"/dt.datetime.now().strftime("%Y%m%d-%H%M%S"))
    if any((output/name).exists() for name in files):
        raise ValueError("目标已有报告，请使用新目录")
    for name, content in files.items():
        with (output/name).open("x",encoding="utf-8",newline="\n") as stream:
            stream.write(content)
        print(output/name)
    return output


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for key in ("books","movies","music","candidates","covers","pairs"):
        parser.add_argument("--"+key, type=Path)
    parser.add_argument("--demo", action="store_true")
    parser.add_argument("--year", type=int, help="年度报告及海报初始年份，默认为最近有完成记录的一年")
    parser.add_argument("--out", type=Path)
    args = parser.parse_args()
    os.umask(0o077)
    save_reports(*collect(args), out=args.out, is_demo=args.demo, year=args.year, pairs=args.pairs)


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, csv.Error) as exc:
        sys.exit(str(exc))
