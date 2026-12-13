# 豆瓣手账 · Douban Journal

把自己的豆瓣记录做成一份可以翻阅的离线手账。总览、年度并排柱状图、月份明细、题材偏好、按标签推荐、最近标记、星级和随笔在同一页。可搜索作品索引。没有音乐也可以只做书影，甚至只做一种媒介。

**下载的是生成工具，不是任何人的豆瓣记录。** 不需要搭建网站。非豆瓣官方项目。

## 用 Agent 开始

把本仓库地址交给支持 Agent Skills 的本地助手：

> 请安装 https://github.com/GREEN188/douban-journal 这个 Skill。先用虚构数据演示，不登录豆瓣。

也可以下载 ZIP，将解压后包含 `SKILL.md` 的目录改名为 `douban-journal`，放到助手的 Skills 目录（例如 Codex 的 `~/.codex/skills/`），重新启动助手。

试过后，在自己电脑上问：

> 用 $douban-journal 把我的豆瓣读过、想读、看过和想看做成交互手账，再生成只含汇总的打印版。只在本机处理，不上传。我会自己完成登录。

登录导出需要另装 [douban-cli](https://github.com/Marvae/douban-cli)，第三方工具会访问豆瓣并在本机缓存登录状态，**不是只读权限的令牌**。用户自己确认是否信任，自己运行 `douban login`，核对当前账号和默认导出对象。这个 Skill 仅使用导出，不改豆瓣账号。也可跳过登录，直接使用已有导出。音乐仅支持导入本地条目元数据。

## 不用 Agent 也可以

Python 3.9+，生成器无第三方依赖。在本仓库目录执行：

```sh
python3 -B scripts/build.py --demo
python3 -B scripts/build.py --books /path/to/books.json --movies /path/to/movies.json
```

把示例路径换成自己的文件。默认输出到主目录的 `.douban-journal/时间戳/`。可指定 `--out` 为新的私人目录，不能放在 Git 仓库或 Skill 里。不会覆盖已有报告。导出本身可能包含评论和私密收藏，请留在本地且避免共享同步目录。

| 输出 | 用途 |
| --- | --- |
| `private.html` | 私人版，双击即可交互，包含标题、评分、日期、标签等明细。没有加密，不要分享。 |
| `summary.html` | 只含完成数量、年份分布及统计范围提示，无脚本，不含愿望单、标题、标签、评分或 ID。 |

需要 PDF 时，打开 **summary.html**，选择「打印 → 另存为 PDF」，关闭页眉页脚，按需勾选背景图形。数字也可能识别个人，分享前检查成品及 PDF 文档属性。不要把整份私有手账直接打印或发布。

## 数据格式

- `--books`、`--movies`、`--music` 均为可选，真实模式至少传一个。每个文件一种媒介，UTF-8 JSON 数组、带 `items` 或 `records` 的导出对象、CSV 或 TSV。可在新建的私人目录里用 `douban book export -o books.json` 和 `douban export -o movies.json` 导出书和影视。先用 `--help` 核对本机版本。
- 最少两列 `title,status`，状态为 `collect/wish/do` 或对应的中文标记。可选 `id,date,rating,tags,creator`，评分为自己的 1 至 5 星，日期用 YYYY-MM-DD，标签用分号分隔或 JSON 数组。缺少标签时不猜。没有明确完整性信息的输入会注明覆盖未核实。
- 可选 `--candidates` 提供另一个 JSON 数组或 CSV，使用 `kind,title,tags`，kind 为 book、movie 或 music。推荐按完成记录中的标签及星级排序，重复名称可能因译名或版本误判。可选 `--covers` 指向自己的图片目录，文件名为 `book-数字ID.jpg`、`movie-数字ID.png` 等，每张最多 1 MB。默认不请求网络封面。
- 虚构 CSV 示例：

```csv
title,status,date,rating,tags
纸页上的港湾,读过,2024-06-15,5,旅行;随笔
玻璃风向标,想读,2025-04-17,,随笔
```

## 隐私边界

生成器不发网络请求。不会打包账号 ID、导出里的原始短评或远程图片地址。新写的评分与随笔使用当前浏览器本地存储，可能因清理、改名、移动文件或换设备丢失，且不回写到豆瓣，汇总页仅代表生成时的快照。使用不同用户时请用独立目录和浏览器配置。云端助手可能处理你交给它的文件或终端输出；有严格保密要求时请独立运行脚本，别把数据贴进聊天、Issue 或 PR。

测试：`python3 -B -m unittest discover -s tests`。图标来自 Lucide，授权说明见 [assets/LUCIDE-LICENSE](assets/LUCIDE-LICENSE)。
