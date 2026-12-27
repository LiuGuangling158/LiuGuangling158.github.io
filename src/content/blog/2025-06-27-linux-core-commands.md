---
title: Linux 基础学习笔记（六）：运维核心命令整理
description: 将目录、文件检索、账号权限、软件包、服务网络和资源巡检串成一套复习路线，保留命令注释、输出判断和可复现的练习。
pubDate: 2025-06-27
category: 编程学习记录
draft: false
---

前几篇分别记录了文件与权限、用户管理、CPU 排查、磁盘排查和日志轮转。这次我把语雀中的《Linux运维核心命令》重新梳理，补齐这些知识之间的联系：目录决定去哪里找，权限决定以什么身份访问，进程和服务说明谁在运行，端口与日志则帮助判断程序有没有按预期工作。

我希望这份笔记既能顺着读，也能在忘记参数时直接查。每组命令都对应一个具体问题；涉及练习的结果写成预期验收，不能当成某台真实服务器的运行记录。文件实验使用 Bash 和常见 GNU 工具，软件包与网络配置分别注明发行版。示例中的账号、服务名、网卡名及文档地址需要结合实验环境替换。

原始材料：[我的语雀笔记《Linux运维核心命令》](https://www.yuque.com/liuguangling-fuwoy/mh92nr/udgmw3i40287fqsv)。日常复习可以直接查看配套的[运维核心命令速查](/ops/linux-core-commands/)。

## 一、目录结构与操作环境

### 主机、身份与命令来源

进入终端后，我先确认操作发生在哪里。提示符里的用户名、主机名和路径可以被自定义，颜色或末尾的 `$`、`#` 也不能替代身份检查。

```bash
# 确认当前主机；hostnamectl 适用于提供 systemd 主机名管理的环境
hostname
hostnamectl status

# 确认发行版，避免在 Ubuntu 上照搬 Rocky 的包管理命令
cat /etc/os-release

# id 同时显示 UID、主组和附加组；pwd -P 显示解析链接后的工作路径
id
pwd -P

# 区分 Shell 内建、别名和外部程序
type cd
type ls
command -v tree
```

终端负责接收输入和显示输出，Shell 负责解释命令。`cd` 必须改变当前 Shell 的工作目录，因此通常是内建命令；`ls` 则通常是外部程序，也可能被同名别名包装。遇到命令不存在时，先核对拼写、`PATH` 和安装状态，再决定是否安装软件。

命令通常写成 `命令 [选项] 对象`，其中方括号只是文档里的“可选”标记。`ls -lah /var/log` 的动作是 `ls`，`-l`、`-a`、`-h` 是选项，`/var/log` 是查看对象。需要完整说明时，我用 `man ls`，退出手册按 `q`。

### 路径与文件系统

Linux 只有一棵从 `/` 开始的目录树，但树上的不同路径可以挂载不同文件系统。看到 `/var/log` 有大文件，不能直接认定它占用的是根分区。

| 路径 | 常见用途 | 检查重点 |
| --- | --- | --- |
| `/`、`/boot`、`/boot/efi` | 目录树起点、启动文件、UEFI 启动分区 | 是否独立挂载，当前系统是否存在相应路径 |
| `/etc` | 系统及服务配置 | 文件由谁管理，服务实际读取哪一份 |
| `/usr`、`/usr/local`、`/opt` | 系统软件、本机安装软件、附加应用 | 包管理安装与手动安装的边界 |
| `/home`、`/root` | 普通用户和 root 的家目录 | `/root` 与根目录 `/` 不同 |
| `/var/log`、`/var/lib`、`/var/cache` | 日志、应用状态、缓存 | 三类数据的保留及清理方式不同 |
| `/tmp`、`/run` | 临时数据、运行期状态 | 不适合保存唯一一份重要备份 |
| `/proc`、`/sys`、`/dev` | 进程、内核和设备接口 | 不能当普通业务目录清理或归档 |
| `/mnt`、`/media` | 常用挂载位置 | 挂载会暂时遮住挂载点原有内容 |

```bash
# 比较两个路径实际落到哪个文件系统
findmnt -T /
findmnt -T /var/log

# 查看设备层级、文件系统和 UUID
lsblk -f

# -T 显示文件系统类型；这里统计 /var/log 所在的整个文件系统
df -hT /var/log

# 查看目录自身；某些系统的 /bin、/sbin 已链接到 /usr
ls -ld /bin /sbin /usr /var/log
readlink -f /bin
```

这里我特别区分 `df` 与 `du`：前者从文件系统角度统计空间，后者遍历指定路径下的文件。二者范围不同，数字不相等时要继续核对挂载点、权限、文件占用和采样时间。

### Shell 基础

| 写法或按键 | 作用 | 容易遗漏的细节 |
| --- | --- | --- |
| `cd /var/log`、`cd ..`、`cd -` | 进入绝对路径、上一级、上次目录 | `cd` 不带参数返回家目录 |
| `pwd -L`、`pwd -P` | 逻辑路径、实际路径 | 经过符号链接时可能不同 |
| `ls -lah`、`ls -ld 路径` | 查看内容、查看目录自身 | `-a` 包含隐藏项，`-d` 不展开目录 |
| `tree -a -L 2 -d /etc` | 两层目录结构 | 没有 tree 时可用 find 限制深度 |
| `Tab`、`Ctrl+R` | 补全、搜索命令历史 | 历史中可能有敏感参数，不直接公开 |
| `Ctrl+A`、`Ctrl+E`、`Ctrl+C` | 行首、行尾、中断前台任务 | 中断不等于撤销已经完成的操作 |
| `命令1 && 命令2` | 前一条成功才继续 | 分号则不要求前一条成功 |
| `>`、`>>`、`2>` | 覆盖标准输出、追加、重定向错误 | 重定向可能在程序执行前就截断目标文件 |

单引号通常保留字面内容，双引号允许变量展开。我用 `echo '$HOME'` 与 `echo "$HOME"` 对照记忆。路径变量使用双引号，避免空格被拆成多个参数。

`echo $?` 要紧跟待检查的命令。退出值通常以 `0` 表示成功，但非零值也有具体含义，例如 `grep` 没有匹配并不等于文件读取故障。管道默认主要反映最后一条命令的退出状态，不能只看最后输出就断言上游全部成功。

## 二、文件操作与文本检索

### 实验目录

文件练习集中在一个临时目录中，使用同一个 Bash 会话。下面首先创建唯一目录，再进入目录；任一步失败都应停止，确认 `pwd` 输出后再执行后续小节。换终端后，原来的变量不会自动出现。

```bash
# mktemp -d 创建唯一的私有目录，ops_lab 保存它的绝对路径
ops_lab=$(mktemp -d /tmp/linux-ops.XXXXXX) && cd "$ops_lab" && pwd
```

```bash
# 在确认过的实验目录中创建三类子目录
mkdir -p logs archive work

# Bash 展开花括号，生成三个子目录
mkdir -pv work/release/{conf,logs,data}

# 700：只有创建者可以访问这个目录
mkdir -m 700 work/private
ls -ld logs archive work/private

# 生成固定样例；> 会覆盖同名文件，仅在本次新建的实验目录执行
printf '%s\n' 'INFO started' 'ERROR timeout' 'INFO retry OK' > logs/app.log
```

`mkdir -p` 可以创建缺失的父目录；`rmdir` 只删除空目录。清理时如果提示目录非空，我会先用 `ls -la` 检查内容和隐藏文件，不直接换成递归删除。

### 复制、移动与链接

```bash
# touch 创建空文件；对已有文件只更新时间，不会清空内容
touch work/notes.txt
stat work/notes.txt

# -i 在覆盖已有目标前询问；目标为目录时保留原文件名
cp -i logs/app.log work/app.log
cp -i work/notes.txt archive/

# -a 递归复制并尽量保留属性，第一次执行时目标 logs-copy 尚不存在
cp -a logs archive/logs-copy

# 改名；仍需核实目标是文件名还是已有目录
mv -i work/notes.txt work/notes.done

# 链接的相对目标以 work/ 为基准，因此 ../logs 指向同级 logs
ln -s ../logs/app.log work/current
readlink work/current

# cmp 相同则不输出差异；退出值必须立即查看
cmp logs/app.log work/app.log
echo $?
```

同一文件系统内重命名通常保留 inode；跨文件系统的移动需要在目标侧复制再移除源文件，因此要检查目标空间。复制目录时，目标已经存在还可能多出一层同名目录。`ls -ld` 用于确认目标类型，`ls -li` 可以辅助观察 inode，`cmp` 则直接比较文件内容。

删除操作改变的是目录项。下面只针对自己创建并确认过的测试文件，`--` 表示后面的参数不再作为选项解析。

```bash
ls -l work/notes.done
rm -i -- work/notes.done
ls -la work
```

`rm` 没有通用回收站。对于活动日志，即使名字已经消失，只要进程仍持有打开引用，空间也可能暂时不释放；这与前一篇记录的文件描述符和轮转机制有关。

### 查找条件

`find` 筛选路径和文件属性，`grep` 检索文件内容。先确定查找范围，能避免在根目录做无意义的全盘扫描。

```bash
# 名称模式加引号，交给 find 解释，不让 Shell 提前展开
find . -type f -name '*.log' -print

# 起点为第 0 层，只查看下面两层目录
find . -mindepth 1 -maxdepth 2 -type d -print

# 多个条件默认是“并且”；括号把两个名称条件组成“或者”
find . -type f \( -name '*.log' -o -name '*.txt' \) -print

# 逻辑大小超过 10 MiB；精确按字节比较可改用 c 单位
find . -type f -size +10M -print

# 修改时间超过 7 个完整的 24 小时段，即至少满 8 段
find . -type f -mtime +7 -print

# 最近 30 分钟修改的普通文件
find . -type f -mmin -30 -print

# 将匹配路径作为独立参数传给 ls，+ 允许合并多个路径
find . -type f -name '*.log' -exec ls -lh {} +
```

`-mtime` 以完整的 24 小时段计数并舍去余数，`+7` 因而对应至少满 8 段；这与“过去七个自然日”不同。[find 手册](https://man7.org/linux/man-pages/man1/find.1.html)

按名称中的业务日期归档，与按文件修改时间筛选是两种要求。日志复制、恢复后，时间戳可能变化；不能因为文件刚复制过，就把它当作当天产生的业务记录。

### 日志筛选与计数

```bash
# 查看样例的真实行号
cat -n logs/app.log

# 大文件使用分页；进入 less 后 /ERROR 搜索，q 退出
less logs/app.log

# -i 忽略大小写，-n 显示行号，-E 使用扩展正则
grep -inE 'error|warn' logs/app.log

# -F 按固定文本匹配，避免把特殊字符解释成正则
grep -Fn 'retry OK' logs/app.log

# 上下各保留一行，观察错误前后的事件
grep -n -C 1 'timeout' logs/app.log

# 只打印第 2 至第 3 行；没有 -i，不改文件
sed -n '2,3p' logs/app.log

# 以空白分列，统计第一个字段；uniq 只合并相邻重复项
awk '{print $1}' logs/app.log | sort | uniq -c
```

以上样例的等级统计预期是 `INFO` 两行、`ERROR` 一行。日志先出现超时，随后出现重试成功，但这仍只是三行模拟文本，不能推断真实业务的错误率或最终结果。

管道顺序也会改变问题本身：

```bash
# 问题 A：最后两行里有没有 ERROR？此处 grep 的行号基于管道输入
tail -n 2 logs/app.log | grep -n ERROR

# 问题 B：整个文件最后两条 ERROR 在哪里？此处保留原文件行号
grep -n ERROR logs/app.log | tail -n 2
```

两条在当前样例中都匹配 `ERROR timeout`，但第一条显示第 `1` 行，第二条显示第 `2` 行。类似地，`grep -c` 统计匹配行，`grep -o` 可以把每次非空匹配单独输出。

```bash
printf '%s\n' 'ERROR ERROR' 'INFO OK' 'ERROR' > work/count.txt
grep -c ERROR work/count.txt       # 预期 2：有两个匹配行
grep -o ERROR work/count.txt | wc -l  # 预期 3：出现三次
```

`tail -n +2` 表示从第二行开始，`tail -n 2` 表示最后两行。持续观察日志时，`tail -f` 默认跟随已打开的文件，GNU `tail -F` 按名称跟随并重试，通常更适合会改名重建的轮转日志。结束跟踪按 `Ctrl+C`。

## 三、编辑、传输与备份

### Vim 模式

我把 Vim 操作按模式记忆。普通模式处理移动和编辑动作，插入模式输入文字，冒号命令处理保存、范围和替换。进入编辑器后不确定模式时，先按 `Esc`。

| 类别 | 按键或命令 | 说明 |
| --- | --- | --- |
| 打开 | `vim +2 work/app.log` | 在终端执行，打开副本并定位第二行 |
| 插入 | `i`、`a`、`A`、`o` | 光标前、字符后、行尾、下一新行 |
| 移动 | `h j k l`、`gg`、`G`、`5G` | 方向、文件开头、结尾、第五行 |
| 搜索 | `/ERROR`、`n`、`N` | 搜索及沿当前方向或反方向继续 |
| 编辑 | `yy`、`p`、`dd`、`u`、`Ctrl+R` | 复制、粘贴、删除、撤销、重做 |
| 显示 | `:set number`、`:2,3p` | 显示行号、打印指定范围 |
| 替换 | `:%s/timeout/slow/gc` | 全文替换，行内全部匹配，逐项确认 |
| 退出 | `:w`、`:q`、`:wq`、`:q!` | 保存、退出、保存退出、放弃未保存修改 |

无法保存时，需要区分编辑器的只读标记、文件与父目录权限、文件系统只读状态以及空间不足。先另存到自己可写的位置，可以避免丢失尚未保存的修改。遇到交换文件提示，先确认是否还有其他会话编辑，再决定是否使用 `vim -r 文件名` 恢复；不能只为消除提示就删除交换文件。

### 文件传输

`scp` 的源与目标决定方向。以下是语法示例，`ops@host` 需要替换为自己有权限访问的实际主机，示例文件也必须已经存在。

```bash
# 在本地终端上传文件；scp 的端口参数是大写 -P
scp -P 22 ./report.txt ops@host:/home/ops/

# 在本地终端下载远端文件，显式使用新的本地文件名
scp -P 22 ops@host:/home/ops/report.txt ./report.downloaded.txt

# 交互传输；登录后 lpwd/lcd 对应本机，pwd/cd 对应远端
sftp ops@host
```

SFTP 会话中 `put` 上传，`get` 下载，`bye` 退出。首次连接核实主机指纹，传输前确认文件没有包含口令和内部信息。传输后可在两端用 `sha256sum` 比较同一文件摘要；Windows PowerShell 对应 `Get-FileHash -Algorithm SHA256 .\report.txt`。摘要相同用于核对内容一致，文件来源是否可信仍需单独确认。

### 归档与恢复

`tar` 负责归档，gzip、bzip2、xz 负责压缩。`tar -czf` 是把两件事组合起来；文件扩展名不是格式正确的证明，必要时先用 `file` 检查。

```bash
# c 创建、z 用 gzip、f 后面紧跟归档路径
tar -czf archive/logs.tar.gz logs

# t 只查看成员清单；检查目录层级后再解包
tar -tzf archive/logs.tar.gz

# 本次实验中创建新的恢复目录；x 解包，-C 指定已有目标目录
mkdir work/restore
tar -xzf archive/logs.tar.gz -C work/restore

# 只有恢复后的内容一致，才输出 OK
cmp logs/app.log work/restore/logs/app.log && echo OK

# gzip -c 输出到另一个文件，不移除原日志
gzip -c logs/app.log > archive/app.log.gz
zgrep -n ERROR archive/app.log.gz
```

`tar -cjf` 对应 bzip2，`tar -cJf` 对应 xz；查看归档分别用 `-tjf`、`-tJf`。ZIP 可以用 `zip -r` 打包，`unzip -l` 检查清单。陌生归档先检查路径，恢复到独立目录，避免覆盖现有配置。

当多个目录中都有 `app.conf`，保留目录层级比把文件平铺到同一目录更合适。GNU 工具还可以用空字符分隔文件名，正确处理空格等字符：

```bash
mkdir -p work/config/{web,db}
touch work/config/{web,db}/app.conf

# -print0 与 --null 对接；-T - 从标准输入接收文件列表
find work/config -type f -name '*.conf' -print0 |
  tar -czf archive/config.tar.gz --null -T -
tar -tzf archive/config.tar.gz
```

备份验收至少包括清单可读、恢复位置正确、恢复内容符合预期。压缩包存在或大小变小，都不能单独证明恢复可用。

## 四、账号、用户组与权限

### 身份与会话

文件通过 UID 和 GID 记录归属，显示的用户名、组名是对这些数字的解析。`/etc/passwd` 保存本地账号基础字段，密码校验信息位于受保护的 `/etc/shadow`。日常记录使用状态查询即可，不公开密码校验内容。

```bash
# 查询账号数据库；getent 会按系统配置考虑相应账号来源
getent passwd opsdemo
getent group opslab

# 指定用户名：查看该账号当前的组配置
id opsdemo

# 不指定用户名：查看当前会话的有效身份与组
id

# 查询密码状态及期限，不输出密码校验信息
sudo passwd -S opsdemo
sudo chage -l opsdemo
sudo -l
```

下面是独立测试账号的创建流程，仅在账号和组尚不存在的实验机上执行。`useradd -m` 创建家目录，`-s` 设置登录 Shell，密码由交互输入设置。

```bash
sudo groupadd opslab
sudo useradd -m -s /bin/bash opsdemo
sudo passwd opsdemo

# -aG 追加附加组，保留原来的附加组列表
sudo usermod -aG opslab opsdemo
id opsdemo

# 新建目标用户会话后核验，旧会话可能仍保留原组列表
sudo -iu opsdemo id
```

`-g` 指定主组，`-G` 指定附加组列表，`usermod -G` 不带 `-a` 可能替换原有附加组。更换登录名不会自动同步重命名家目录；迁移家目录需要另外核对 `-d`、`-m` 的用途和现有文件。[usermod 手册](https://man7.org/linux/man-pages/man8/usermod.8.html)

删除账号前还要检查进程、定时任务、文件归属和备份。`userdel` 默认保留家目录，`userdel -r` 会扩大清理范围，不能把“命令执行成功”当作账号退役工作的全部。

### 文件权限与目录权限

`ls -l` 第一位表示类型，随后三组是属主、属组和其他人的权限。`r`、`w`、`x` 分别记为 `4`、`2`、`1`。但同一个权限位用于文件和目录时，含义并不相同。

| 权限 | 普通文件 | 目录 |
| --- | --- | --- |
| `r` | 读取内容 | 列出目录项名称 |
| `w` | 修改内容 | 配合 `x` 创建、改名、删除目录项 |
| `x` | 允许执行，仍需满足格式及运行条件 | 进入或穿过目录，查找已知名字 |

忽略扩展 ACL 时，访问检查先匹配属主，再匹配组，最后才是其他人。已经匹配属主后，不会再从“其他人”权限里补足缺失的权限。

```bash
# 下面操作仍针对自己拥有的实验文件
chmod 640 work/app.log  # 属主读写，组只读，其他人无权限
chmod 750 work         # 属主可管理目录，组可列出和穿过
chmod g+r work/app.log # 只增加组读权限，保留其他权限位

# 同时查看数字权限、可读权限串、属主属组和路径
stat -c '%A %a %U:%G %n' work/app.log

# 检查路径上的每一级目录，不能只看最后一个文件
namei -l "$ops_lab/work/app.log"
```

`mktemp -d` 创建的实验根目录通常只有本人可进入。因此，给内部文件增加组读权限后，其他用户仍可能被外层目录挡住。这正好说明“文件可读”和“能够访问到文件”需要一起验证。

删除一个文件主要检查父目录的 `w`、`x`，还要考虑 sticky 位、只读挂载等条件。文件自身没有写权限，不代表一定无法删除；文件可以写，也不代表它所在目录允许改名或删除。

### umask、属主与特殊位

没有默认 ACL 干预时，常规文件通常以 `666`、目录以 `777` 为初始申请权限，再屏蔽 `umask` 中的位。它是按位屏蔽，不应机械理解成任意八进制数字相减。

```bash
umask
umask -S

# 子 Shell 中修改掩码，不影响当前终端；目录名需是新建的
(
  umask 027
  mkdir work/masked
  touch work/masked/new.txt
  ls -ld work/masked work/masked/new.txt
)
```

在普通实验环境中，上例预期目录为 `750`、文件为 `640`。`umask` 不修改已经存在的文件，也不会让普通新文件自动获得执行位。

归属变更分别用 `chown 用户 文件`、`chgrp 组 文件`、`chown 用户:组 文件`。这些是按需要选择的操作；改为其他用户所有后，原用户可能不再能继续执行后面的权限练习。使用递归选项前，要检查目录中是否混有不同服务的文件。

特殊权限的四位八进制首位中，`4` 是 setuid，`2` 是 setgid，`1` 是 sticky。共享目录的 setgid 可以让新建项继承目录属组，但不会自动赋予组写权限；`/tmp` 常见的 sticky 位进一步限制删除和改名。`s`、`t` 表示特殊位与对应执行位同时存在，大写 `S`、`T` 表示对应执行位缺失。

### ACL 与协作验证

ACL 适合“只让某个审计账号读取一份文件”这样的细分需求。以下语法独立演示，前提是目标账号存在、工具可用，且执行者有修改权限的资格。

```bash
# 先记录已有授权
getfacl work/app.log

# 给指定用户只读权限；仍要检查所有父目录的通行权限
setfacl -m u:opsdemo:r-- work/app.log
getfacl work/app.log

# 练习结束只撤销本次添加的命名用户条目
setfacl -x u:opsdemo work/app.log
```

ACL 的 `mask` 限制命名用户、属组和命名组条目的有效权限，不限制属主条目和其他人条目。例如命名用户配置 `rw-`，而 mask 只有 `r--`，其有效权限就是只读。默认 ACL 影响目录中新对象的初始权限，不会自动补到已有文件上。[ACL 手册](https://man7.org/linux/man-pages/man5/acl.5.html)

验证时我会用目标普通账号检查“应该允许”和“不应该允许”的操作。管理员能读文件，不能证明普通协作者已经获得恰当权限。`test -r`、`test -w` 的退出值还需要与 sudo、账号切换本身的错误区分开，避免把命令没运行成功误记成权限验证通过。

## 五、软件包与安装验证

### 工具分工

RPM、dpkg 主要处理本地软件包及安装数据库，DNF、APT 结合仓库处理依赖和事务。程序存在于磁盘、包数据库显示已安装、服务正在运行，是三个不同的检查结果。

| 任务 | Rocky Linux / CentOS Stream | Ubuntu Server |
| --- | --- | --- |
| 查询已安装工具 | `rpm -q lsof` | `dpkg-query -W lsof` |
| 查看软件信息 | `dnf info lsof` | `apt show lsof` |
| 查看来源及候选版本 | `dnf repolist --all` | `apt-cache policy lsof` |
| 查看包内文件 | `rpm -ql coreutils` | `dpkg -L coreutils` |
| 反查文件所属包 | `rpm -qf /usr/bin/ls` | `dpkg -S /bin/ls` |
| 刷新元数据 | `sudo dnf makecache` | `sudo apt update` |
| 预览安装事务 | `dnf --assumeno install lsof` | `apt-get -s install lsof` |
| 确认后安装 | `sudo dnf install lsof` | `sudo apt install lsof` |

路径以本机记录为准，尤其在 `/bin` 与 `/usr/bin` 合并的系统中，需要对照 `command -v`、链接指向和包文件列表。刷新索引不会自动升级所有已安装软件，不能把 `apt update` 与 `apt upgrade` 混用。

### 来源、依赖与状态

```bash
# RPM 系统：未安装的本地包也能查询元信息
rpm -qip ./demo.rpm
rpm -qc openssh-server       # 查询该已安装包的配置文件
dnf provides '*/lsof'        # 从命令路径反查提供包

# DEB 系统：以下是另一套查询方式，不需要与上面顺序执行
dpkg-deb -I ./demo.deb
dpkg -s openssh-client
dpkg --audit                # 检查未完整配置的包

# 安装后回到当前终端验证命令是否可调用
command -v lsof
lsof -v
```

本地包的 `demo.rpm`、`demo.deb` 只是示例文件名。安装前检查版本、架构、依赖和来源；依赖不满足时交给正确的包管理器分析，不用跳过依赖或关闭签名检查来掩盖问题。

DNF 仓库配置常见于 `/etc/yum.repos.d/`。我会区分仓库 ID、启用状态、下载地址和签名配置：域名解析失败、仓库路径失效、密钥不匹配，处理方法各不相同。APT 中 `remove` 与 `purge` 对包配置的处理不同，`autoremove` 还涉及自动安装的依赖，执行前应看完整名单。

## 六、服务管理与定时任务

### systemd 状态

先从实际单元名开始查询。SSH 在不同发行版可能叫 `sshd.service` 或 `ssh.service`。下面用 `sshd` 演示，需要以本机结果为准。

```bash
# 找到已安装的服务单元，再查询目标
systemctl list-unit-files --type=service
systemctl status sshd --no-pager

# 这两个问题分别检查：当前是否运行，以及是否配置启动关系
systemctl is-active sshd
systemctl is-enabled sshd

# 查看单元及覆盖配置，确认实际启动命令
systemctl cat sshd

# -u 限定服务，-b 限定本次开机，-n 取最近 50 条
journalctl -u sshd -b -n 50 --no-pager
systemctl --failed
```

`enabled` 不保证启动成功，`active` 也不意味着一定配置了开机启动。`start`、`stop`、`restart` 控制当前运行；`enable`、`disable` 管理相应启动关系，`enable --now` 才会同时尝试启动。[systemctl 手册](https://www.freedesktop.org/software/systemd/man/latest/systemctl.html)

配置变更需要分清两层：修改应用自己的配置，先做应用语法检查，再使用它支持的 reload 或重启流程；修改 systemd 单元定义，要用 `systemctl daemon-reload` 让管理器重读定义，再按需要操作服务。`daemon-reload` 本身不会让应用自动重读业务配置。

服务启动失败时，我根据第一条有意义的错误继续定位。端口占用对应 `ss` 与进程；路径无法访问对应运行用户、父目录和权限；配置错误对应语法检查和有效配置。每次处理后重新查看状态、日志及应用请求。

### crontab 语法

用户 crontab 的前五列依次是分钟、小时、日期、月份、星期，后面直接接命令；`/etc/crontab` 等系统级写法还有用户名字段。

```bash
# 以下两条在终端执行
crontab -l
crontab -e
```

以下一行写进编辑器中的任务表，不作为普通 Shell 命令直接运行：

```cron
*/5 * * * * /usr/bin/date >> "$HOME/ops-cron.log" 2>&1
```

它在每个小时的 `0、5、10……55` 分钟追加时间。`>>` 保留之前的输出，`2>&1` 把错误输出接到同一目标。路径 `/usr/bin/date` 需要先核对；输出文件应由当前任务用户写入。

| 表达式 | 时间含义 |
| --- | --- |
| `30 2 * * *` | 每天 02:30 |
| `0 9,18 * * 1-5` | 周一至周五 09:00 和 18:00 |
| `*/15 * * * *` | 每小时第 0、15、30、45 分钟 |

日期和星期同时限制时，常见 cron 实现采用任一匹配触发，不能擅自按“同时满足”理解。排查任务没有运行，依次看 cron 服务、时区、运行身份、路径、权限、环境变量和输出。交互终端的环境不保证被定时任务继承。

练习验收是查看日志中的时间间隔，而不只是成功保存任务表。结束练习用 `crontab -e` 移除自己添加的一行；`crontab -r` 会删除当前用户整份任务表。

## 七、网络配置与访问链路

### 地址、路由与解析

我按链路、地址、路由、名称解析、应用响应逐层看。接口名、连接配置名称和服务监听地址是不同对象，不能因为三者看起来相似就混用。

```bash
ip -br link                  # 接口及链路状态
ip -br addr                  # IP 地址与前缀
ip route                     # 路由表和默认出口
ip route get 192.0.2.10       # 示例目标的选路结果；实际排查需换成目标地址
getent hosts example.com     # 通过系统名称服务查询示例域名

# 使用 NetworkManager 的系统
nmcli device status
nmcli connection show --active
nmcli device show ens160      # ens160 替换为本机接口
```

`192.0.2.0/24` 是文档示例网段，不能直接拿来配置真实服务器。`ip route get` 用于查看内核选路结果，并不代表已成功连接目标。`ping` 成功只证明相应 ICMP 有回应；业务 TCP 端口和 HTTP 请求仍需另外检查。

NetworkManager 中 `device` 面向接口，`connection` 面向连接配置。同一接口可以有多套保存的连接方案。原稿的静态 IP 练习采用“保留旧连接、准备新连接”的方式，我把它理解为变更前必须保留可恢复配置，而非直接修改正在使用的远程连接。

### Netplan 配置

Ubuntu Server 使用 Netplan 时，我先检查 `/etc/netplan/` 已有文件、配置来源和后端。有些文件受云初始化工具管理，新增 YAML 还可能与已有文件合并。

下面仅展示字段结构，假设接口为 `enp1s0`、后端为 `networkd`；地址、网关和 DNS 都是文档示例，不能原样应用。

```yaml
network:
  version: 2
  renderer: networkd
  ethernets:
    enp1s0:                    # 实际接口名以 ip link 为准
      dhcp4: false             # 本例改用手动 IPv4
      addresses: [192.0.2.20/24]
      routes:
        - to: default         # 默认路由
          via: 192.0.2.1
      nameservers:
        addresses: [192.0.2.53]
```

`netplan generate` 解析并生成后端配置，不等于网络已经切换；`netplan try` 会试应用并等待确认。它可能中断远程连接，而且超时或取消后仍需核实实际回退状态，因此网络变更要保留可用控制台与原配置。[Netplan try 文档](https://netplan.readthedocs.io/en/stable/netplan-try/)

验收时重新看 `ip -br addr`、`ip route` 和应用请求；使用 systemd-resolved 时，再看 `resolvectl status`。地址出现只是其中一步，还需要从另一个会话验证远程登录和业务连接。

### 监听、防火墙与请求

假设实验服务应当监听本机 TCP 8080，检查从本机开始：

```bash
# l 看监听、n 用数字、t 看 TCP、p 看进程
sudo ss -lntp 'sport = :8080'

# 用 lsof 从同一端口交叉确认进程
sudo lsof -nP -iTCP:8080 -sTCP:LISTEN

# 实际发起一次 HTTP 请求，5 秒超时，显示响应头与正文
curl -i --max-time 5 http://127.0.0.1:8080/
```

| 观察结果 | 下一步 |
| --- | --- |
| 没有对应监听 | 查服务状态、启动日志、协议与端口配置 |
| 只监听 `127.0.0.1` | 确认是否本来就只供本机代理调用 |
| 本机响应正常，远端超时 | 查绑定地址、路由、主机防火墙及云安全组 |
| HTTP 404 | 已收到 HTTP 响应，查请求路径和路由 |
| HTTP 500 | 查应用日志和依赖，不能仅归为端口不通 |

`ss -lunp` 查看 UDP，`ss -s` 查看摘要，`ss -tan state established` 查看已建立 TCP 连接。`TIME-WAIT` 属于 TCP 关闭过程，不能只凭数量就判定为故障。队列字段含义也随状态变化：监听时关心待接收连接队列，已建立连接时关心收发数据积压。

```bash
# firewalld：先找到实际活动区域，再查询该区域
sudo firewall-cmd --get-active-zones
sudo firewall-cmd --zone=public --list-all
sudo firewall-cmd --permanent --zone=public --list-all

# 使用 UFW 的系统则检查这一套状态
sudo ufw status verbose
```

`public` 只是示例，默认区域不一定就是入站网卡所在区域。firewalld 的运行时配置与永久配置分开保存，重新加载时需要考虑尚未持久化的改动；单独查询某条端口规则也不能覆盖所有规则的实际效果。[firewall-cmd 手册](https://firewalld.org/documentation/man-pages/firewall-cmd.html)

放行前要明确端口、协议和来源。诊断不以关闭整个防火墙作为第一步，也不把“有允许规则”等同于“应用已经正确监听”。

## 八、进程与资源巡检

### 进程、线程与信号

```bash
# 名称精确匹配，并显示命令行
pgrep -a -x sshd

# PID、父进程、用户、状态、CPU 和内存；最多看十条进程记录
ps -eo pid,ppid,user,stat,%cpu,%mem,comm --sort=-%cpu | head -n 11

# 1234 是占位，必须替换为刚查到的 PID
ps -p 1234 -o pid,ppid,user,etime,stat,args
top -H -p 1234               # 观察目标进程的线程
```

PID 会复用，因此处置前要重新核实账号、命令行和启动时间。`ps` 的 CPU 百分比与 `top` 的刷新区间不同，不能不看统计口径就直接横向比较。累计 CPU 时间也不同于进程存活时间。

常见状态中，`R` 表示正在运行或等待 CPU，`S` 表示可中断睡眠，`D` 表示不可中断等待，`T` 表示停止，`Z` 表示等待父进程回收退出状态的僵尸。状态要结合持续时间、资源和业务表现分析。

以下只对自己刚创建的 `sleep` 进程练习信号：

```bash
sleep 300 &
demo_pid=$!                  # 立即保存最近后台任务的 PID
ps -fp "$demo_pid"
```

确认仍是该测试进程后，再执行：

```bash
kill -TERM "$demo_pid"      # 请求正常退出，应用有机会处理清理逻辑
ps -fp "$demo_pid"          # 检查是否已经退出
```

`TERM` 与 `KILL` 不等价，后者无法被目标进程捕获并执行清理。`STOP` 与 `CONT` 是暂停和继续，暂停不会释放已经持有的资源。`HUP` 是否重读配置取决于程序，不能一律当作 reload。由 systemd 管理的进程还可能被自动重启，需要结合服务管理流程。

### CPU 与内存

```bash
uptime                       # 观察 1、5、15 分钟负载
nproc                        # 查看当前进程可用的处理单元数量
top -b -n 2 -d 1             # 两轮批处理输出，间隔 1 秒
free -h                      # 重点结合 available 看余量
vmstat 1 5                   # 连续采样，重点观察后续各行
```

负载均值包含可运行任务及不可中断等待任务，不等于 CPU 利用率。8 个逻辑 CPU 中只有 1 个持续跑满时，整机平均利用率可能约为 12.5%；单线程业务仍可能已经遇到瓶颈。因此 `top` 中的 `1` 分核视图与 `H` 线程视图都很有用。

`top` 的 `P`、`M`、`T` 分别按 CPU、内存、累计 CPU 时间排序，`c` 切换命令行显示，`q` 退出。`us`、`sy`、`id` 分别对应用户态、内核态和空闲；`wa`、`st` 等指标还要结合 I/O 和虚拟化环境理解。多线程进程在常见显示模式下可以超过 100% CPU。

如果安装了 `htop`，可以通过底部帮助使用搜索、过滤、树形视图和排序。看到某进程排在第一位，只说明它在当前观察窗口中相对靠前，还不足以支持直接终止。

内存方面，我不再只盯 `free` 一列。Linux 会使用内存缓存，`available` 提供更有意义的可用量估计；Swap 已有占用也不代表正在持续换页。结合 `vmstat` 后续采样的 `si`、`so`、可用内存趋势和业务延迟，再决定是否继续定位内存大户。

### 容量、inode 与打开文件

```bash
# 对同一个目标路径比较容量与 inode
df -hT /var/log
df -i /var/log

# 在明确范围内逐层查大小；-x 不跨文件系统，-d1 看一层
sudo du -hxd1 /var/log | sort -hr | head -n 6

# 找超过 100 MiB 的普通文件，只列详情，不做删除
sudo find /var/log -xdev -type f -size +100M -exec ls -lh {} +

# 查看链接数小于 1、但仍被打开的文件
sudo lsof +L1
```

容量接近耗尽时可能是少数大文件，inode 接近耗尽时可能是大量小文件。目录明显变小而 `df` 没有回落，需要核对已删除但仍打开的文件，也要排除扫描权限和挂载范围差异。

对于需要保留的已删除日志，恢复副本本身会再次占用空间。释放旧引用之前，旧文件和恢复副本可能同时占用容量，所以恢复位置和剩余空间要提前确认。处理之后还要复查应用能否继续正常写日志。

### 后台任务与会话

`&` 让 Shell 异步运行任务，`nohup` 主要处理挂断信号，`screen` 保留可恢复的交互会话。三者都不能简单等同于具备开机启动和失败重启策略的服务管理器。

```bash
# 短时测试任务；显式处理输入、标准输出和错误输出
nohup sleep 120 > "$ops_lab/work/sleep.log" 2>&1 < /dev/null &
task_pid=$!
ps -fp "$task_pid"
jobs -l
```

重定向顺序有意义：先把标准输出写入文件，再让错误输出指向同一处。`sleep` 正常没有输出，空日志不能证明启动失败。`jobs` 的作业表属于当前 Shell，换终端后应依据已记录 PID 重新检查，而不是继续套用原作业号。

`screen -S ops-study` 创建命名会话，按 `Ctrl+A` 再按 `D` 暂时分离；用 `screen -ls` 查看，再用 `screen -r ops-study` 恢复。会话中的 `exit` 是结束 Shell，与暂时分离不同。

### 主机名与解析

```bash
hostname                     # 当前运行中的名称
hostnamectl status           # 系统记录的主机名信息
cat /etc/hostname            # 常见静态配置位置
getent hosts "$(hostname)"   # 通过名称服务查询当前名称
```

主机名可以用环境、角色、序号组织，例如 `lab-web-01`。修改主机名不会自动完成 DNS、监控或资产登记。直接编辑 `/etc/hostname` 也不保证运行中的名称立即改变，需要使用系统支持的方式应用并核验。重新登录可能只是刷新了终端提示符，不能单独作为验收依据。

## 九、复习与验收

这次整理后，我把复习重点归到四类可验证的任务。每项都要说明命令对象、输出含义和下一步，而不只是记住一组参数。

| 任务 | 验收依据 |
| --- | --- |
| 文件与日志 | 能解释 `find` 与 `grep` 的分工、管道顺序及行数和次数的差别；副本内容可以比较 |
| 权限与协作 | 能同时检查账号会话、每一级父目录、目标文件和 ACL；用目标账号验证权限 |
| 服务与网络 | 能从服务状态、日志、监听、本机请求一路检查到远端路径；区分运行状态与启用状态 |
| 备份与资源 | 备份可恢复并比对；磁盘问题能区分容量、inode 和打开引用；资源判断有连续采样 |

对应的专题记录可以继续展开阅读：[Linux 基础与文件权限](/blog/2026-12-15-linux-basics/)、[用户管理](/blog/2026-12-18-linux-user-management/)、[CPU 排查](/blog/2026-12-22-linux-cpu-troubleshooting/)、[磁盘排查](/blog/2025-05-13-linux-disk-troubleshooting/)、[日志轮转](/blog/2025-06-19-linux-logrotate/)。以后遇到具体问题，我会先查[知识库速查页](/ops/linux-core-commands/)，再回到对应章节核对前提和验收方法。
