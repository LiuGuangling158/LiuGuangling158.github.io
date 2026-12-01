---
title: 博客翻到第二页，怎么又见到了上一篇？
description: 在 SQLite 里插入一篇新文章，比较偏移量和游标翻页的结果。
pubDate: 2026-11-12
category: 编程学习记录
draft: false
---

想象一个按最新发布时间倒序排列的博客列表，每页两篇。第一页看见 D、C。点“下一页”之前，作者刚发了 E。此时数据库里的顺序是 E、D、C、B、A。跳过前两行，第二页又从 C 开始了。

## 让数据库把两种第二页都打出来

```python
import sqlite3

db = sqlite3.connect(":memory:")
db.execute("CREATE TABLE posts (id INTEGER PRIMARY KEY, day TEXT, title TEXT)")
db.executemany("INSERT INTO posts VALUES (?, ?, ?)", [
    (1, "2026-11-01", "A"), (2, "2026-11-02", "B"),
    (3, "2026-11-03", "C"), (4, "2026-11-03", "D"),
])
order = " ORDER BY day DESC, id DESC LIMIT 2"
first = db.execute("SELECT day, id, title FROM posts" + order).fetchall()
print("第一页", [row[2] for row in first])
db.execute("INSERT INTO posts VALUES (5, '2026-11-04', 'E')")
print("跳过两行", db.execute("SELECT title FROM posts" + order + " OFFSET 2").fetchall())
day, post_id, _ = first[-1]
print("从 C 之后读", db.execute(
    "SELECT title FROM posts WHERE (day, id) < (?, ?)" + order, (day, post_id)
).fetchall())
db.close()
```

偏移量得到 C、B；拿着第一页最后一条记录的日期和编号去查，得到 B、A。这里有个刻意安排的小细节：C、D 是同一天发布的。数据库需要第二个排序字段，才能在日期相同时确定谁先出现。

## 为什么游标要把两个字段一起带上

把每页数量改成一条，第一页只看到 D。如果下一页用“日期早于 11 月 3 日”来筛，同一天的 C 就直接消失了。保存完整的 `(day, id)`，才能表达“比 D 早，或者同一天但编号更小”。

这是动态列表的练习。对一次构建就固定下来的静态博客归档，直接生成页码链接已经够用。等列表接入持续更新的数据源，再用这个例子决定需要哪种阅读体验：接着上次读到的位置往下翻，还是每次查看最新排序里的第几页。
