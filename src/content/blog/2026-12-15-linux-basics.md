---
title: Linux 基础学习笔记（一）：用户、文件与权限
description: 在同一组实验文件中练习路径、日志检索、手稿比较、权限与所有权，并排查应用读写异常。
pubDate: 2026-12-15
category: 编程学习记录
draft: false
---

同一份手稿，能读取却不能修改，甚至还能把它从目录里删除。这三种操作涉及的权限各不相同。理解它们，先要确认执行命令的用户、命令解析出的路径，以及操作实际改变了哪个对象。

以下示例按 Linux 下的 Bash 和 GNU 命令行工具编写。实验使用普通用户，在同一个终端中依次执行。代码块里的 `#` 是 Bash 或 Python 注释，可以随命令复制。标为“输出”的内容仅供核对。涉及账户变更的命令单列为管理员示例。

## 一、终端与工作目录

终端显示输入和输出，Shell 负责解释命令行。以 `ls -lah /home` 为例，Shell 启动 `ls`，把选项和路径传给它。换成 `cd` 时，Bash 自己切换当前目录，因此后续命令用到的相对路径也会改变。

```bash
echo "$SHELL"          # 查看环境变量中记录的登录 Shell
ps -p "$$" -o comm=    # $$ 是当前 Shell 的进程号，只输出进程名
pwd                    # 显示当前目录的绝对路径
ls -lah /home          # -l 详细信息，-a 含隐藏项，-h 用易读单位显示大小
```

前两行可能给出不同的结果。例如登录时使用 Bash，随后手动启动 Zsh，环境变量可能保留原来的值。查参数时，外部程序可以用 `ls --help` 或 `man ls`，Bash 内置命令可用 `help cd`。终端中按 Tab 补全路径，Ctrl+R 搜索历史，Ctrl+C 向前台进程组发送中断信号。

### 实验目录

```bash
# 在用户主目录下创建唯一的新目录。每次重做都会得到不同路径。
LAB=$(mktemp -d "$HOME/linux-lab.XXXXXX")

# 确认输出以自己的主目录开头。若创建失败，先停止，不继续执行文件操作。
printf '实验目录：%s\n' "$LAB"
cd -- "$LAB" && pwd    # 仅当切换成功时才打印实际位置
```

后面所有实验都使用 `$LAB`。保留上面的路径，重新打开终端后可以把它重新赋给 `LAB`。引号能保证路径中即使带有空格，也只作为一个参数传给命令。

## 二、用户与用户组

Linux 使用数字标识用户和用户组。文件记录所有者 UID 与所属组 GID。读取文件时，系统根据进程身份和文件权限判断访问请求。登录账户、后台服务账户和通过 sudo 执行命令时的身份可能各不相同。

```bash
whoami                      # 当前有效用户名
id                          # 当前进程的用户编号、主组及附加组
groups                      # 只查看组名，便于核对项目组成员身份
who                         # 查看系统中已有的登录会话
w                           # 补充登录时间、空闲时间和正在运行的任务
getent passwd "$(whoami)"   # 用当前用户名查询一条账户记录
getent group "$(id -gn)"    # -g 取主组，-n 将编号转换成名称
```

示例账户记录：

```text
student:x:1000:1000:Student:/home/student:/bin/bash
```

| 位置 | 示例值 | 含义 |
| --- | --- | --- |
| 1 | student | 登录名 |
| 2 | x | 密码占位符，密码散列通常由 shadow 机制管理 |
| 3、4 | 1000、1000 | UID 与主组 GID，数值相同也各有含义 |
| 5 | Student | 账户描述 |
| 6 | /home/student | 主目录 |
| 7 | /bin/bash | 登录 Shell |

本地用户和组分别记录在 `/etc/passwd`、`/etc/group` 中。系统也可能通过目录服务查询身份，因此排查实际账户时使用 `getent` 更合适。组记录末尾没有列出某个用户，也不能据此断定他不属于该组，主组关系可以记录在用户条目中。

## 三、路径与目录

根目录 `/` 是绝对路径的起点。相对路径从当前工作目录开始解析。目录中的 `.` 表示自身，`..` 指向上级目录。Bash 会将未加引号、位于路径开头的 `~` 展开为主目录。

```bash
cd "$LAB"                                 # 回到实验目录
mkdir -p project/{src,config,logs,backup}  # Bash 展开出四条路径，-p 同时创建父目录
cd project/src                            # 相对路径，进入源码目录
pwd                                       # 末尾应为 /project/src
cd ..                                     # 退回 project
cd -                                      # 回到上一次所在的 src，并打印路径
cd "$LAB"                                 # 为下一节恢复工作目录
```

| 目录 | 常见内容 |
| --- | --- |
| /home、/root | 普通用户主目录的常用位置、root 的主目录 |
| /etc、/opt | 系统配置、附加应用程序 |
| /var/log、/var/lib | 运行日志、服务持久化数据 |
| /usr、/bin | 程序及共享资源，部分系统将 /bin 链接到 /usr/bin |
| /tmp、/mnt | 临时文件、临时挂载点 |
| /dev、/proc、/sys | 设备文件、进程信息、内核与设备信息 |

### Python 路径

执行 `python /opt/myapp/main.py` 时，程序继承启动者的工作目录。直接打开 `config.json` 可能读到启动目录里的同名文件。以下示例适用于配置与脚本放在同一目录的项目，需要保存为脚本，并准备对应的配置文件。

```python
from pathlib import Path

# __file__ 指向当前脚本。resolve() 得到绝对路径，parent 取所在目录。
base_dir = Path(__file__).resolve().parent

# 例如脚本在 /opt/myapp/main.py，这里就会读取 /opt/myapp/config.json。
config_path = base_dir / "config.json"
config_text = config_path.read_text(encoding="utf-8")  # 返回文本，尚未解析 JSON
```

## 四、文件操作

```bash
cd "$LAB"
touch notes.txt file1.txt file2.txt file3.txt  # 新文件为空，已有文件只更新时间戳
printf '第一版\n' > notes.txt                  # 写入一行，覆盖原内容
cp notes.txt project/backup/                   # 保留原文件，在 backup 下生成同名副本
cp notes.txt notes_backup.txt                  # 在当前目录复制，同时指定新文件名
mv file1.txt project/src/                      # 移动后当前目录不再有 file1.txt
mv file2.txt report.txt                        # 同一目录内改名
cp -r project project_copy                     # 连同子目录一起复制
touch .example                                 # 创建以点开头的隐藏文件
ls -a                                          # 检查 .example 和复制结果
```

同一文件系统内的改名通常只需要更新目录项。跨文件系统的移动往往涉及复制文件数据和删除源文件，因此大文件跨盘移动所需的时间会显著增加。

### 删除操作

以下命令只处理刚创建的实验文件和副本。先逐行核对目标。带确认提示的命令需要在终端中单独执行。

```bash
ls -ld "$LAB/file3.txt" "$LAB/project_copy"  # -d 查看目录本身，核对路径
rm -i "$LAB/file3.txt"                       # 删除前询问，输入 n 可以取消
mkdir "$LAB/empty_dir"                       # 新建一个空目录
rmdir "$LAB/empty_dir"                       # 仅空目录可删除
rm -rI "$LAB/project_copy"                   # GNU rm：递归删除副本，操作前统一询问
```

文件名以点开头只影响默认显示。项目里的 `.env` 是否可读，仍由文件和上级目录的权限决定。

## 五、日志与重定向

### 样本日志

下面的六行日志供后续实验共用。第一行的 `>` 指定写入目标，`<<'EOF'` 让 Shell 按原样读取多行文本。末尾的 EOF 必须单独占一行，前面不要缩进。

```bash
cd "$LAB"
cat > app.log <<'EOF'
2026-12-15 09:00:01 INFO Application started
2026-12-15 09:00:03 INFO Database connected
2026-12-15 09:01:15 WARNING Request timeout
2026-12-15 09:02:21 ERROR Database unavailable
2026-12-15 09:03:10 INFO Connection restored
2026-12-15 09:04:05 ERROR Invalid response
EOF
```

```bash
cat app.log         # 顺序输出六行
nl -ba app.log      # 显示行号，-ba 让空行也参与编号
head -n 3 app.log   # 只显示开头三行，包括第一次超时告警
tail -n 2 app.log   # 只显示末尾两行，包括最后一次 ERROR
wc -l app.log       # 统计换行符，本例有 6 个
```

大文件可以使用 `less app.log` 分页打开，输入 `/ERROR` 搜索，按 n 查下一项，按 q 退出。跟踪持续写入的文件可使用 `tail -f app.log`，按 Ctrl+C 停止跟踪。

### 标准输出与错误输出

进程通常使用 0、1、2 分别表示标准输入、标准输出和标准错误。下列命令故意传入一个不存在的文件，让一次执行同时产生正常结果和错误信息。

```bash
printf '第二版\n' >> notes.txt    # 追加一行，保留原来的“第一版”
cat notes.txt                    # 应依次看到第一版、第二版

# notes.txt 存在，它的名称写入 found.txt。missing_file 不存在，报错写入 error.log。
ls notes.txt missing_file > found.txt 2> error.log
cat found.txt                    # 只看到 notes.txt
cat error.log                    # 看到包含 missing_file 的报错，文字随系统语言变化
```

以下两行使用相同的输入，只有重定向顺序不同。两次 `ls` 都会因为文件缺失返回非零状态，这是实验预期。

```bash
# 第一步把输出 1 指向 all.log，第二步让错误 2 复制此时 1 的去向。
ls notes.txt missing_file > all.log 2>&1

# 第一步让错误 2 指向原终端，随后只把输出 1 改到 names.log。
ls notes.txt missing_file 2>&1 > names.log
```

`2>&1` 复制的是执行到这一位置时文件描述符 1 的目标。第二条命令执行后，终端出现报错，`names.log` 里只有文件名。后台任务的日志缺失时，可以从这里检查错误信息实际去了哪里。

## 六、文本检索与统计

```bash
grep -n 'ERROR' app.log              # -n 保留原始行号，应命中第 4、6 行
grep -i 'error' app.log              # -i 忽略大小写，小写也能匹配 ERROR
grep -E 'ERROR|WARNING' app.log      # -E 开启扩展正则，竖线表示两者任选其一
grep -C 1 'Database unavailable' app.log  # 同时显示命中行前后各一行
```

第 4 行前一条记录是请求超时，后一条是连接恢复。这三行能够确定事件顺序。若要证明两次异常来自同一请求，还需要请求编号或其他关联字段。

### 管道拆分

先观察每一步结果，再组合完整命令。日期占第一列，时间占第二列，日志级别恰好是第三列。

```bash
awk '{print $3}' app.log             # 每行只保留级别，得到 INFO、INFO、WARNING……
awk '{print $3}' app.log | sort      # 把相同级别排列在一起
awk '{print $3}' app.log | sort | uniq -c  # 对每一组相邻的相同行计数
```

输出（省略前导空格）：

```text
2 ERROR
3 INFO
1 WARNING
```

如果跳过 `sort`，最后一次 INFO 与前两次之间隔着其他级别，就会单独形成一组。这个差异可以直接用 `awk '{print $3}' app.log | uniq -c` 验证。

### 文件范围

```bash
# 在前面创建的 src 中加入一条可检索的标记。
printf '# TODO: 补充日志格式检查\n' > project/src/main.py

find project -type d                     # 只列目录
find project -type f -name '*.py'        # 只列 Python 文件，单引号保留通配符给 find
find project -type f -size +10M          # 大于 10 MiB，本例通常没有输出
find project -type f -mtime -1           # 修改时间距今不足 24 小时

# {} 由 find 替换成匹配路径，+ 允许多条路径交给同一次 grep。
# -n 输出行号，-H 即使只查一个文件也输出文件名。
find project -type f -name '*.py' -exec grep -nH 'TODO' {} +
```

预期命中 `project/src/main.py:1:# TODO: 补充日志格式检查`。如果项目里同时有备份和源码，限定起点为 `project/src` 可以进一步缩小范围。

## 七、文件比较

```bash
cd "$LAB"
# 每个参数写成独立一行。两版配置的主机名相同，其余三个字段不同。
printf '%s\n' host=localhost port=8000 debug=true timeout=30 > config_v1.txt
printf '%s\n' host=localhost port=8080 debug=false timeout=60 > config_v2.txt

diff -u config_v1.txt config_v2.txt   # 左侧是旧版，右侧是新版，-u 保留上下文
cmp config_v1.txt config_v2.txt       # 报告首次不同的字节和行号
sha256sum config_v1.txt config_v2.txt # 为两份文件分别计算摘要
```

`diff -u` 的主要输出如下。开头的减号表示旧版内容，加号表示新版内容，空格开头的行供定位。

```diff
@@ -1,4 +1,4 @@
 host=localhost
-port=8000
-debug=true
-timeout=30
+port=8080
+debug=false
+timeout=60
```

`@@ -1,4 +1,4 @@` 表示旧版和新版的这一段都从第 1 行开始，各包含 4 行。若只需判断文本是否发生变化，可以检查 `diff` 的退出状态。0 表示相同，1 表示存在差异，大于 1 表示比较遇到错误。把它接入自动化脚本时，应区分“发现差异”和“文件未能打开”。

## 八、手稿之谜

这部分用自建的三份手稿练习文件筛选与版本核对。目标是定位已发布的文件，找出年份第一次发生变化的版本，并核对作者字段。

```bash
mkdir -p "$LAB/manuscripts"
cd "$LAB/manuscripts"

# 初稿包含四行。正文中的 2024 是项目年份，不能当成文件创建时间。
printf '%s\n' 'Chapter 1: Introduction' 'The project started in 2024.' \
    'Author: Unknown' 'Status: Draft' > draft_v1.txt

# sed 将替换后的文本写入新文件，保留第一版作为比较基准。
sed 's/2024/2025/' draft_v1.txt > draft_v2.txt

# 两条 -e 分别改作者和状态。^ 与 $ 限定整行，避免误改正文中的同名词。
sed -e 's/^Author: Unknown$/Author: Alice/' \
    -e 's/^Status: Draft$/Status: Published/' draft_v2.txt > final.txt
```

续行符 `\` 必须是行尾最后一个字符。这里用不同的文件名接收输出。若把第一条替换写成读取和覆盖同一文件，Shell 会先清空输出目标，随后 sed 读到的就是空文件。

```bash
wc -l *.txt                          # 三个文件各 4 行，共 12 行
grep -nH '^Author:' *.txt             # 逐份打印作者字段，核对文件名与行号
grep -l '^Status: Published$' *.txt   # 小写 L 只输出命中的文件名，预期为 final.txt
diff -u draft_v1.txt draft_v2.txt     # 核对第一处变化，年份从 2024 改为 2025
diff -u draft_v2.txt final.txt        # 核对作者与发布状态两处变化
```

| 文件 | 项目年份 | 作者 | 状态 |
| --- | ---: | --- | --- |
| draft_v1.txt | 2024 | Unknown | Draft |
| draft_v2.txt | 2025 | Unknown | Draft |
| final.txt | 2025 | Alice | Published |

三份手稿行数完全相同，内容却逐步变化。若直接比较初稿和终稿，只能知道三个字段改过。加入中间版本后，才能确定在这组样本里，年份更新早于作者补录。真实文档中的作者字段可以由任何有写权限的人编辑，确认实际修改者还需要版本控制或审计记录。

## 九、文件权限

```bash
cd "$LAB/manuscripts"     # 后面几节均以这里的 final.txt 为例
chmod 640 final.txt       # 明确设置权限，避免受创建文件时的默认值影响
ls -l final.txt           # 观察输出最左边的权限字段
stat -c '%A %a %U %G %n' final.txt  # 依次显示符号权限、数字权限、所有者、组、文件名
```

假设用户和主组都叫 student，最后一条输出为：

```text
-rw-r----- 640 student student final.txt
```

把第一段从左到右拆开阅读：

```text
-     rw-     r--     ---
类型  所有者  所属组  其他用户
```

第一位常见的值有 `-`（普通文件）、`d`（目录）和 `l`（符号链接）。后面每三位是一组权限。读、写、执行分别对应 4、2、1，因此所有者的 6 是 4+2，所属组的 4 只允许读取，其他用户的 0 表示没有对应权限。

| 权限 | 普通文件 | 目录 |
| --- | --- | --- |
| r | 读取内容 | 列出目录项名称 |
| w | 改写内容 | 通常还需 x 才能增删和重命名目录项 |
| x | 允许按程序执行，还需有效的程序格式等条件 | 沿路径查找目录项、进入目录 |

### 权限变化

```bash
chmod g+w final.txt    # 640 → 660，组成员增加写权限
chmod o+r final.txt    # 660 → 664，其他用户增加读权限
chmod o-r final.txt    # 664 → 660，撤回刚才开放的读权限
chmod g-w final.txt    # 660 → 640，恢复实验初始值
stat -c '%a' final.txt # 预期输出 640
```

这里的 u、g、o 分别代表所有者、所属组和其他用户，a 表示全部三类。符号模式只改指定的位，数字模式适合已知完整目标权限的情况。以上只描述文件本身；实验目录由 mktemp 创建，其他用户通常也无法穿过最外层目录。

### 只读文件的删除

```bash
# 使用独立副本做实验，保留 final.txt。
mkdir -p "$LAB/delete-test"
cp final.txt "$LAB/delete-test/copy.txt"
chmod 400 "$LAB/delete-test/copy.txt"   # 所有者只读，不能直接改写内容
ls -ld "$LAB/delete-test"               # 确认当前用户对父目录拥有 w 和 x
rm -i "$LAB/delete-test/copy.txt"       # 输入 y，只删除这份实验副本
```

修改正文需要文件写权限，删除名称则要修改父目录中的目录项。因此即使文件只有读取权限，目录所有者仍可能删除它。共享目录中的粘滞位、只读挂载或文件的不可变属性等条件也会影响结果。

## 十、所有权与用户组

假设配置文件归 Alice 所有，所属组为 backend，权限为 640。Alice 可以读写，backend 组内其他成员只读，其他用户不能访问。传统权限检查会先匹配所有者，再考虑所属组，最后才是其他用户。若 Alice 同时属于 backend，系统仍按所有者类别检查她对该文件的权限。

以下是**管理员场景示例**。假设服务器上已有 developer01、developers 和独立的共享文件。各行代表不同管理目的，选择对应的一行即可。命令中的示例路径与前面的个人实验目录分开。

```bash
# 先确认目标用户和组确实存在。
id developer01
getent group developers

# 只移交所有者，原所属组保留。
sudo chown developer01 /srv/project/report.txt

# 同时移交所有者和组，冒号左边是用户名，右边是组名。
sudo chown developer01:developers /srv/project/report.txt

# 只变更组。以下两种写法效果相同，任选一条。
sudo chgrp developers /srv/project/report.txt
sudo chown :developers /srv/project/report.txt

# 核对最终的所有者、所属组与权限，避免只改了组却没开放组读取权限。
stat -c '%U %G %a %n' /srv/project/report.txt
```

普通文件所有者通常可以把文件改到自己所属的组，转移文件所有权通常需要管理员权限。团队共享还需要允许成员逐级穿过父目录。只在个人主目录里改一个文件的组，协作者可能仍然无法打开它。

## 十一、默认权限

进程创建文件时先申请一组权限，`umask` 会屏蔽其中指定的位。在不受默认 ACL 影响的常见情况下，普通文件通常申请 666，目录通常申请 777，最终权限按 `申请权限 & ~umask` 计算。

| umask | 新建普通文件 | 新建目录 |
| --- | --- | --- |
| 022 | 644 | 755 |
| 027 | 640 | 750 |
| 077 | 600 | 700 |
| 002 | 664 | 775 |

```bash
cd "$LAB"
umask                      # 先记下当前 Shell 的设置
(
    umask 077              # 圆括号内启动子 Shell，屏蔽组和其他用户的权限
    touch private.txt      # 首次创建时预期为 600
    mkdir private_dir      # 目录所有者还需进入权限，预期为 700
    stat -c '%a %n' private.txt private_dir
)
umask                      # 回到父 Shell，输出应与第一行相同
```

这里可以用 077 验证为什么不能直接做减法。普通文件申请的权限原本就没有执行位，屏蔽位只会清除已有权限。再次对已存在的文件运行 touch 也不会重新分配权限，修改已有文件仍需使用 chmod。

## 十二、inode 与链接

目录项保存文件名与 inode 的对应关系。inode 记录类型、所有权、权限、大小、时间戳和硬链接数等元数据。同一文件系统内，多个名称可以指向同一个 inode。

```bash
cd "$LAB/manuscripts"
ln final.txt final_hard.txt      # 给同一文件增加一个名称
ln -s final.txt final_soft.txt   # 创建一条保存相对路径 final.txt 的符号链接
ls -li final*.txt                # 最左列是 inode 编号，权限后的数字是硬链接数
readlink final_soft.txt          # 只读出链接存放的路径，预期为 final.txt
```

观察 `final.txt` 和 `final_hard.txt`，两者的 inode 应相同，硬链接计数均为 2。符号链接拥有自己的 inode，不增加目标文件的硬链接计数。

```bash
mv final.txt renamed.txt    # 暂时移走符号链接所指向的名称
head -n 1 final_hard.txt    # 硬链接仍能读取第一行
ls -l final_soft.txt        # 链接本身仍然存在，仍指向 final.txt
test -e final_soft.txt || echo '目标路径已失效'  # -e 会跟随符号链接检查目标
mv renamed.txt final.txt    # 恢复名称，符号链接重新可用
head -n 1 final_soft.txt    # 再读一次，应显示 Chapter 1: Introduction
```

这组实验只改变名称，文件内容始终保持相同。符号链接中的相对路径以链接所在目录为基准。将它单独移到其他目录，即使链接中保存的字符串没有变化，解析出的实际目标也可能改变。

## 十三、部署排查

### SQLite 写入

应用报告 `attempt to write a readonly database` 时，数据库文件本身只是检查范围的一部分。在某些日志模式下，SQLite 还需要在同一目录创建或维护日志、WAL 和共享内存文件。运行账户能读写已有数据库，却无法在父目录创建文件，同样可能导致事务失败。

假设服务名为 myagent，数据库位于 `/opt/myagent/data/agent.db`。以下检查适用于具备 systemd 和 namei 的 Linux 服务器，实际执行时要换成真实路径。

```bash
# 读取服务单元配置的账户。若字段为空，结合服务类型和实际进程确认身份。
systemctl show myagent -p User -p Group

# 从根目录开始逐级显示权限及所属用户，定位路径中缺少 x 的那一级。
namei -l /opt/myagent/data/agent.db

# -d 只查看目录本身，下一行单独查看数据库文件。
ls -ld /opt/myagent/data
ls -l /opt/myagent/data/agent.db
```

### 日志写入

日志文件尚未创建时，进程需要在日志目录下创建目录项；日志已存在时，追加内容需要文件写权限；日志轮转又可能涉及重命名旧文件和创建新文件。一个程序日常运行正常、到轮转时才报错，往往值得先查目录权限。

```bash
namei -l /opt/myagent/logs/app.log  # 即使最后文件不存在，也能检查到父目录
ls -ld /opt/myagent/logs           # 检查谁有权在目录中创建或改名
ls -l /opt/myagent/logs/app.log    # 检查谁有权向已有文件写入
```

遇到权限错误时，先写清楚执行身份、目标路径和失败的操作。日志追加、数据库辅助文件创建、只读文件删除分别涉及不同对象。前面的手稿实验已经给出了最简单的验证方法：保留同一份内容，只改变名称、目录或权限中的一项，再观察哪一步的结果发生了变化。
