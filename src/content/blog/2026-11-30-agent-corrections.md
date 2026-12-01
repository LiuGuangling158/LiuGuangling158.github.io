---
title: 用户说“改看 1002”，Agent 还要记住什么？
description: 用三轮对话找出切换订单时应该失效的工具结果。
pubDate: 2026-11-30
category: AI技术
draft: false
---

第一轮问“1001 到哪了”，客服查到“已签收”。第二轮用户纠正：“说错了，改看 1002。”紧接着又补一句：“用中文简单说。”如果会话状态只把订单号改成 1002，上一轮的“已签收”还留着，Agent 就可能把真实查到的结果安到另一笔订单上。

## 给查到的事实带上它属于谁

这个练习只保存三样东西：当前订单、回复语言，以及上次查询返回的订单和状态。工具结果的归属可以在读取时核对，连迟到的旧回执也有办法识别。

```python
state = {"order": "1001", "language": "中文", "receipt": None}

def receive(order, status):
    if order == state["order"]:
        state["receipt"] = (order, status)

def select_order(order):
    if order != state["order"]:
        state["order"] = order
        state["receipt"] = None

def summary():
    receipt = state["receipt"]
    if receipt is None:
        return state["order"], "待查询"
    return receipt

receive("1001", "已签收")
assert summary() == ("1001", "已签收")
select_order("1002")
receive("1001", "已签收")  # 上一轮的回执迟到了
assert summary() == ("1002", "待查询")
receive("1002", "运输中")
assert summary() == ("1002", "运输中")
assert state["language"] == "中文"
```

中间那条“待查询”尤其重要。它给下一步工具调用留出了明确理由。如果只在最后测“1002 运输中”，新查询一旦成功就会覆盖旧数据，测试反而错过了最容易答错的窗口。

## 再多切换一次，边界就出来了

试着把操作顺序改成“1001 → 1002 → 1001”。第一次查询 1001 的旧回执，这时又能通过订单号检查。如果业务关心最新物流，仅核对订单号就不够了。可以为每次查询分配调用编号，把当前正在等待的编号存进状态；接收回执时同时核对这两个值。相同订单的两次查询也就能区分先后。

用户纠正订单号时，回复语言仍然有效，旧物流结论却已经失去依据。设计会话记忆时，可以对每个字段问一句：“用户改了哪项输入，这条信息就得重查？”答案比笼统地要求模型“记住上下文”更容易写成测试。
