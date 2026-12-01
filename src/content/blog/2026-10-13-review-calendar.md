---
title: 晚上十一点半复习，明天零点就该提醒吗？
description: 用一个跨午夜样本，分清学习计划中的自然日和经过时长。
pubDate: 2026-10-13
category: 编程学习记录
draft: false
---

“明天复习”写进代码之前，先看一眼钟。假如周二 23:30 刚学完，周三 00:10 打开复习页，只过去了 40 分钟。学习日历已经翻页，计时器却还差 23 小时 20 分钟。哪一个结果符合页面上的承诺？

## 用同一组时间跑两种判断

```python
from datetime import datetime, timedelta, timezone

local_zone = timezone(timedelta(hours=8))
finished = datetime(2026, 10, 13, 23, 30, tzinfo=local_zone)
opened = datetime(2026, 10, 14, 0, 10, tzinfo=local_zone)

due_date = finished.date() + timedelta(days=1)
due_instant = finished + timedelta(hours=24)
print("日历任务已到期", opened.date() >= due_date)
print("24 小时间隔已满", opened >= due_instant)
print("实际过去分钟", int((opened - finished).total_seconds() / 60))
```

输出依次是 True、False、40。这个例子固定使用 UTC+8，方便把注意力放在午夜边界。比较从上午十点到次日上午十点，两条判断都会通过，很难发现需求里有两种意思。

## 看看任务到底在向谁承诺时间

“明天的学习清单”通常适合记录一个日期。学生第二天起床，无论几点打开页面，都能看到当天的任务。“两次测验至少间隔 24 小时”则适合记录一个带时区的到期时刻。如果把两者都塞进一个名叫 `next_review` 的字段，下次写提醒逻辑时还得猜它表达什么。

还有个容易忽略的输入：如果数据库存的是 UTC，应该先换到学习者采用的时区再取日期。可以把样例时间换成 UTC 后打印日期；这里两次动作都会落到 UTC 的 10 月 13 日，午夜翻页的信息就丢了。一个跨午夜样本，加上一句写清楚的界面文案，比到处补“加一天”的判断更容易验收。
