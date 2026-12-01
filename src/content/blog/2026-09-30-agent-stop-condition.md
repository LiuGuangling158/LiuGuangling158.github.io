---
title: 物流没更新，Agent 为什么又查了三遍？
description: 用两组物流回执给 Agent 循环设计可验证的停止条件。
pubDate: 2026-09-30
category: AI技术
draft: false
---

用户问：“包裹到哪了？”物流工具返回“运输中，最近扫描时间 14:20”。Agent 觉得位置还不够具体，又查一次，拿到完全相同的回执。第三次调用之前，它究竟在等哪条新信息？

## 把“有进展”写成一个能观察的变化

做个离线练习：假设任务是检查包裹是否签收，工具每次给出状态和物流事件编号。我们允许一次运行读取少量回执；遇到重复事件就交回最新状态。这个规则适合即时查询。需要持续追踪包裹时，可以另设定时任务，等下一次物流更新。

```python
def check_delivery(receipts, budget):
    seen = set()
    latest = None
    for _ in range(budget):
        receipt = next(receipts, None)
        if receipt is None:
            return "回执已读完", latest
        event_id, latest = receipt
        if latest == "已签收":
            return "已完成", latest
        if event_id in seen:
            return "没有新事件", latest
        seen.add(event_id)
    return "已达查询上限", latest

same = iter([("scan-1", "运输中")] * 3)
changed = iter([("scan-1", "运输中"), ("scan-2", "已签收")])
assert check_delivery(same, 3) == ("没有新事件", "运输中")
assert next(same) == ("scan-1", "运输中")
assert check_delivery(changed, 3) == ("已完成", "已签收")
```

第二条断言容易漏掉：第三份回执还在迭代器里，说明循环确实少查了一次。只断言最终输出“运输中”，即使程序把三份回执全部读完，测试也能通过。

## 停止原因决定最后一句话

“没有新事件”可以回复“最近一次更新显示运输中”；“已达查询上限”只能说明本轮检查结束。如果每次都把停止写成“任务成功”，后续统计就会把尚未签收的包裹也算成已完成。

事件编号的含义同样值得核对。如果工具每次都生成新的**请求编号**，用它判重永远看不到重复。可以把样例里的编号改成每次不同、状态始终为“运输中”，观察循环最终走到上限。业务事件和请求次数在这里回答的是两个问题。
