---
title: Kubernetes 核心基础学习笔记（1-3课）：Namespace、Pod、Deployment 与 Service
description: 从 kubectl 终端配置开始，在 study 命名空间中创建 Pod，用 Deployment 验证副本自愈与扩缩容，再通过 Service、集群 DNS 和端口转发测试访问。
pubDate: 2026-12-15
category: 编程学习记录
draft: false
---

本文档完整记录 Kubernetes 基础核心资源的学习路径、底层工作机制、命令参数逐词拆解以及 CKA 实战效率配置。内容涵盖从单容器调度、多副本故障自愈到服务暴露与内部 DNS 解析的完整闭环。

---

## 一、 实战环境与效率配置（CKA 终端优化）

在日常运维与 CKA（Certified Kubernetes Administrator，100% 纯实操上机考试）环境中，最高效的工作流是**“掌握通用命令句式 + 利用终端自动补全 + 导出 YAML 模板修改”**，无需死记硬背冗长的 YAML 结构。

### 1. `kubectl` 自动补全、别名与快捷环境变量

将以下配置写入 `~/.bashrc`，每次打开终端都会自动生效，大幅降低打字量与拼写错误率：

```bash
cat << 'EOF' >> ~/.bashrc

# === Kubernetes 效率配置 ===
source <(kubectl completion bash)
alias k=kubectl
complete -o default -F __start_kubectl k
export do="--dry-run=client -o yaml"
export now="--force --grace-period=0"
EOF
source ~/.bashrc
```

* **`alias k=kubectl` 与 `complete ... k`（别名与 Tab 补全）**：
  * 用单字母 `k` 代替 `kubectl`。
  * `complete` 绑定了补全脚本，输入 `k get dep` 后按 `Tab` 键可自动补全为 `k get deployments.apps`（若输入 `k get de`，因存在 `deployments`、`deviceclasses` 等多个匹配项，按两次 `Tab` 会列出所有候选供选择，多打一个 `p` 即可唯一补全）。
* **`$do`（YAML 模板导出神器）**：
  * 展开为 `--dry-run=client -o yaml`（客户端试运行并以 YAML 格式输出）。
  * **核心用途**：`--dry-run=client` 告诉 Kubernetes 只在本地验证命令语法并生成配置文本，**不要真正向集群提交创建请求**；配合 `-o yaml > xxx.yaml`，可在 1 秒内生成标准配置文件，随后用 `vim` 微调即可部署。
* **`$now`（快速强制删除变量）**：
  * 展开为 `--force --grace-period=0`。Kubernetes 删除 Pod 时默认有 30 秒的优雅终止宽限期（让进程处理完手头请求再退出），练题清理环境时加上 `$now` 可跳过等待期瞬间销毁。

### 2. `vim` 编辑器 YAML 格式化配置

YAML 语法严格依赖空格缩进（通常为 2 个空格），多一个或少一个空格都会导致解析失败，且严禁使用 `Tab` 制表符。执行以下命令优化 `vim`：

```bash
cat << 'EOF' >> ~/.vimrc
set tabstop=2       # Tab 键显示宽度为 2 个空格
set shiftwidth=2    # 自动缩进宽度为 2 个空格
set expandtab       # 按下 Tab 键时自动转换为空格，避免 Tab 字符报错
set number          # 显示行号，方便根据报错行号快速定位问题
set paste           # 开启粘贴模式，从外部复制 YAML 粘贴时不会出现阶梯状乱码缩进
EOF
```

### 3. `kubectl` 通用命令结构与高频资源缩写

所有操作命令均遵循统一的语法结构，只需按中文语序组合即可：
> **`kubectl` + `[动作]` + `[资源类型]` + `[资源名称]` + `[-n 命名空间]`**

* **高频动作**：`get`（查看列表）、`describe`（查看详细状态与事件日志）、`create` / `run`（创建资源）、`apply`（通过 YAML 文件创建或更新资源）、`delete`（删除资源）、`exec`（进入容器执行命令）。
* **常用资源缩写表**：

| 完整资源名称 | 常用短缩写 | 核心作用 |
| :--- | :--- | :--- |
| `namespace` | `ns` | 资源逻辑隔离边界，防止不同项目资源名称冲突 |
| `pod` | `po` | 最小调度与运行单元，封装实际运行的业务容器 |
| `deployment` | `deploy` | 无状态应用控制器，负责副本维持、自愈与扩缩容 |
| `service` | `svc` | 固定网络访问入口与内部负载均衡器 |
| `endpoints` | `ep` | Service 底层自动维护的后端可用 Pod IP:Port 列表 |

* **现场查阅技巧（无需背诵参数）**：
  * 忘记命令参数及写法：在命令后加 `--help` 查看官方现成示例（例如 `k create deploy --help` 会在 `Examples:` 区域直接给出可复制的命令模板）。
  * 忘记 YAML 文件的字段层级与拼写：使用 `k explain` 逐层查询字段说明（例如 `k explain pod.spec.containers`）。

---

## 二、 第 1 课：Namespace 与 Pod（最小运行单位与逻辑隔离）

### 1. 核心概念与设计逻辑

* **Namespace（命名空间）**：
  * **作用**：用于在同一个物理 Kubernetes 集群内部划分多个相互隔离的虚拟空间。不同环境（如 `dev`、`test`、`prod`）或不同业务线可以放在各自的 Namespace 中，即使两个命名空间里都创建名为 `my-nginx` 的 Pod，也不会产生命名冲突。
  * **默认行为**：执行 `kubectl` 命令时如果不加 `-n <命名空间>` 参数，默认操作的是名为 **`default`** 的命名空间。系统核心组件则运行在 `kube-system` 命名空间中。
* **Pod**：
  * **定义**：Kubernetes 中能够创建、调度和分配 IP 的**最小基本单元**。K8s 并不直接裸跑单个容器，而是将容器包裹在 Pod 内部。
  * **内部结构**：通常一个 Pod 内只运行 1 个主业务容器（1 Pod = 1 Container）；但在某些紧耦合场景下（如主应用容器 + 日志收集辅助容器），一个 Pod 内可包含多个容器，这些容器共享同一个 Pod IP 地址（可通过 `localhost` 互相通信）和共享存储卷。
* **裸 Pod（Standalone Pod）的局限性**：
  * 直接通过 `kubectl run` 创建的 Pod 被称为“裸 Pod”，它身后没有任何高级控制器进行监控。
  * **风险**：一旦容器内部进程崩溃退出、Pod 被误删，或者运行该 Pod 的服务器节点发生故障，这个裸 Pod 就会彻底消失，Kubernetes **不会**自动重新创建它。因此生产环境极少直接部署裸 Pod。

### 2. 标准操作、排错与参数拆解

```bash
# 1. 创建名为 study 的命名空间
k create namespace study

# 2. 在 study 命名空间下运行一个裸 Pod
# 参数拆解：run my-nginx(指定Pod名称) --image=nginx:alpine(指定容器镜像) -n study(指定所属命名空间)
k run my-nginx --image=nginx:alpine -n study

# 3. 查看 Pod 状态
# 观察指标：READY 为 1/1 表示容器已就绪；STATUS 从 ContainerCreating(拉取镜像创建中) 变为 Running(正常运行)
k get po -n study

# 4. 查看 Pod 详细“体检报告”（排错第一首选命令）
# 重点查看输出最底部的 Events(事件) 区域，清晰记录了节点调度(Scheduled)、镜像拉取(Pulling)、容器创建(Created)和启动(Started)全过程
k describe po my-nginx -n study

# 5. 进入运行中的容器内部执行交互式命令
# 参数拆解：exec(在容器内执行命令) -it(分配交互式终端) -- sh(在容器内启动 shell；部分精简镜像无 bash 需用 sh，退出输入 exit)
k exec -it my-nginx -n study -- sh

# 6. 删除裸 Pod（删除后不会自动重建）
k delete po my-nginx -n study
```

---

## 三、 第 2 课：Deployment（副本控制、故障自愈与扩缩容）

### 1. 核心概念与底层机制

为了解决裸 Pod 缺乏高可用保障的缺陷，生产环境中部署无状态应用（如 Web 前端、API 网关）统一使用 **Deployment** 控制器。

* **控制器闭环机制（Reconciliation Loop / 调谐循环）**：
  * Deployment 并不直接创建 Pod，而是通过管理下层的 **ReplicaSet（副本集）** 来持续监控集群状态。
  * 控制器会不断对比**期望状态（Desired State，例如声明 `replicas=2`）**与**当前实际状态（Current State）**：
    1. **故障自愈（Self-Healing）**：当某个 Pod 意外崩溃、所在节点失联或被人工误删时，控制器检测到实际存活副本数变为 `1`（小于期望值 `2`），会立即在可用节点上调度并创建一个全新的 Pod 补齐数量。
    2. **水平扩缩容（Scaling）**：通过修改 `replicas` 数值，可秒级增加或减少 Pod 实例数量以应对业务波峰波谷。
    3. **滚动更新（Rolling Update）与回滚**：升级应用镜像版本时，Deployment 会按照“先启动 1 个新版本 Pod，就绪后再销毁 1 个旧版本 Pod”的节奏交替替换，确保整个升级过程中始终有可用实例对外服务，实现零停机发布。
* **Label（标签）与 Selector（标签选择器）**：
  * Deployment 识别自己管辖哪些 Pod 时，**不看 Pod 的名字，而是认身份标签（Label）**。
  * 标签是附加在资源上的键值对（例如 `app=web-deploy`）。创建 Deployment 时，它会自动给生成的所有 Pod 贴上统一标签，同时在自身的 `spec.selector` 字段中配置对应的匹配规则，从而精准统计并管理这批 Pod。

### 2. 标准操作与验证步骤

```bash
# 1. 创建 Deployment，要求始终保持 2 个 nginx:alpine 副本运行
k create deploy web-deploy --image=nginx:alpine --replicas=2 -n study

# 2. 同时查看 Deployment 与其管理的 Pod，并显示每个资源身上的标签
# 观察指标：Deployment 的 READY 显示 2/2；生成的 Pod 命名格式为 <deploy名>-<replicaset哈希>-<随机串>
k get deploy,po -n study --show-labels

# 3. 验证故障自愈：复制任意一个 web-deploy 开头的 Pod 完整名称并删除
k delete po <pod-full-name> -n study && k get po -n study
# 预期现象：被删除的 Pod 消失，但列表里依然存在 2 个 Pod，其中新补齐的 Pod 存活时间(AGE)仅为几秒钟

# 4. 水平扩容：将副本数动态调整为 4 个
k scale deploy web-deploy --replicas=4 -n study
k get po -n study

# 5. 彻底清理资源
# 注意：直接 delete pod 只会触发自愈重建；必须直接删除 Deployment 控制器，其下属所有 Pod 才会被连带销毁
k delete deploy web-deploy -n study
```

---

## 四、 第 3 课：Service（固定服务入口与流量转发）

### 1. 核心概念与解决的痛点

* **解决的核心痛点（Pod IP 动态变化问题）**：
  * 每个 Pod 创建时都会分配一个独立的集群内部 IP（Pod IP，例如 `10.244.0.5`）。
  * 由于 Pod 具有临时性，每次发生故障自愈重建、扩缩容或滚动更新后，**新生成的 Pod 都会分配一个全新的 IP 地址**（例如变为 `10.244.0.9`）。如果其他服务直接硬编码后端 Pod 的 IP，一旦后端重启连接就会彻底中断。
* **Service（服务）的工作机制**：
  * **固定访问入口**：Service 一旦创建，Kubernetes 会为其分配一个**生命周期内永久不变的虚拟 IP（ClusterIP）**以及固定的集群内部 DNS 域名（同一命名空间下可直接使用 `<service-name>:<port>` 访问）。调用方只需访问 Service，无需关心后端 Pod 如何重建或 IP 如何变化。
  * **自动负载均衡**：当后端有多个 Pod 副本时，Service 会将收到的请求自动轮询分发给各个健康的 Pod。
* **动态关联机制（Endpoints）**：
  * Service 同样通过 `selector` 标签选择器（如 `app=web-deploy`）关联后端 Pod。
  * Kubernetes 后台会自动创建并维护一个与 Service 同名的 **`Endpoints`（端点）**对象，里面实时记录着所有匹配标签且处于就绪状态的 Pod 真实 `IP:Port` 列表。当某个 Pod 被删除重建后，Endpoints 列表会自动剔除旧 IP 并加入新 IP，实现流量无感切换。

### 2. 端口映射关系详析（`port`、`target-port`、`nodePort`）

暴露服务时涉及的端口流转路径为：**`外部客户端 -> [NodeIP:nodePort] -> [Service ClusterIP:port] -> [Pod IP:target-port]`**

* **`--port`（Service 自身端口）**：Service 在集群内部暴露的虚拟服务端口（可自定义，如 `8080`）。集群内的其他服务访问该 Service 时需指定此端口。
* **`--target-port`（目标容器端口）**：流量到达 Service 后，最终要转发给后端 Pod 内部容器的哪个端口。**此端口必须与容器内应用程序实际监听的端口完全一致**（例如 Nginx 镜像默认监听 `80` 端口，因此 `--target-port` 必须设为 `80`）。
* **`nodePort`（节点物理端口，仅 `NodePort` 类型存在）**：当 Service 类型设为 `NodePort` 时，Kubernetes 会在集群每一台工作节点的宿主机网卡上开放一个静态端口（默认范围 **`30000-32767`**），允许集群外部的设备直接访问。

### 3. Service 常见类型对比

* **`ClusterIP`（默认类型）**：
  * 仅分配集群内部虚拟 IP，**只能在 Kubernetes 集群内部**由其他 Pod 访问，集群外部的宿主机浏览器无法直接连接。
* **`NodePort`**：
  * 在 `ClusterIP` 的基础上，在集群所有节点上映射一个 `30000-32767` 范围内的宿主机端口，支持集群外部客户端通过 `<任意节点IP>:<NodePort>` 访问服务。

### 4. 标准操作、模板导出与连通性验证

```bash
# 1. 查看后端 Pod 分配的实际内部 IP（-o wide 显示 IP 及所在节点等扩展信息）
k get po -n study -o wide

# 2. 使用 expose 命令配合 $do 导出 Service 的 YAML 配置文件，再通过 apply 部署
# 命令拆解：expose deploy web-deploy(暴露指定Deployment) --name=web-svc(Service名称) --port=8080(Service端口) --target-port=80(容器端口)
k expose deploy web-deploy --name=web-svc --port=8080 --target-port=80 -n study $do > svc.yaml
cat svc.yaml
k apply -f svc.yaml

# 3. 查看 Service 分配的固定 CLUSTER-IP 与端口映射
k get svc -n study

# 4. 查看 Service 详情及底层关联的 Endpoints
# 验证方法：核对输出中 Endpoints: 后的 IP:80 列表，确认与第 1 步查出的 Pod IP 完全一致
k describe svc web-svc -n study

# 5. 集群内部连通性验证：启动一个用完即删(--rm)的临时测试 Pod，通过 Service 名称访问网页
# 参数拆解：wget -qO- web-svc:8080(静默请求 web-svc 的 8080 端口并将返回的 HTML 直接打印到屏幕)
k run test-curl --image=busybox:1.36 -it --rm -n study -- wget -qO- web-svc:8080

# 6. 本地跨界调试访问（适用于 Kind 容器化集群或临时本地测试）：
# 将宿主机本机的 8080 端口转发至集群内的 web-svc:8080，建立后可在桌面浏览器访问 http://127.0.0.1:8080（按 Ctrl+C 结束转发）
k port-forward svc/web-svc 8080:8080 -n study
```