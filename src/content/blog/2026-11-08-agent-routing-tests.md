---
title: 客服又说“没听懂”？用三条测试守住异常分支
description: 给客服路由写一个离线小实验，分别检查信息缺失、超时和查询成功。
pubDate: 2026-11-08
category: 编程学习记录
draft: false
---

回看 9 月那篇《订单没查成，客服却说“没听懂”》，最值得留下来的测试题是：用户已经把订单号说清楚了，查询服务却出了故障，这时还应该追问订单号吗？

## 给三种情况各起一个名字

用一个很小的订单查询函数做练习。输入为空时，下一步该向用户要订单号。输入完整但查询超时时，界面应该提示稍后再试。拿到物流信息时，才进入展示结果的分支。这里用短字符串代表页面接下来要做的事，这样文案改几个字也不会弄坏测试。

```python
import unittest
from unittest.mock import Mock

def route(order_id, lookup):
    if not order_id.strip():
        return "ask_order_id"
    try:
        lookup(order_id)
    except TimeoutError:
        return "try_later"
    return "show_result"

class OrderRouteTest(unittest.TestCase):
    def test_blank_id(self):
        lookup = Mock()
        self.assertEqual(route("  ", lookup), "ask_order_id")
        lookup.assert_not_called()

    def test_timeout(self):
        lookup = Mock(side_effect=TimeoutError())
        self.assertEqual(route("1001", lookup), "try_later")
        lookup.assert_called_once_with("1001")

    def test_success(self):
        lookup = Mock(return_value={"status": "已发货"})
        self.assertEqual(route("1001", lookup), "show_result")

if __name__ == "__main__":
    unittest.main()
```

## 故意改坏一行

把超时分支的返回值改成 `ask_order_id`，再运行脚本。三个用例里，只有 `test_timeout` 应该变红。这个失败说得很具体：同一个订单号已经送到了查询函数，错误发生在等结果的时候，继续追问用户只会让人把同一句话再说一遍。

空输入用例还有一个容易漏的断言。即使页面最后展示“请填写订单号”，如果后台已经拿着空字符串查过一次，页面看起来对，调用顺序仍然有问题。`assert_not_called()` 就是为这一步留的。

这里的替身只模拟了成功和超时。9 月原文记录的实际故障是鉴权失败。把练习迁回项目时，可以取客户端实际抛出的鉴权异常另写一条用例，约定它进入服务配置错误分支；普通用户重填订单号或反复重试，都无法修复密钥配置。[Python unittest 文档](https://docs.python.org/3/library/unittest.html)
