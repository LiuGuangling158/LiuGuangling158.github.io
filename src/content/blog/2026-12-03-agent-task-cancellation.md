---
title: Agent 查询超时后的任务取消与连接释放
description: 用 asyncio.Event 固定执行顺序，观察等待结束、取消请求和清理完成三个时刻。
pubDate: 2026-12-03
category: AI技术
draft: false
---

昨天的物流查询实验有一个简化条件：分配给工具的 400 毫秒耗尽后，它立即交还控制权。接入异步客户端时，还需要确认另一件事。页面已经显示“本次未取得物流状态”，负责读取回执的协程可能仍在等待，并继续占用连接池名额。[前篇：Agent 串行工具调用的超时预算](/blog/2026-12-02-agent-deadline/)

如果连接池只有一个名额，这个差别很直观。即使第一位用户已经收到超时提示，第二次查询仍可能排在第一次查询后面。这次实验只观察本地任务与共享资源的状态，不接入真实物流服务。

## 在任务持有资源时结束等待

下面用一把异步锁代表唯一的连接名额。查询取得锁后，会一直等到收到回执。主协程先确认查询已经取得资源，再用零超时检查它是否完成。这样可以准确观察超时发生的那个位置，不必依靠几次恰好错开的 sleep。

```python
import asyncio


async def experiment():
    slot = asyncio.Lock()
    acquired = asyncio.Event()
    receipt = asyncio.Event()
    cleanup_started = asyncio.Event()
    allow_release = asyncio.Event()

    async def query():
        async with slot:
            acquired.set()
            try:
                await receipt.wait()
            finally:
                cleanup_started.set()
                await allow_release.wait()

    task = asyncio.create_task(query())
    await acquired.wait()

    done, pending = await asyncio.wait({task}, timeout=0)
    assert not done and task in pending
    print("等待结束", task.done(), slot.locked())

    task.cancel()
    await cleanup_started.wait()
    print("进入清理", task.done(), slot.locked())

    allow_release.set()
    try:
        await task
    except asyncio.CancelledError:
        pass
    print("清理完成", task.cancelled(), slot.locked())
    assert task.cancelled() and not slot.locked()


asyncio.run(experiment())
```

实验得到三行输出。前两行的布尔值依次表示“任务已结束”和“资源被占用”。最后一行检查任务是否以取消状态结束。

```text
等待结束 False True
进入清理 False True
清理完成 True False
```

第一行出现时，调用方已经从 `asyncio.wait` 返回，查询还停在 `receipt.wait()`。第二行尤其容易忽略：`cancel()` 已经调用，协程也已进入 `finally`，连接名额仍然被它占用。直到清理逻辑返回、退出 `async with slot`，下一次查询才有机会取得资源。实验中的 `allow_release` 仅用于把这个中间状态固定下来；真实客户端在这个位置可能需要关闭响应流或归还连接。

## 超时配置影响调用方何时返回

选择 `asyncio.wait` 是为了保留一个可观察的待处理任务。这个接口到期后返回已完成和待处理两组任务，调用方可以决定如何处理后者。若改用 `asyncio.wait_for` 包住同一个查询，超时时它会请求取消，并等待被取消的任务结束。清理耗时会计入调用方实际经历的等待时间。[Python asyncio 等待与超时文档](https://docs.python.org/3/library/asyncio-task.html#asyncio.wait_for)

这一区别也影响实验写法。如果只把上面的等待语句换成 `await asyncio.wait_for(task, ...)`，同时保留手动放行清理的设计，主协程可能一直等着查询退出，而查询一直等着主协程设置 `allow_release`。要测量这种情况，应让另一个协程负责解除清理阻塞。否则测到的是测试自身的相互等待。

## 哪个时刻可以记作结束

对一次实际的只读查询，我会把“向用户返回超时提示”和“本地任务已退出”分别记时。前者用于核对页面响应延迟，后者用于解释连接池为什么仍然繁忙。两者之间的间隔如果持续增长，就可以进一步检查任务是否收到取消请求，以及响应流关闭用了多久。只看页面耗时，两种延迟会混在同一条成功返回的日志里。

这个实验能确认本地锁已经释放。对于已经发出的远端请求，能否停止服务端计算取决于对方协议以及服务端如何处理断开连接。没有远端确认时，日志写到“本地查询已退出”就足够准确。再进一步声称“物流服务已停止处理”，现有观测还缺少依据。
