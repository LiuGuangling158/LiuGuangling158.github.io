---
title: Agent 同时查两笔订单，先回来的结果属于谁？
description: 故意调换两份工具回执的顺序，检查并行调用如何串单。
pubDate: 2026-10-19
category: AI技术
draft: false
---

用户问：“1001 和 1002 哪笔已经签收？”Agent 一次发出两个只读查询。先发的是 1001，先返回的却可能是 1002。若按列表位置拼装结果，最终文字可以很流畅，订单和物流状态却恰好对调。

## 做一个一定会乱序的小实验

这里直接写下回执抵达的顺序。这样每次运行都能复现问题，也不用靠网络延迟碰运气。

```python
calls = [("call-a", "1001"), ("call-b", "1002")]
receipts = [("call-b", "已签收"), ("call-a", "运输中")]

by_position = [(order, status) for (_, order), (_, status) in zip(calls, receipts)]
assert by_position == [("1001", "已签收"), ("1002", "运输中")]

def join_results(calls, receipts):
    orders = dict(calls)
    found = {}
    for call_id, status in receipts:
        if call_id not in orders or call_id in found:
            raise ValueError(f"无法配对的回执 {call_id}")
        found[call_id] = status
    return [(order, found.get(call_id, "待返回")) for call_id, order in calls]

assert join_results(calls, receipts) == [("1001", "运输中"), ("1002", "已签收")]
assert join_results(calls, receipts[:1]) == [("1001", "待返回"), ("1002", "已签收")]
```

第一条断言故意固定了错误结果，方便看清位置配对会怎样串单。修正后的函数先按调用编号归位，再按用户提问的订单顺序展示。即使只收到一份回执，它也能明确指出还有哪一笔在等。

## 能不能直接拿订单号当键

如果每笔订单只查物流，一眼看过去也够用。现在把问题改成“1001 发货了吗，退款到哪一步了？”同一个订单号会触发物流和退款两次调用。如果字典里只有订单号，后写入的结果可能盖掉先写入的那份。调用编号能代表这一次具体请求，订单号则保留在请求参数中，最后展示时再取出来。

这个练习假定发起方给每次调用分配唯一编号，并把重复回执当作异常。如果使用的消息通道允许重复投递，还应给重复情况定一条明确规则。例如，同编号且内容一致可以忽略；同编号却有两份不同结果时，留下两份回执供排查。
