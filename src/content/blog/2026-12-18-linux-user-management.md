---
title: Linux 基础学习笔记（二）：用户管理、组权限与密码锁定
description: 在 LabEx 中创建 joker 和 bob，核对家目录、登录 Shell 和附加组，再用两次 su 登录对照密码锁定的效果，最后检查用户删除后的账户记录与文件。
pubDate: 2026-12-18
category: 编程学习记录
draft: false
---

删除 `bob` 时，终端最后留下一句 `mail spool (/var/mail/bob) not found`。单看这行，我一时拿不准用户到底删掉了没有。接下来我查了两处，一处是 `/etc/passwd`，另一处是 `/home/bob`。前者没有匹配到用户，后者也已经不存在。

[上一篇笔记](/blog/2026-12-15-linux-basics/)里，我从文件的所有者、所属组和权限位入手，判断一个用户能对文件做什么。这次换个方向，从创建用户开始，看看这些身份信息存在哪里，改完之后又该去哪里核对。

我在 LabEx 的临时环境里用了两个账户。`joker` 用来练习修改登录配置、追加用户组和锁定密码，`bob` 用来观察家目录的创建与删除。下面涉及授予管理权限和删除文件的操作都限于实验账户，代码块中的输出已做脱敏处理。

## 一、账户记录与家目录

我先用最简写法创建 `joker`，再从本地账户文件里找出对应的一行。

```bash
sudo useradd joker               # 使用当前系统的默认设置创建本地用户
grep -w 'joker' /etc/passwd      # 按完整单词匹配，查看账户记录
```

```text
joker:x:5001:5001::/home/joker:/bin/sh
```

这一行里有两个相邻的冒号。最初我按有内容的部分去数，容易把家目录当成第五列。按冒号分隔后，即使字段为空，也要为它保留一个位置。

| 字段 | 本次记录 | 含义 |
| --- | --- | --- |
| 1 | `joker` | 登录名 |
| 2 | `x` | 密码占位符，密码相关信息由影子密码文件保存 |
| 3 | `5001` | 用户 ID（UID） |
| 4 | `5001` | 主组 ID（GID） |
| 5 | 空 | 账户说明，可填写姓名等信息 |
| 6 | `/home/joker` | 登录时使用的家目录路径 |
| 7 | `/bin/sh` | 默认登录 Shell |

这里两个 `5001` 数值碰巧相同。回到上一篇的 `ls -l`，文件的所有者对应 UID，所属组对应 GID。以后想跳过名称解析、直接看文件记录的数字编号，可以用 `ls -ln`。

创建 `bob` 时，我多加了一个 `-m`，随即检查目录本身。

```bash
sudo useradd -m bob       # 家目录不存在时创建它，并按系统配置复制初始文件
sudo ls -ld /home/bob     # -l 显示详细属性，-d 查看目录本身
```

```text
drwxr-x--- 2 bob bob 57 Dec 18 11:24 /home/bob
```

从左往右读，`d` 表示目录，`rwx` 允许所有者列出、进入并修改目录项，`r-x` 允许同组用户列出和进入目录，最后的 `---` 表示其他用户没有对应的权限位。按上一篇学过的数字写法，这组权限是 `750`。

这两次操作留下的证据有一点差别。我确实看到了 `/home/bob` 的目录属性。对 `joker`，我当时只查了账户记录。**记录里出现 `/home/joker`，还不足以证明磁盘上已经有这个目录。** 省略 `-m` 时是否自动创建家目录，取决于系统默认配置。

## 二、家目录迁移与登录 Shell

我先给 `joker` 设置密码，随后把家目录路径改成 `/home/wayne`。输入新密码时，终端不会回显字符，按提示输入两遍即可。

```bash
sudo passwd joker                      # 为 joker 设置登录密码
sudo usermod -d /home/wayne joker      # 修改账户记录中的家目录路径
grep '^joker:' /etc/passwd             # 只匹配第一列恰好是 joker 的行
```

```text
joker:x:5001:5001::/home/wayne:/bin/sh
```

用户名仍然是 `joker`，UID 和 GID 也都没变。第六列已经变成 `/home/wayne`。这让我注意到，用户名和家目录最后一级目录名可以不同。

`useradd` 和 `usermod` 都有 `-m`，含义要结合命令来记。

| 需求 | 写法 | 作用 |
| --- | --- | --- |
| 新建用户时创建家目录 | `useradd -m bob` | 为新账户准备家目录 |
| 只修改账户登记的路径 | `usermod -d /home/wayne joker` | 修改第六列，原目录内容不会随之迁移 |
| 更改路径并迁移已有内容 | `usermod -m -d /home/wayne joker` | 从原家目录迁移内容，需要原目录存在 |

第三行是我复盘时补记的替代写法。如果已经执行过第二行，系统登记的原路径就变了。此时再照抄第三行，命令也无法凭空知道之前的路径是 `/home/joker`。我会先检查两个目录的实际状态和所有权，再决定怎么处理文件。

```bash
# 补充检查。分别确认新旧路径是否存在、归谁所有
sudo ls -ld /home/joker /home/wayne
```

接着，我把默认 Shell 改为 Bash。第一次检查时敲错了路径。

```bash
sudo usermod -s /bin/bash joker    # 修改后续登录使用的 Shell
grep -w 'joker' /tsc/passwd        # 当时的误输入，目录名把 etc 写成了 tsc
```

```text
grep: /tsc/passwd: No such file or directory
```

报错开头写的是 `grep`。出错的是查询这一步，所以我只改了查询路径，没有再执行一次 `usermod`。

```bash
grep '^joker:' /etc/passwd         # 重新核对第六列和第七列
```

```text
joker:x:5001:5001::/home/wayne:/bin/bash
```

## 三、附加组与 sudo 权限

```bash
sudo usermod -aG sudo joker    # 保留已有附加组，将 joker 追加到 sudo 组
groups joker                   # 从账户和组信息中查询 joker 所属的组
```

```text
joker : joker sudo
```

同一条命令里出现了两次 `sudo`。开头的 `sudo` 用来取得执行 `usermod` 所需的权限，`-aG` 后面的 `sudo` 是要加入的组名。

这里最值得单独记的是小写 `-a`。大写 `-G` 指定附加组列表，单独使用会把原来未列出的附加组移除。只想增加一个组时，要把 `-a` 和 `-G` 一起用。主组则由小写 `-g` 指定。

`groups joker` 能查到组成员关系。已经打开的 Shell 可能还保留着登录时取得的组列表，所以我重新登录了一次。

```bash
su - joker      # 输入 joker 的密码，启动该用户的登录 Shell
```

我在这个会话里通过 `sudo` 读取了 `/etc/shadow`，说明当时的授权策略允许这项操作。复习时我会把下面几项检查分开做，既能确认身份，也能少显示不必要的敏感信息。

```bash
# 以下是补充验证命令，在 joker 的登录会话中执行
id              # 查看当前进程的 UID、主组和附加组
pwd             # 查看实际工作目录，可与 /etc/passwd 第六列对照
sudo -l         # 列出当前用户按本机策略获准执行的命令
sudo passwd -S joker  # 查看密码状态，无需打印任何账户的密码哈希
```

`sudo` 组具体能做什么由本机策略决定。对这次实验而言，`groups joker` 回答了“属于哪些组”，实际执行结果则说明“这个会话获准做什么”。

## 四、密码锁定与登录验证

`/etc/passwd` 第二列里的 `x` 在设置密码前就已经存在。要判断密码能否使用，我更关心 `passwd -S` 输出的第二列。`P` 表示设置了可用的密码，`L` 表示密码被锁定，`NP` 表示没有密码。密码状态只是登录条件之一。

我先从 `joker` 的 Shell 退出，回到原来的普通实验账户。接下来的两次 `su` 都从这个账户发起，使用同一个目标用户名，便于对照结果。

```bash
exit                     # 退出 joker 会话，返回原实验账户
sudo passwd -l joker     # 小写 l，锁定 joker 的密码
su - joker               # 用原密码尝试登录，观察认证结果
```

```text
Password:
su: Authentication failure
```

这次登录失败，当前身份仍是原实验用户，可以直接接着执行解锁操作。

```bash
sudo passwd -u joker     # 恢复锁定前的密码状态
su - joker               # 再次输入原密码，本次成功进入 joker 的登录 Shell
exit                     # 验证完成后退出，回到原实验账户
```

锁定和解锁后，`passwd` 都打印了同一句 `password expiry information changed.`。只看这句话很难判断最后处于哪种状态。两次登录的结果恰好提供了对照，锁定后原密码认证失败，解锁后原密码又能使用，期间我没有重设密码。

**这次验证的范围是密码认证。** 锁定密码不会主动结束已建立的会话。至于 SSH 密钥等其他认证方式能否继续使用，还要看相应服务与系统的账户策略。

## 五、删除账户与邮件提示

最后我用 `bob` 验证 `userdel -r`。这个选项会一并处理用户的家目录及其中的文件和本地邮件文件。实际维护时，执行前要核对目标账户、登记的家目录和备份情况。

```bash
# 以下删除操作只针对这次新建、确认无需保留数据的 bob
sudo userdel -r bob
```

```text
userdel: bob mail spool (/var/mail/bob) not found
```

这次我先看提示里写的具体路径。`/var/mail/bob` 是本地邮箱文件，和刚才检查权限的 `/home/bob` 是两个位置。系统没有找到邮箱文件，另外两项还需要各查一次。

```bash
grep -w 'bob' /etc/passwd   # 本次没有匹配输出
sudo ls -ld /home/bob       # 再检查原家目录本身
```

```text
ls: cannot access '/home/bob': No such file or directory
```

创建时我用 `ls -ld` 看到了 `bob` 的目录权限，删除后用同一条命令确认这个路径已不存在。再结合本地账户记录中已经找不到 `bob`，可以确认这两项清理都完成了。如果用户曾经在家目录之外创建文件，仍然需要另行检查。遇到这种情况，我会在删除账户之前记下它的数字 UID，方便之后核对文件归属。

## 六、复习速查

| 我想确认的事情 | 优先使用的命令 |
| --- | --- |
| 账户登记的家目录和登录 Shell | `getent passwd joker` |
| 家目录是否存在、所有者是谁 | `ls -ld /home/wayne` |
| 账户登记了哪些用户组 | `groups joker` |
| 当前会话实际取得了哪些组 | `id` |
| 当前用户获准执行哪些管理命令 | `sudo -l` |
| 密码是否锁定 | `sudo passwd -S joker` |

回头看这次实验，我最容易混在一起的是账户里写的路径、磁盘上的目录和登录后所在的位置。下次再改家目录，我会在修改前后各留一份账户记录和目录属性，登录后再执行一次 `pwd`。这样就能说清楚路径改到了哪里、原来的文件有没有迁走，以及用户最后进入了哪个目录。

## 参考资料

- Linux 用户管理手册 [useradd(8)](https://man7.org/linux/man-pages/man8/useradd.8.html) 与 [usermod(8)](https://man7.org/linux/man-pages/man8/usermod.8.html)
- 密码状态与锁定 [passwd(1)](https://man7.org/linux/man-pages/man1/passwd.1.html)
- 账户及文件清理 [userdel(8)](https://man7.org/linux/man-pages/man8/userdel.8.html)
