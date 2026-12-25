---
title: Kubernetes 核心基础学习笔记（第 4 课）：ConfigMap 与 Nginx 页面更新
description: 从一次 apply 返回 unchanged、浏览器仍显示默认欢迎页的经历出发，梳理 ConfigMap、Pod 卷和容器路径的对应关系，分别验证集群配置、挂载文件与 HTTP 响应。
pubDate: 2025-04-24
category: 编程学习记录
draft: false
---

这次实验里，我想把 Nginx 的默认首页换成一行 `Hello K8s! This is Lesson 4.`。第一次执行 `k apply`，终端返回了 `pod/custom-nginx unchanged`。回到浏览器，页面上还是那句 `Welcome to nginx!`。

当时我把这两条信息连在一起看，以为 Kubernetes 没有读到我改过的文件。后来再看，才发现我说的“文件”其实有三个可能的指代：本地编辑的 `custom-pod.yaml`、集群里保存的网页内容，以及 Nginx 实际读取的 `index.html`。这三处都能单独检查。

这篇沿用[前 3 课的实验环境](/blog/2026-12-15-kubernetes-namespace-pod-deployment-service/)，命名空间仍然是 `study`，终端里的 `k` 是 `kubectl` 的别名。

## 一、镜像与页面内容

`nginx:alpine` 镜像里已经带了一份首页。容器启动后，Nginx 按默认配置从 `/usr/share/nginx/html` 读取静态文件。访问根路径时，我看到的欢迎语就来自这个目录里的 `index.html`。

假设这段欢迎语要换成公司名称，而同一份镜像正在跑 100 个 Pod。如果我一直把页面打包在镜像里，改几个字也要构建、推送新镜像，再更新工作负载，让新副本逐步替换旧副本。另一种办法是进入某个容器手动改文件。这样只能改到这一个副本，等它被替换，改动也就丢了。

这次我把一小段 HTML 单独放进 ConfigMap，让各个 Pod 引用同一份内容。这样修改文案时可以继续用原来的镜像。这里选首页做实验，是因为刷新浏览器就能看到变化。实际使用中，我会把启动参数、配置文件和这类小段非敏感文本放进 ConfigMap。单个 ConfigMap 的数据上限是 1 MiB，整套网站资源和账号密码都不适合放在这里。

## 二、ConfigMap 的键与文件名

```bash
# 确认前几课创建的命名空间还在
k get namespace study

# 第一次创建时执行。单引号保留 HTML 原文，避免 Bash 展开感叹号
k create cm web-html -n study \
  --from-literal='index.html=<h1>Hello K8s! This is Lesson 4.</h1>'

# 查看 Data 部分，核对键名和正文
k describe cm web-html -n study
```

我把 `--from-literal` 后面的参数从第一个等号处拆开。左边的 `index.html` 是键，右边整段 HTML 是值。把对象里的关键字段摘出来看，结构就很清楚了。

```yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: web-html
  namespace: study
data:
  index.html: '<h1>Hello K8s! This is Lesson 4.</h1>'
```

这一步完成后，集群里多了一个叫 `web-html` 的对象。它和 Nginx 还没有建立任何联系。**键名之所以写成 `index.html`，是因为按默认方式挂载整个 ConfigMap 时，每个键会成为目录下的一个文件名。** 如果写成 `home.html`，即使挂载成功，访问根路径时 Nginx 也不会自动把它当成 `index.html`。

## 三、Pod 卷与容器挂载点

我把下面这份完整的 Pod 清单保存为 `custom-pod.yaml`。为了看清引用关系，我先读下面的 `volumes`，再回头读上面的 `volumeMounts`。

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: custom-nginx
  namespace: study
spec:
  containers:
    - name: custom-nginx
      image: nginx:alpine
      volumeMounts:                       # 当前容器要使用哪些卷
        - name: html-volume               # 对应下面 volumes 中的卷名
          mountPath: /usr/share/nginx/html # Nginx 读取网页的目录
          readOnly: true                  # 容器只读取配置
  volumes:                                # 整个 Pod 可用的卷
    - name: html-volume                   # 这个卷在 Pod 内部的名字
      configMap:
        name: web-html                    # 同一命名空间中的 ConfigMap
```

第一次看这份 YAML 时，我最容易混淆的是三个 `name` 字段。把它们按引用方向写出来，就只剩两组对应关系。

| 对接位置 | 这次使用的名字 | 我用它查找什么 |
| --- | --- | --- |
| `volumes[].configMap.name` → ConfigMap 的 `metadata.name` | `web-html` | 在 `study` 中找到保存网页内容的对象 |
| `volumeMounts[].name` → `volumes[].name` | `html-volume` | 在当前 Pod 内找到已经声明的卷 |

`custom-nginx` 在这里恰好同时用作 Pod 名和容器名。两者可以取不同的名字，也不参与上面两组匹配。

分成两层的好处，在多容器 Pod 里更明显。假如再加一个辅助容器，它也可以引用 `html-volume`，把它挂到自己的 `/preview` 下。两个容器读到的是同一份数据，使用的路径却可以不同。某个容器如果不声明这个挂载点，它就看不到这个卷里的文件。

回到 Nginx，把 `mountPath` 和键名拼起来，得到的就是：

```text
/usr/share/nginx/html  +  index.html
                     ↓
/usr/share/nginx/html/index.html
```

还有一个容易忽略的细节：**挂载整个目录会遮住镜像在该目录下原有的所有文件。** 如果我只提供了 `index.html`，原来的 `50x.html` 也会跟着不可见。镜像本身没有被修改，重新创建一个不带这个挂载的容器，原来的文件仍然在。

## 四、unchanged 与默认欢迎页

```bash
# 将本地清单应用到 study，首次创建时预期返回 pod/custom-nginx created
k apply -f custom-pod.yaml -n study

# 等 Pod 就绪后再检查网页，最多等 90 秒
k wait -n study --for=condition=Ready pod/custom-nginx --timeout=90s
```

### 本地清单与集群对象

`pod/custom-nginx unchanged` 只说明这次应用清单没有给该 Pod 带来需要提交的变更。它没有检查网页内容，也不能证明我在 Vim 里忘记保存。重新应用一份已经正确生效的清单，同样会得到这个结果。

```bash
# 直接读磁盘上的文件，确认编辑器中的修改已经保存
cat custom-pod.yaml

# 对照集群中的 Pod，检查本地清单准备改动哪些字段
k diff -n study -f custom-pod.yaml

# 查看正在运行的 Pod，重点读 Volumes、Mounts 和底部的 Events
k describe pod custom-nginx -n study
```

如果 `k diff` 返回 1 并打印差异，表示存在变更。返回 0 表示没有差异。遇到字段校验失败或禁止修改的提示，我会先读错误信息。缩进错误有可能直接导致解析失败，不能一概归为 `unchanged`。

这里还涉及一个操作顺序。假如我先创建了一个普通的 Nginx Pod，后来才想添加 `volumes` 和 `volumeMounts`，现有独立 Pod 的这些字段通常不能原地修改。确认清单已经保存、这个 Pod 确实是本课可丢弃的独立实验实例后，才需要重建。期间网页会短暂中断。

```bash
# 仅用于替换本课旧的独立 Pod；只改网页文字时跳过这组命令
k delete pod custom-nginx -n study
k apply -f custom-pod.yaml -n study
k wait -n study --for=condition=Ready pod/custom-nginx --timeout=90s
```

如果 Pod 由 Deployment 管理，我会修改 Deployment 的 `spec.template.spec`。只删除它管理的 Pod，控制器还会照着旧模板补回一个副本。

### 实际访问的 Pod

前一课用的是 `web-svc`，这一课单独创建了 `custom-nginx`。如果浏览器连的仍是上一次端口转发的地址，看到的可能一直是旧副本。我给本课单独用一个本地端口，直接转发到目标 Pod，先把 Service 的选择范围排除掉。

```bash
# 终端一：本机 18080 转到 custom-nginx 的 80 端口，保持运行
k port-forward -n study pod/custom-nginx 18080:80
```

```bash
# 终端二：先看容器内的文件，再看同一个 Pod 返回的 HTTP 正文
k exec -n study custom-nginx -- cat /usr/share/nginx/html/index.html
curl -sS http://127.0.0.1:18080/
```

两条命令预期都能读到 `<h1>Hello K8s! This is Lesson 4.</h1>`。如果挂载指向了一个不存在的必需 ConfigMap，Pod 往往会卡在创建阶段，事件里能看到 `FailedMount`。如果 Nginx 已经正常返回官方欢迎页，我会先核对访问目标和挂载路径。

## 五、页面更新的时间差

为了把“挂载有没有成功”和“内容什么时候更新”分开，我给自己留了一个对照实验。保持 Pod 清单不变，只改 `web-html` 里的文字，给标题加上 `v2`。

```bash
# 直接编辑集群中的 ConfigMap，找到 data 下的 index.html
k edit cm web-html -n study

# 将这一项改成下面的内容。如果编辑器是 Vim，按 Esc 后输入 :wq 保存退出
# index.html: '<h1>Hello K8s! This is Lesson 4. v2</h1>'

# 第一步：读取 API 中的值。反斜杠表示键名里的点是普通字符
k get cm web-html -n study -o jsonpath='{.data.index\.html}{"\n"}'

# 第二步：重新打开容器中的文件，检查挂载目录是否已经同步
k exec -n study custom-nginx -- cat /usr/share/nginx/html/index.html

# 第三步：保持端口转发，检查 Nginx 实际返回的内容
curl -sS http://127.0.0.1:18080/
```

我把这三个检查结果整理成了复习时用的排查表。

| 集群中的值 | 容器里的文件 | HTTP 正文 | 下一步 |
| --- | --- | --- | --- |
| 旧 | 旧 | 旧 | 检查编辑是否保存，以及当前集群、命名空间和对象名 |
| 新 | 旧 | 旧 | 确认卷引用和挂载方式，稍后重新读取文件 |
| 新 | 新 | 旧 | 核对端口转发目标、Nginx 的站点目录和缓存 |
| 新 | 新 | 新 | 如果只有浏览器显示旧版，核对地址并强制刷新 |

普通 ConfigMap 目录卷由节点上的 kubelet 周期性检查和更新。API 已经返回新值时，节点还可能在等下一次同步，具体耗时也受缓存传播方式影响。于是第二步可能暂时落后于第一步。我不会把某个固定秒数当成更新保证。

即使文件已经同步，应用什么时候读取它也是另一个问题。这个实验里更新的是静态网页，重新请求页面就能验证。假如换成 Nginx 自己的 `nginx.conf`，还要考虑配置校验和重新加载。文件变化本身不会替我执行这些操作。

## 六、环境变量与单文件挂载

有时我希望保留镜像里原有的 `50x.html`，只替换首页。这时可以把 `mountPath` 写成完整文件路径，再指定 `subPath: index.html`。代价是这个单文件挂载不会自动接收后续 ConfigMap 更新。第五节的等待方法对它无效。

对 `APP_MODE=prod` 这样的启动参数，我更愿意单独建一个 ConfigMap。沿用存放 HTML 的 `web-html` 做 `envFrom` 示例，很难从环境变量里看出程序到底需要什么。

```bash
# 单独保存应用启动时读取的配置项
k create cm app-settings -n study --from-literal=APP_MODE=prod
```

下面是另一个独立的实验 Pod，保存为 `env-demo.yaml`。我用 BusyBox 直接打印变量，便于检查传入的值。

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: env-demo
  namespace: study
spec:
  restartPolicy: Never               # 打印后正常结束，无需反复启动
  containers:
    - name: check-env
      image: busybox:1.36
      command: ["printenv", "APP_MODE"]
      envFrom:
        - configMapRef:
            name: app-settings       # 将这个 ConfigMap 的键值导入环境
```

```bash
# 创建测试 Pod，等待容器启动后查看输出
k apply -f env-demo.yaml -n study
k logs -n study env-demo
# 预期输出：prod
```

如果我把 `APP_MODE` 改成 `dev`，已经启动的进程不会自动拿到新值。这里的测试容器运行完就退出了，再看旧 Pod 的日志，读到的仍是上一次打印的 `prod`。要验证新值，需要让一个新 Pod 再运行一次。

回看最初那句 `unchanged`，我现在会先问自己改的是哪一层。改挂载位置，要核对 Pod 模板；改网页正文，要沿着 ConfigMap、挂载文件、HTTP 响应逐个检查；改启动参数，则要确认进程什么时候启动。这样再遇到旧页面，就知道下一条命令该查什么了。

## 参考资料

- [Kubernetes 官方文档：ConfigMap 的使用与更新机制](https://kubernetes.io/zh-cn/docs/concepts/configuration/configmap/)
- [Kubernetes 官方文档：Pod 更新与替换](https://kubernetes.io/zh-cn/docs/concepts/workloads/pods/)
