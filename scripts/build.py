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
    for key in ("work", "series", "adaptation", "reason"):
        if field(row, key):
            item[key] = field(row, key)[:300]
    if item.get("series") and re.fullmatch(r"[1-9]\d{0,3}", field(row, "part")):
        item["part"] = int(field(row, "part"))
    for key in ("themes", "moods"):
        values = labels({"tags": row.get(key)})
        if values:
            item[key] = separate_topics({"tags": values})["tags"]
    minutes = field(row, "minutes", "片长")
    if kind == "movie" and re.fullmatch(r"[1-9]\d{0,3}", minutes):
        item["minutes"] = int(minutes)
        source = field(row, "runtimeSource")
        if re.fullmatch(r"https://[a-zA-Z0-9.-]+/[^\s?#\\]*", source) and urlsplit(source).hostname:
            item["runtimeSource"] = source
    if field(row, "contrast", "opposingView") and field(row, "viewpoint"):
        item.update(contrast=field(row, "contrast", "opposingView")[:60], viewpoint=field(row, "viewpoint")[:100])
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
        if args.books or args.movies or args.music or args.candidates or args.covers:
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


def double_features(rows, curated=()):
    """Build an evidence-backed shortlist. Never pair by date or title alone."""
    def identities(r):
        return {(r["kind"], typ, r[typ]) for typ in ("name", "work") if r.get(typ)}

    def signals(row):
        for key in ("adaptation", "contrast"):
            if row.get(key):
                yield key, row[key]
        for key in ("themes", "tags", "moods"):
            for tag in row.get(key, []):
                if tag not in {"剧情", "经典", "电影", "图书", "动画", "漫画", "文学小说", "小说", "文学"}:
                    yield key, tag

    others = representatives(rows)
    eligible = {r["key"]: r for r in rows if r["kind"] in ("book", "movie") and r["key"] not in others
                and r["status"] != "outside" and r["stars"] not in (1, 2)}
    used, topics, pairs = set(), set(), []

    def add(book, movie, item):
        ids = identities(book) | identities(movie)
        if used.isdisjoint(ids):
            used.update(ids)
            pairs.append(item)

    for item in curated:
        if len(pairs) >= 6:
            break
        if item["book"] in eligible and item["movie"] in eligible:
            add(eligible[item["book"]], eligible[item["movie"]], item)
    # Keep a few representatives per signal and status; don't compare every book with every film.
    ordered = sorted(eligible.values(), key=lambda r: (r["stars"], r["date"]), reverse=True)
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
                    if key == "contrast" and book["viewpoint"] == film["viewpoint"]:
                        continue
                    score = {"adaptation": 40, "contrast": 35, "themes": 10, "moods": 5, "tags": 0}[key]
                    score += book["stars"] + film["stars"] + 8 * ((book["status"] == "wish") != (film["status"] == "wish"))
                    candidates.append((score, key, topic, book, film))
    for _, key, topic, b, f in sorted(candidates, key=lambda c: c[0], reverse=True):
        if len(pairs) >= 6:
            break
        if topic in topics or not used.isdisjoint(identities(b) | identities(f)):
            continue
        topics.add(topic)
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
            note = f"两部作品都标注了「{topic}」。试着对照《{b['title']}》的文字节奏和《{f['title']}》的镜头节奏。"
        elif b["stars"] == 5 and f["status"] == "wish":
            title = "从五星图书到想看的电影"
        elif f["stars"] == 5 and b["status"] == "wish":
            title = "从五星电影到想读的书"
        add(b, f, dict(book=b["key"], movie=f["key"], theme=theme, title=title, note=note))
    return pairs


def personal(rows, kinds, uncertain, is_demo, *, pairs=None):
    icons = json.loads((ASSETS / "icons.json").read_text(encoding="utf-8"))
    payload = dict(rows=rows, kinds=kinds, labels=KINDS, partial=uncertain, demo=is_demo,
                   related=representatives(rows),
                   pairs=double_features(rows) if pairs is None else pairs,
                   icons={k:base64.b64encode(v.encode()).decode() for k,v in icons.items()})
    data = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).replace("<", r"\u003c")
    script = (ASSETS / "journal.js").read_text(encoding="utf-8")
    return document("豆瓣手账 · 私人版",
                    '<main id="journal"></main><main id="library" hidden></main>'
                    '<noscript>请使用支持 JavaScript 的浏览器打开。</noscript>',
                    'const data='+data+';\n'+script)


def aggregate(rows, kinds):
    # This is the only input to poster(). Never include titles, tags, IDs or text fields.
    return {kind:Counter(int(r["date"][:4]) if r["date"] else 0 for r in rows
                         if r["kind"] == kind and r["status"] == "collect") for kind in kinds}


def annual(rows, kinds, uncertain, is_demo, year=None):
    # Only dated completions belong in the private retrospective. No keys, covers or wish lists.
    completed = [r for r in rows if r["status"] == "collect"]
    items = [{k:r[k] for k in ("kind", "date", "title", "tags", "stars")} for r in completed if r["date"]]
    years = sorted({int(item["date"][:4]) for item in items}, reverse=True)
    if year is not None and year not in years:
        raise ValueError("所选年份没有带日期的已完成记录。可用年份：" + (", ".join(map(str, years)) or "无"))
    if not years:
        return document("年度报告", '<main><h1>年度报告</h1><p>没有带年份的已完成记录，暂时无法生成年度报告和海报。</p></main>')
    icons = json.loads((ASSETS / "icons.json").read_text(encoding="utf-8"))
    payload = dict(items=items, years=years, initial=year or years[0], kinds=kinds, labels=KINDS,
                   unknown=len(completed)-len(items), partial=uncertain, demo=is_demo,
                   icons={k:base64.b64encode(icons[k].encode()).decode() for k in
                          ("printer","download","book-open","film","music-2","chevron-down")})
    data = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).replace("<", r"\u003c")
    js = "\n".join((ASSETS / name).read_text(encoding="utf-8") for name in ("ticket.js","annual.js"))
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


def save_reports(rows, kinds, uncertain, *, out=None, is_demo=False, year=None):
    files = {"private.html":personal(rows,kinds,uncertain,is_demo),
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
    for key in ("books","movies","music","candidates","covers"):
        parser.add_argument("--"+key, type=Path)
    parser.add_argument("--demo", action="store_true")
    parser.add_argument("--year", type=int, help="年度报告及海报初始年份，默认为最近有完成记录的一年")
    parser.add_argument("--out", type=Path)
    args = parser.parse_args()
    os.umask(0o077)
    save_reports(*collect(args), out=args.out, is_demo=args.demo, year=args.year)


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, csv.Error) as exc:
        sys.exit(str(exc))
