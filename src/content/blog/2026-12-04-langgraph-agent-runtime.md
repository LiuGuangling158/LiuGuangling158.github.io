---
title: LangGraph 技术拆解：一次人工审批如何跨进程恢复
description: 从运行时、检查点和业务写入三层拆解 LangGraph，通过三组本地实验分析人工审批、故障恢复和重复执行的边界。
pubDate: 2026-12-04
category: AI技术
draft: false
---

一篇待审稿件获得批准，发布服务已经写入记录，Agent 却在保存回执之前报错。此时有两个看似矛盾、实际都准确的结论：业务库里已经有这次发布，工作流里还留着一个未完成的发布节点。运维人员重启服务后，哪一方决定接下来要做什么？

本文选取 LangChain 团队开源的 **LangGraph**。它是面向有状态 Agent 的编排框架，开发者用 Python 定义状态、节点和执行路径，再选择保存运行进度的方式。选择它的原因很具体：框架的“可恢复执行”能够用一次有意安排在写入之后的故障来检验。实际运行中，发布节点被调用两次，业务表只新增一行。前一个现象来自运行时的恢复机制，后一个结果来自实验中单独设置的数据库约束。[LangGraph 项目仓库](https://github.com/langchain-ai/langgraph)

## 产品定位：模型调用之间的那段程序

考虑一个编辑 Agent。模型可以检索参考资料、起草文本、根据意见修改措辞；当编辑决定发布时，系统还要回答几个不适合交给模型推断的问题：编辑批准的是哪一版？批准动作是否已经收到？上次退出前，发布接口究竟执行到了哪里？

用一个带工具调用的循环可以完成起草。困难出现在运行跨越一次进程生命周期之后。如果编辑第二天才回来，原调用栈已经不存在；如果模型已经生成一篇长稿，整轮重跑既会重复付费，也可能生成另一篇内容。这时，把候选稿版本写成可保存的状态，把等待审核设为单独节点，就能让恢复位置和重新生成的范围都有明确依据。

这也解释了为什么下面的实验刻意拿掉模型。模型最有价值的部分是生成候选稿；本次要测的是候选稿确定之后的执行语义。把候选版本固定为 `C/v1`，每次运行遇到的输入一致，才能将重复写入归因到具体节点。实验无需模型密钥，结果也不能用于评价任何模型的写作质量。

## 运行时拆解：状态、调度与持久化

在本例的图中，入口进入 `review` 节点。批准后沿条件边进入 `publish`；拒绝后直接结束。图状态只有三个字段：候选版本、审批结果和发布回执。字段少有一个好处：审批通过但尚无回执，可以直接从状态读出来。只保存一句“正在处理”的对话摘要，恢复程序就得猜这句话发生在写入之前还是之后。

| 对象 | 在实验中的职责 | 排查时能回答的问题 |
| --- | --- | --- |
| 图状态 | 保存版本、决定和回执 | 这次运行已经确认了哪些事实？ |
| 节点与条件边 | 执行审核、写入和分支选择 | 哪段代码可能再次执行？ |
| 检查点及线程编号 | 按 `thread_id` 找回图的进度 | 新进程应恢复哪一次运行？ |
| 业务库 | 保存已经生效的发布记录 | 这个版本实际发布过几次？ |

从执行模型看，编译后的图由 Pregel 运行时调度。运行时按步选择应执行的节点，收集它们提交的更新，再把更新提供给后续步骤。同一步内并行执行的节点读取该步开始时可见的数据。对开发者的直接影响是，若一个校验依赖另一个节点刚生成的候选稿，应把依赖写进执行顺序；不能寄希望于并行节点刚好按某个先后次序完成。[官方运行时说明](https://docs.langchain.com/oss/python/langgraph/pregel)

检查点保存某个线程的运行进度。本例用 SQLite 将它落盘，每条命令结束后都关闭连接、退出 Python，下条命令再重新编译同一张图。跨线程共享的编辑偏好则属于另一类数据。比如“默认使用中文标题”可以供多个稿件复用，“A/v1 已获批准”只能绑定这次候选版本。混用两者，会把一次批准误当成长期授权。[官方持久化说明](https://docs.langchain.com/oss/python/langgraph/persistence)

## 源码中的关键细节：中断节点会重新进入

在实测版本的 `langgraph/types.py` 中，`interrupt()` 会取得当前任务内的中断序号，检查有无可匹配的恢复值。首次执行到该位置、没有可用值时，它通过 `GraphInterrupt` 将控制权交回运行时。外部提交恢复值后，运行时重新进入这个节点；再次执行到对应的中断调用时，程序才能取得审核决定并继续。这个过程可以直接用中断前的一条打印语句观察。[官方中断说明](https://docs.langchain.com/oss/python/langgraph/interrupts)

这一行为决定了节点应如何划分。若在中断前按本地时间生成一个新版本号，恢复时可能生成另一个编号；若在同一位置发送审核邮件，恢复时可能再发送一次。更稳妥的设计是先生成并保存固定的候选版本，再进入只负责展示与接收意见的审核节点。一个节点里安排多次中断时，它们的调用顺序同样属于恢复协议的一部分。调整审核流程时应同时考虑已停在旧流程中的任务。

## 三组实验与实际结果

环境为 Windows、Python 3.12.14、LangGraph 1.2.25、SQLite 适配器 3.1.3。检查点库与业务库使用两个文件。程序为每次图调用显式设置同步持久化，并用不同线程编号分别测试批准、拒绝和写入后故障。下表中的新增行数来自实际数据库操作；发布仅表示样本业务库中新增记录。

| 路径 | 首次运行 | 后续进程的实际观测 | 最终业务记录 |
| --- | --- | --- | --- |
| A · 批准 | 停在 review，状态只有 A/v1 | 再次打印 review，发布插入 1 行，图结束 | A/v1 一条 |
| B · 拒绝 | 停在 review，状态只有 B/v1 | 再次打印 review，审批结果为 False，未进入发布节点 | 无 |
| C · 写入后报错 | 停在 review，状态只有 C/v1 | 批准后插入 1 行并抛错；新进程恢复发布节点，插入 0 行，图结束 | C/v1 一条 |

A 路径中，两次打印相同版本很有辨识度。初次调用结束时，快照的 `next` 是 `('review',)`；批准后变为 `()`，状态增加批准决定和回执。B 路径也得到空的 `next`，却没有发布回执。可见“没有待运行节点”仅说明流程结束。展示业务结果仍需读取审批决定，否则拒绝也会被界面显示为发布成功。

C 路径把故障放在一个通常难以稳定复现的位置：SQLite 事务已经提交，节点尚未返回回执。恢复进程以相同的线程编号和空输入继续运行，直接进入发布节点；日志里没有第三次审核。第二次执行插入时，业务表的版本唯一键发生冲突，实际新增零行。最终查询两个业务版本，结果为 A/v1 和 C/v1。把节点调用次数和业务生效次数分开记录，才能解释故障期间究竟发生了什么。

## 复现：七次独立启动，一个持久化目录

在空目录中将以下代码保存为 `review.py`。两个数据库文件都在当前目录创建。每个线程编号代表一份候选稿，程序仅操作本地实验数据。

```python
import sqlite3
import sys
from contextlib import closing
from typing import TypedDict

from langgraph.checkpoint.sqlite import SqliteSaver
from langgraph.graph import END, START, StateGraph
from langgraph.types import Command, interrupt


class Draft(TypedDict, total=False):
    revision: str
    approved: bool
    receipt: str


def review(draft):
    print("review", draft["revision"], flush=True)
    answer = interrupt({"revision": draft["revision"]})
    return {"approved": answer == "approve"}


def publish(draft):
    revision = draft["revision"]
    with closing(sqlite3.connect("publications.db")) as db, db:
        db.execute("CREATE TABLE IF NOT EXISTS releases (revision TEXT PRIMARY KEY)")
        change = db.execute(
            "INSERT INTO releases VALUES (?) ON CONFLICT(revision) DO NOTHING",
            (revision,),
        )
        print("publish: inserted", change.rowcount)
    if action == "fail":
        raise RuntimeError("simulated failure after commit")
    return {"receipt": revision}


def route(draft):
    return "publish" if draft["approved"] else END


thread, action = sys.argv[1:]
config = {"configurable": {"thread_id": thread}}
builder = StateGraph(Draft)
builder.add_node("review", review)
builder.add_node("publish", publish)
builder.add_edge(START, "review")
builder.add_conditional_edges("review", route, ["publish", END])
builder.add_edge("publish", END)

with SqliteSaver.from_conn_string("checkpoints.db") as saver:
    graph = builder.compile(checkpointer=saver)
    if action == "start":
        payload = {"revision": thread + "/v1"}
    elif action == "retry":
        payload = None
    elif action in {"approve", "reject", "fail"}:
        payload = Command(resume="reject" if action == "reject" else "approve")
    else:
        raise ValueError(action)
    graph.invoke(payload, config, durability="sync")
    snapshot = graph.get_state(config)
    print("next:", snapshot.next, "state:", snapshot.values)
```

```bash
python -m pip install langgraph==1.2.25 langgraph-checkpoint-sqlite==3.1.3
python review.py A start
python review.py A approve
python review.py B start
python review.py B reject
python review.py C start
python review.py C fail
python review.py C retry
```

第六次启动会以非零状态退出，这是实验安排的故障。保留两个数据库文件，再单独执行最后一条命令。若每次启动时都换工作目录，进程读到的是另一份检查点库，无法重现上表的恢复轨迹。

## 从实验移到真实 Agent，还缺哪些约束

**审批应绑定实际内容。** 样本里版本号与内容一一对应，真实稿件则可能在审批窗口打开期间继续编辑。可以让候选版本不可变，审批记录保存版本标识、内容摘要、审阅人及决定时间。发布前读取同一版本并核对摘要。如果沿用同一个“稿件 ID”覆盖正文，编辑审的是旧文本，发布服务拿到的却可能是新文本。LangGraph 能恢复审核节点，但稿件版本的含义由业务系统定义。

**线程编号只承担寻址。** 实验中的 A、B、C 便于观察，相同编号足以找回状态。接入真实编辑后台时，服务端仍需检查当前用户对稿件和这次审批是否有权限。同理，审核链接打开两次、两位编辑先后提交相反意见，都需要业务层决定哪次决定有效。把状态恢复成功当成审批授权通过，会把两种不同的判断合并在一个参数里。

**跨系统写入需要独立的确认手段。** 样本中的唯一约束位于最终生效的业务表，重试命中同一个版本即可去重。若出版平台通过 HTTP 接收发布请求，仅在本地检查点里记“准备发布”无法覆盖远端已成功、本地未收到响应的区间。目标服务支持幂等键时，应在首次提交前确定该键，并在后续尝试中沿用；目标服务支持按版本查询时，可先对账再决定是否重发。两者都缺失的接口，应允许任务停在“结果待确认”，否则自动恢复很容易把一次网络错误变成两次真实操作。

**持久化会带来版本维护成本。** 一条审核任务可能跨过多次部署。将 `review` 改名、删除旧状态字段，或把原来的单人审核改为两人审核，都会改变旧任务恢复时看到的执行环境。上线前值得保留一份上个版本停在审核中的样本，用新代码实际恢复一次。它能检出普通新建流程测试覆盖不到的问题，例如旧回执仍可反序列化，恢复后却走进了新稿件才适用的审批分支。[官方兼容性说明](https://docs.langchain.com/oss/python/langgraph/backward-compatibility)

## 选型结论

对于一次请求内即可完成的提取、分类或单次工具调用，普通函数和清晰的错误处理往往已经够用。引入 LangGraph 会增加状态定义、持久化配置和升级兼容测试。对已有成熟审批状态机的团队，也应先判断两套系统谁负责最终业务状态；否则同一篇稿件可能同时出现两个“待发布”来源。

当任务跨越多轮工具调用、人工等待与进程重启，而且重新生成候选结果的成本较高时，LangGraph 的收益就更具体：程序可以从明确的业务阶段继续，维护者可以检查下一节点，测试也可以在指定写入点制造故障。这里测到的是恢复行为，SQLite 单机实验没有测量生产并发吞吐、远端服务延迟或模型费用。

评估这类工具时，我会把 C 路径作为验收题：批准一份不可变候选稿，在外部写入成功后故意中断，换一个进程恢复，最后核对工具调用次数、业务记录数和用户看到的回执。三项结果都解释得通，才说明团队既理解了框架提供的恢复能力，也知道哪部分一致性仍由自己负责。
