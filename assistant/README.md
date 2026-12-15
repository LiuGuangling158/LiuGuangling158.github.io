# 小流光接入说明

生产环境使用 GitHub OAuth 和 Cloudflare Workers，只有站长账号获准调用模型。前端使用 public/assistant，首页和文章页分别通过 index 和 PostLayout 加载 Companion。密钥通过 Wrangler Secrets 配置。

## 新环境配置（当前环境已初始化）

1. 在 GitHub 创建独立 OAuth App。首页为 https://liuguangling158.github.io ，回调为 https://liuguangling158.github.io/assistant/return/ 。使用默认公开资料权限。不要使用博客管理令牌。
2. 在此目录通过已登录的 Cloudflare Wrangler 创建数据库，执行 npx wrangler d1 create liuguang-study 。将返回的数据库 ID 填入 wrangler.toml。OWNER_ID 填站长 GitHub 数字 ID 字符串，GITHUB_CLIENT_ID 填 OAuth 应用公开 ID。SITE 不带结尾斜杠。
3. 执行 npx wrangler d1 execute liuguang-study --remote --file=schema.sql 初始化数据库。运行 npx wrangler deploy 部署 Worker。通过 npx wrangler secret put GITHUB_CLIENT_SECRET 和 npx wrangler secret put DEEPSEEK_API_KEY 的交互提示分别写入密钥。密钥只保存在服务端。
4. 把 Worker 的 HTTPS 地址（无末尾斜杠）和公开 Client ID 填入 public/assistant/config.js 的 api 和 clientId。在站点根目录执行 npm run build。发布前端后用站长账号测试授权、发送和退出，另用未授权账号确认拒绝。可先上线空配置的回调页。
5. 本地运行 node assistant/test.mjs（Node 24）使用内存 SQLite 和模拟请求测试，无外部调用。

## 登录与用量

只有站长可调用模型。会话保存在当前标签页，8 小时后到期。D1 保存会话摘要、用户 ID 和过期时间，不再记录调用次数。单次回答最多 1024 tokens，应用不设每分钟或每日次数上限。模型按实际用量计费。

首页的四项介绍和笔记检索在浏览器中完成。登录后主动发送问题才会把问题、当前页面资料和上一轮对话摘要传给模型。
