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
    return dict(kind=kind, key=key, name=name, title=title, status=status,
                date="" if candidate else date_of(row), tags=labels(row),
                creator=field(row, "creator", "author", "director", "artist", "作者", "导演", "歌手"),
                stars=stars if status == "collect" else 0)


def demo():
    # Invented names, generated counts. Never sample from a real export.
    rows = []
    for k, kind in enumerate(KINDS):
        genres = (("航海", "推理", "城市", "漫画"), ("城市", "航海", "动画", "推理"),
                  ("器乐", "爵士", "民谣", "电子"))[k]
        for i, n in enumerate(((3, 8, 5, 12, 9, 16), (7, 5, 13, 4, 14, 11), (2, 6, 3, 7, 4, 8))[k]):
            for j in range(n):
                tag = genres[(j+k+i) % 4]
                rows.append(normalize(dict(title=("晴屿笔记", "长街放映室", "小港录音带")[k]+f" {i+1}.{j+1}",
                                           date=f"{2020+i}-{12-j%12:02d}-{20-j:02d}",
                                           tags=[tag], rating=3+(i+j)%3, status="collect"), kind))
        for j in range(9):
            rows.append(normalize(dict(title=("云上的邮局", "灯塔的第七夜", "雨天的铜管")[k]+f" {j+1}",
                                       tags=[genres[j%4]], status="wish"), kind))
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
    if args.candidates:
        names = {(r["kind"],r["name"]) for r in rows.values()}
        for item in read_rows(args.candidates)[0]:
            if not isinstance(item, dict) or item.get("kind") not in kinds:
                continue
            r = normalize(item,item["kind"],True)
            if r and r["key"] not in rows and (r["kind"],r["name"]) not in names:
                names.add((r["kind"],r["name"]))
                rows[r["key"]] = r
    if args.covers:
        assets(args.covers, rows.values())
    return list(rows.values()), kinds, warnings

def document(title, body, script=""):
    css = (ASSETS / "journal.css").read_text(encoding="utf-8")
    policy = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'"
    if script:
        digest = base64.b64encode(hashlib.sha256(script.encode()).digest()).decode()
        policy += "; script-src 'sha256-"+digest+"'"
    return ('<!doctype html><html lang="zh-CN"><meta charset="utf-8">'
            '<meta http-equiv="Content-Security-Policy" content="'+policy+'">'
            '<meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width,initial-scale=1">'
            '<title>'+html.escape(title)+'</title><style>'+css+'</style><body>'+body+
            ('<script>'+script+'</script>' if script else '')+'</body></html>')


def personal(rows, kinds, uncertain, is_demo):
    icons = json.loads((ASSETS / "icons.json").read_text(encoding="utf-8"))
    payload = dict(rows=rows, kinds=kinds, labels=KINDS, partial=uncertain, demo=is_demo,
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


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for key in ("books","movies","music","candidates","covers"):
        parser.add_argument("--"+key, type=Path)
    parser.add_argument("--demo", action="store_true")
    parser.add_argument("--out", type=Path, default=Path.home()/".douban-journal"/dt.datetime.now().strftime("%Y%m%d-%H%M%S"))
    args = parser.parse_args()
    os.umask(0o077)
    rows, kinds, uncertain = collect(args)
    output = output_folder(args.out)
    files = {"private.html":personal(rows,kinds,uncertain,args.demo),
             "summary.html":poster(aggregate(rows,kinds),bool(uncertain),args.demo)}
    if any((output/name).exists() for name in files):
        raise ValueError("目标已有报告，请使用新目录")
    for name, content in files.items():
        with (output/name).open("x",encoding="utf-8",newline="\n") as stream:
            stream.write(content)
        print(output/name)


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, csv.Error) as exc:
        sys.exit(str(exc))
