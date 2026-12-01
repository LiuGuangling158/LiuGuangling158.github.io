---
title: 复习按钮点了两下，学习次数该加几次？
description: 用 SQLite 重放三次请求，检查一次复习如何只记一笔。
pubDate: 2026-11-22
category: 编程学习记录
draft: false
---

做复习卡片时，有个很容易在演示里漏掉的动作：点下“完成”，页面一直在转，于是又点了一次。如果两次请求都到了数据库，同一次复习可能会被算两遍。反过来，如果直接规定“一张卡只能记一次”，明天认真复习的那次也会被吞掉。

## 先分清卡片和动作

假设卡片编号是 `rag-07`。今天第一次点击时，为这次复习动作生成编号 `review-a`。网络重试沿用它。明天再复习同一张卡时，生成新编号 `review-b`。数据库需要区分的是这两个动作。

下面的脚本把数据库放在内存里，同一张卡依次收到“首次提交、同一动作重发、另一次复习”三次请求。

```python
import sqlite3

db = sqlite3.connect(":memory:")
db.execute("""
    CREATE TABLE reviews (
        event_id TEXT PRIMARY KEY NOT NULL,
        card_id TEXT NOT NULL
    )
""")
for event_id in ["review-a", "review-a", "review-b"]:
    with db:
        db.execute("""
            INSERT INTO reviews (event_id, card_id) VALUES (?, ?)
            ON CONFLICT(event_id) DO NOTHING
        """, (event_id, "rag-07"))
    count, = db.execute(
        "SELECT COUNT(*) FROM reviews WHERE card_id = ?", ("rag-07",)
    ).fetchone()
    print(event_id, count)
db.close()
```

次数依次是 1、1、2。唯一约束加在动作编号上，第二次请求撞到已有编号时跳过插入，第三次仍能正常落库。每次从事件表计数，也省掉了维护另一份累计值的麻烦。[SQLite UPSERT 文档](https://www.sqlite.org/lang_upsert.html)

## 为什么禁用按钮还不够

设想服务端已经写入第一条记录，只是响应在路上丢了。页面重新打开后，按钮当然可以恢复可点；此时能否识别重试，取决于客户端是否保留了待确认动作的编号。如果每次发 HTTP 请求时才生成编号，两次请求看起来就像两次独立学习。

这个小实验还藏着一个前提：同一个动作编号总是配同一张卡。可以把第二次请求的卡片改成另一张，观察数据库依然会跳过它。接入真实接口时，遇到已存在的编号，应核对原记录的卡片和所属用户；内容冲突时返回明确错误，才不会向用户确认一条实际没保存的复习记录。
