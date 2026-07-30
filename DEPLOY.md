# WordCardSelection 手动部署完整教程

> 适用环境：Windows 10/11（PowerShell）、macOS（Zsh）、Linux（Bash）  
> 最后更新：2026-07-31  
> 部署目标：Cloudflare Pages + Cloudflare D1（边缘数据库）

---

## 目录

1. [整体部署流程图](#1-整体部署流程图)
2. [前置条件](#2-前置条件)
3. [步骤一：安装 Node.js 与依赖](#3-步骤一安装-nodejs-与依赖)
4. [步骤二：Cloudflare 账号与 D1 数据库创建](#4-步骤二cloudflare-账号与-d1-数据库创建)
5. [步骤三：D1 建表与导入词汇](#5-步骤三d1-建表与导入词汇)
6. [步骤四：配置环境变量（Turnstile）](#6-步骤四配置环境变量turnstile)
7. [步骤五：本地构建前端](#7-步骤五本地构建前端)
8. [步骤六：部署到 Cloudflare Pages](#8-步骤六部署到-cloudflare-pages)
9. [常见问题排查（FAQ）](#9-常见问题排查faq)
10. [项目配置速查表](#10-项目配置速查表)

---

## 1. 整体部署流程图

```
┌─────────────────────────────────────────────────────────────┐
│                     CF-WordCardSelection                     │
│                        部署全流程                             │
└─────────────────────────────────────────────────────────────┘
                            │
                            ▼
  ┌───────────────────────────────────────────────────┐
  │ Step 1: 环境准备                                  │
  │   Node.js ≥ 18 + npm                              │
  │   wrangler CLI（已在 devDependencies 中）          │
  │   Cloudflare 账号（免费即可）                       │
  └─────────────────────┬─────────────────────────────┘
                        ▼
  ┌───────────────────────────────────────────────────┐
  │ Step 2: 云端资源创建                              │
  │   创建 D1 数据库 word-card-selection-db           │
  │   记录 database_id                                │
  └─────────────────────┬─────────────────────────────┘
                        ▼
  ┌───────────────────────────────────────────────────┐
  │ Step 3: 数据库初始化                              │
  │   执行 schema.sql 建表                            │
  │   执行 init-vocabs（或初始化词汇表）               │
  │   导入 7 种词汇 SQL                               │
  └─────────────────────┬─────────────────────────────┘
                        ▼
  ┌───────────────────────────────────────────────────┐
  │ Step 4: Turnstile 配置                            │
  │   创建 Turnstile Widget                            │
  │   记录 SiteKey + SecretKey                         │
  │   后端 Pages 环境变量绑定 TURNSTILE_SECRET         │
  └─────────────────────┬─────────────────────────────┘
                        ▼
  ┌───────────────────────────────────────────────────┐
  │ Step 5: 本地构建                                  │
  │   npm install                                      │
  │   npm run build（vue-tsc + vite build）            │
  │   产物 → dist/                                    │
  └─────────────────────┬─────────────────────────────┘
                        ▼
  ┌───────────────────────────────────────────────────┐
  │ Step 6: Pages 部署                                │
  │   wrangler pages deploy dist                      │
  │   Pages 项目绑定 D1 + Functions 目录 + 环境变量   │
  │   访问部署域名 → 注册账号 → 验证功能               │
  └───────────────────────────────────────────────────┘
```

---

## 2. 前置条件

### 2.1 软件版本要求

| 软件 | 最低版本 | 推荐版本 | 验证命令 |
|------|----------|----------|----------|
| Node.js | 18.0 | 20.x LTS | `node -v` |
| npm | 9.0 | 10.x | `npm -v` |
| Git | 任意 | 2.x | `git --version`（可选） |

### 2.2 Cloudflare 账号

- 注册地址：<https://dash.cloudflare.com/sign-up>（免费计划即可）
- 邮箱验证通过
- 不需要绑定域名（Pages 提供 `*.pages.dev` 免费子域名）

### 2.3 目录结构（部署前）

```
CF-WordCardSelection/
├── functions/          # Cloudflare Pages Functions（后端 API）
│   └── api/
├── sql-clean/          # 7 种词汇的 INSERT SQL（去重后）
├── schema.sql          # 5 张表的 DDL
├── src/                # Vue 3 前端源码
├── wrangler.toml       # Cloudflare 项目配置
├── package.json
└── vite.config.ts
```

---

## 3. 步骤一：安装 Node.js 与依赖

### 3.1 Windows

1. 访问 <https://nodejs.org/> 下载 LTS 版本安装包（如 `node-v20.x-x64.msi`）
2. 运行安装向导，**勾选 "Add to PATH"**
3. 重启终端验证：
   ```powershell
   node -v   # 例如 v20.14.0
   npm -v    # 例如 10.8.3
   ```

### 3.2 macOS

```bash
# 方式一：Homebrew
brew install node@20
# 方式二：官网下载 pkg 安装包
```

### 3.3 安装项目依赖

进入项目根目录后：

```bash
# Windows PowerShell / macOS / Linux 通用
cd CF-WordCardSelection
npm install
```

> 💡 国内用户可使用淘宝镜像加速：
> ```bash
> npm config set registry https://registry.npmmirror.com
> npm install
> ```

安装完成后会生成 `node_modules/` 目录（约 300MB）。

---

## 4. 步骤二：Cloudflare 账号与 D1 数据库创建

### 4.1 登录 wrangler（Cloudflare CLI）

本项目的 `package.json` devDependencies 中已包含 `wrangler@^4.93.0`，**无需全局安装**，推荐使用 `npx wrangler` 调用：

```bash
# 在项目根目录下执行
npx wrangler login
```

浏览器会自动打开 Cloudflare 授权页面，点击「Allow」授权成功后，终端会显示：
```
Successfully logged in.
```

> 如果使用 WSL 或无头服务器：`npx wrangler login --browser false`

### 4.2 创建 D1 数据库

```bash
npx wrangler d1 create word-card-selection-db
```

成功后会输出类似：
```
✅ Successfully created DB 'word-card-selection-db'
binding = "DB" # wrangler.toml 中用这个 binding 名
database_name = "word-card-selection-db"
database_id = "31253e45-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
```

### 4.3 更新 wrangler.toml

用上面输出的 `database_id` 替换项目中 [wrangler.toml](wrangler.toml#L9) 的值：

```toml
name = "word-card-selection"
compatibility_date = "2026-05-22"
pages_build_output_dir = "dist"

# D1 数据库绑定
[[d1_databases]]
binding = "DB"                                    # ← 保持为 DB，Functions 里用 env.DB 访问
database_name = "word-card-selection-db"          # ← 你创建的数据库名
database_id = "31253e45-xxxx-xxxx-xxxx-xxxxxxxxxxxx"  # ← 替换为新的 database_id
```

> ⚠️ **重要**：`binding` 字段必须是 `"DB"`，否则 `functions/api/*.js` 中所有 `env.DB.prepare(...)` 调用都会报错。

---

## 5. 步骤三：D1 建表与导入词汇

所有 D1 SQL 操作都使用 `npx wrangler d1 execute`，加上 `--remote` 操作**线上正式库**，不加则操作本地 dev 数据库。

### 5.1 执行建表脚本（线上库）

```bash
npx wrangler d1 execute word-card-selection-db --remote --file=./schema.sql
```

成功应输出：
```
🌀 Mapping SQL...
✅ Executed schema.sql (took 1.5s)
┌────────────────────────────────────┬────────┬──────────┐
│ Query                              │ Result │ Duration │
├────────────────────────────────────┼────────┼──────────┤
│ CREATE TABLE IF NOT EXISTS voca... │ OK     │ 120ms    │
│ CREATE TABLE IF NOT EXISTS word... │ OK     │ 105ms    │
│ ...                                │ ...    │ ...      │
└────────────────────────────────────┴────────┴──────────┘
```

### 5.2 初始化 7 种词汇表元数据

**方式 A：调用管理 API（推荐）**

稍后部署完 Pages 后可以直接调用 `POST /api/admin/init-vocabs`，但在部署前我们用 SQL 直接初始化：

```bash
npx wrangler d1 execute word-card-selection-db --remote --command='
INSERT OR IGNORE INTO vocabularies (name, display_name) VALUES
("CET4", "大学英语四级"),
("CET6", "大学英语六级"),
("SAT", "SAT"),
("TOEFL", "托福"),
("初中", "初中词汇"),
("高中", "高中词汇"),
("考研", "考研词汇");
'
```

**方式 B：执行 init-vocabs 管理接口**（部署完 Pages 之后执行，见第 8 节）。

### 5.3 导入 7 种词汇单词数据

依次导入 `sql-clean/` 目录下的 7 份 SQL 文件（与词汇表 id 一一对应：CET4=1, CET6=2, SAT=3, TOEFL=4, 初中=5, 高中=6, 考研=7）：

```bash
# CET4（约 4500 词）
npx wrangler d1 execute word-card-selection-db --remote --file=./sql-clean/CET4_Vocabulary.sql

# CET6
npx wrangler d1 execute word-card-selection-db --remote --file=./sql-clean/CET6_Vocabulary.sql

# SAT
npx wrangler d1 execute word-card-selection-db --remote --file=./sql-clean/SAT_Vocabulary.sql

# TOEFL
npx wrangler d1 execute word-card-selection-db --remote --file=./sql-clean/TOEFL_Vocabulary.sql

# 初中
npx wrangler d1 execute word-card-selection-db --remote --file=./sql-clean/初中_Vocabulary.sql

# 高中
npx wrangler d1 execute word-card-selection-db --remote --file=./sql-clean/高中_Vocabulary.sql

# 考研
npx wrangler d1 execute word-card-selection-db --remote --file=./sql-clean/考研_Vocabulary.sql
```

> ⏱️ 说明：每个词汇 SQL 大约 5MB-10MB，执行需要 30s-2min。建议耐心等待，如遇超时可分多次执行或改用 `--batch-size` 参数。

### 5.4 同步 vocabularies.word_count 字段

导入完成后，更新每个词汇表的单词计数：

```bash
npx wrangler d1 execute word-card-selection-db --remote --command='
UPDATE vocabularies SET word_count = (
  SELECT COUNT(*) FROM words WHERE words.vocabulary_id = vocabularies.id
);
'
```

### 5.5 验证数据

查询一下，应该能看到 7 条词汇表数据且 word_count 都大于 0：

```bash
npx wrangler d1 execute word-card-selection-db --remote --command='SELECT id, name, display_name, word_count FROM vocabularies ORDER BY id;'
```

预期输出：
```
┌────┬─────────┬──────────────────┬────────────┐
│ id │ name    │ display_name     │ word_count │
├────┼─────────┼──────────────────┼────────────┤
│ 1  │ CET4    │ 大学英语四级      │ 4544       │
│ 2  │ CET6    │ 大学英语六级      │ 2135       │
│ 3  │ SAT     │ SAT              │ ...        │
│ 4  │ TOEFL   │ 托福             │ ...        │
│ 5  │ 初中    │ 初中词汇         │ ...        │
│ 6  │ 高中    │ 高中词汇         │ ...        │
│ 7  │ 考研    │ 考研词汇         │ ...        │
└────┴─────────┴──────────────────┴────────────┘
```

---

## 6. 步骤四：配置环境变量（Turnstile）

登录/注册接口使用 Cloudflare Turnstile 进行人机验证。需要：

1. 访问 <https://dash.cloudflare.com/> → 进入「Turnstile」面板
2. 点击「Create widget」：
   - **Name**：任意，如 `word-card-app`
   - **Domain**：填入 Pages 部署后的域名，如 `word-card-selection.pages.dev`
   - **Widget Mode**：选 **Non-interactive**（或 Managed）
3. 创建后会得到两个值：
   - **SiteKey**（前端用，公开）形如 `0x4AAAAAADxxxxxxxxxxxxxxxxx`
   - **Secret Key**（后端用，保密）形如 `0x4AAAAAADxxxxxxxxxxxxxxxxxxxxxxxxxxxx`

### 6.1 后端 Pages 环境变量绑定

创建项目根目录下的 `.dev.vars` 文件（本地开发时模拟环境变量，已在 [.gitignore](.gitignore#L25) 中被忽略）：

```dotenv
# .dev.vars（仅本地 Pages Functions 开发模式使用）
TURNSTILE_SECRET=0x4AAAAAADxxxxxxxxxxxxxxxxxxxxxxxxxxxx
```

**线上 Pages 的环境变量需在 Cloudflare Dashboard 配置**（部署完成后，见第 8.2 节）。

### 6.2 前端 SiteKey 检查

本项目前端代码已硬编码 SiteKey，需要**确认**以下两个文件中 SiteKey 的值与上面创建的一致：

- [src/views/Login.vue 第 70 行](src/views/Login.vue#L70)：`sitekey: '0x4AAAAAADnoPZEpcSiYjlDy'`
- [src/views/Register.vue 第 90 行](src/views/Register.vue#L90)：同上

如果你创建的 SiteKey 不同，**请修改这两处为你的 SiteKey**。

---

## 7. 步骤五：本地构建前端

### 7.1 执行构建

```bash
# 先做类型检查，再用 Vite 产出 dist/
npm run build
```

等价于：
```bash
npx vue-tsc --noEmit && npx vite build
```

成功会输出：
```
✓ 61 modules transformed.
dist/index.html                    0.45 kB │ gzip:  0.30 kB
dist/assets/index-xxxxxx.js      152.60 kB │ gzip: 54.77 kB
dist/assets/index-xxxxxx.css      30.72 kB │ gzip:  8.65 kB
```

### 7.2 验证构建产物

`dist/` 目录结构应为：
```
dist/
├── index.html                    # 含哈希引用的静态资源标签
├── assets/
│   ├── index-xxxx.js            # 打包后的 JS（Vue + Router + Pinia）
│   └── index-xxxx.css           # 打包后的 CSS
├── _worker.js                    # ⚠️ 由 wrangler pages deploy 自动生成（Functions 产物）
└── vite.svg
```

> ❗ **坑点提示**：项目根目录不能有 `public/` 文件夹，因为 Vite 会把 `public/` 原样复制到 `dist/`，可能意外覆盖构建产物（如果里面有同名的 `index.html`）。

### 7.3 本地预览（可选）

```bash
npm run preview
```

访问 <http://localhost:4173> 查看页面是否正常渲染（注意此时 API 是在线上，只要部署过 Pages 就能完整预览）。

---

## 8. 步骤六：部署到 Cloudflare Pages

### 8.1 首次部署 Pages 项目

> 注意：本项目使用 Cloudflare Pages，所以用 `wrangler pages deploy`，**不要用** `wrangler deploy`（那是 Workers 的命令）。

```bash
# ⚠️ 按 AGENTS.md 要求，使用 pages 子命令
npx wrangler pages deploy dist
```

首次执行会提示：
```
✨ Attempting to create project "word-card-selection"
Enter the production branch name: main
Enter your project directory: .

✅ Success! Published "word-card-selection" (90d3fc87-xxxx)
  - https://word-card-selection.pages.dev
```

记下这个 `*.pages.dev` 域名，后续要用。

> 💡 如果希望指定项目名和分支名：
> ```bash
> npx wrangler pages deploy dist --project-name=word-card-selection --branch=main
> ```

### 8.2 绑定 D1 数据库和环境变量

Pages 初次部署默认**不会**自动绑定 wrangler.toml 里的 D1 和环境变量，需要到 Dashboard 手动配置：

#### 8.2.1 绑定 D1

1. 打开 <https://dash.cloudflare.com/> → 左侧 **Workers & Pages** → 点击你的 Pages 项目
2. 顶部切换到 **Settings** → 左侧 **Functions**
3. 找到 **D1 database bindings** → **Add binding**：
   - **Variable name**：`DB` ⚠️ 必须是这个名字
   - **D1 database**：选 `word-card-selection-db`
4. 点 **Save**

#### 8.2.2 绑定环境变量（TURNSTILE_SECRET）

1. 同一个 Settings 页面，左侧 **Environment variables**
2. 找到 **Environment variables** → **Add variable**（选 Production）：
   - **Variable name**：`TURNSTILE_SECRET`
   - **Value**：第 6 步创建的 Turnstile **Secret Key**（不是 SiteKey）
   - **Encrypt**：勾选 ✅
3. 点 **Save and deploy** 重新部署（或再次 `npx wrangler pages deploy dist`）

### 8.3 调用管理接口初始化词汇表元数据

如果第 5.2 步没有手动插入词汇表，可以调用管理 API 初始化：

```bash
curl -X POST "https://word-card-selection.pages.dev/api/admin/init-vocabs"
```

应返回：
```json
{"success":true,"vocabularies":[{"id":1,"name":"CET4","display_name":"大学英语四级",...}]}
```

### 8.4 验证部署

用浏览器访问 `https://word-card-selection.pages.dev`，按以下清单验证：

| 检查项 | 预期结果 |
|--------|----------|
| 访问 `/`（根路由） | 自动跳转到 `/login`（因未登录） |
| 登录页渲染 | 显示用户名、密码输入框 + Turnstile 人机验证组件 |
| 注册新账号 | 注册成功后跳转登录页，能登录 |
| 登录成功 | 跳转到学习主页，显示三点加载动画后出现单词卡片 |
| 自动发音 | 展示单词时有美音朗读 |
| 答题正确 | 选项变绿 + 上行音阶 + 短震动 + `+1 🎉` 动画 |
| 答错 | 选项变红 + 抖动 + 下行音阶 + 长震动 |
| 进度同步 | 关掉页面重新打开，进度应保留 |
| 词汇表切换 | 设置里切换到 CET6/考研等，单词正确变化 |

如果某一步报错，查看：
```bash
# Pages Functions 实时日志
npx wrangler pages deployment tail
```

---

## 9. 常见问题排查（FAQ）

### Q1: `wrangler d1 execute` 报 `Auth error`

原因：未登录 wrangler 或授权失效。  
解决：`npx wrangler login` 重新授权。

### Q2: Functions 执行报错：`Cannot read properties of undefined (reading 'prepare')`

原因：`env.DB` 未绑定，D1 binding 名不对。  
解决：回到第 8.2.1 节，确认 Variable name = `DB`，binding = `DB`（与 wrangler.toml 一致）。

### Q3: 登录/注册失败，报「人机验证失败」

常见原因：
1. 前端 SiteKey 与后端 TURNSTILE_SECRET 不匹配（来自不同的 Turnstile Widget）
2. Turnstile Widget 配置的 Domain 里没有包含 `*.pages.dev`
3. 后端 Pages 环境变量 `TURNSTILE_SECRET` 没有配置

解决：确认 SiteKey ↔ Secret Key 配对，且 Dashboard → Turnstile Widget → Domains 中包含部署域名。

### Q4: 部署后访问 `https://xxx.pages.dev/api/*` 返回 404

原因：`functions/` 目录没被正确识别为 Pages Functions。  
检查：`wrangler pages deploy dist` 输出中应出现 `Compiling Functions in "functions" directory`。如果没有，确认 `functions/` 目录在项目根目录，且 `wrangler.toml` 中 `name` 与 Pages 项目名一致。

### Q5: 单词显示为空 / 选项不足 4 个

原因：词汇表里没导入单词数据，或 vocabulary_id 不匹配。  
排查：
```bash
npx wrangler d1 execute word-card-selection-db --remote --command='
SELECT v.id, v.name, COUNT(w.id) AS c
FROM vocabularies v LEFT JOIN words w ON w.vocabulary_id = v.id
GROUP BY v.id;'
```
如果任何词汇的 `c` 为 0，回到第 5.3 步补导入对应 SQL。

### Q6: 进度不持久化 / 刷新丢失

可能原因：
1. Pages 没绑定 D1（回到 Q2）
2. Token 鉴权失败 → 前端 `localStorage` 里的 token 被 401 清掉 → 用其他浏览器无痕检查：登录后 Network 面板里请求的响应码不应有 401
3. `functions/api/word-stats.js` 的 POST 请求出错 → 查 `wrangler pages deployment tail` 日志

### Q7: `npm run build` 时 vue-tsc 报 TypeScript 错误

如果报错来自第三方类型依赖，可临时加 `"skipLibCheck": true`（tsconfig 已默认开启）。  
如果是本项目源码错误，请修复后再构建。

### Q8: 想把 Pages 绑定自定义域名

1. Cloudflare Dashboard → Pages → 你的项目 → **Custom domains**
2. 点击 **Set up a custom domain**，如 `word.example.com`
3. 按提示添加 DNS 记录（CNAME 指向 Pages 默认域名）
4. 记得 Turnstile Widget 的 **Domains** 列表要同步添加这个自定义域名，否则人机验证失败

### Q9: 如何从命令行只重新部署 Functions（不改前端）

```bash
# 还是走同样命令，但因为 dist/ 没变，只更新 Functions
npx wrangler pages deploy dist
```

### Q10: 如何导出/备份 D1 数据

```bash
# 导出到本地 SQL
npx wrangler d1 export word-card-selection-db --remote --output=backup.sql

# 从备份恢复
npx wrangler d1 execute word-card-selection-db --remote --file=./backup.sql
```

---

## 10. 项目配置速查表

| 配置项 | 值 / 位置 |
|--------|-----------|
| Pages 项目名 | `word-card-selection` |
| Pages 部署命令 | `npx wrangler pages deploy dist` |
| Pages Functions 目录 | `functions/`（项目根目录下） |
| D1 binding 名 | `DB`（Functions 中用 `env.DB`） |
| D1 建表 SQL | `schema.sql` |
| 词汇 INSERT SQL | `sql-clean/*_Vocabulary.sql`（共 7 份） |
| D1 数据操作命令 | `npx wrangler d1 execute <db> --remote --file=<sql>` |
| 前端构建命令 | `npm run build`（vue-tsc + vite build） |
| 前端构建产物目录 | `dist/` |
| Turnstile SiteKey | `src/views/Login.vue` 第 70 行、`Register.vue` 第 90 行 |
| Turnstile SecretKey | Pages 环境变量 `TURNSTILE_SECRET` |
| 本地 wrangler 版本 | `package.json` devDependencies `wrangler@^4.93.0` |
| Vue Router 路由 | `/` 主页、`/login` 登录、`/register` 注册 |
| 部署后验证地址 | `https://<项目名>.pages.dev` |

---

## 附录：命令速记卡

```bash
# ========== 一次性初始化 ==========
npx wrangler login
npx wrangler d1 create word-card-selection-db    # 创建 D1
npx wrangler d1 execute word-card-selection-db --remote --file=schema.sql  # 建表
npx wrangler d1 execute word-card-selection-db --remote --file=sql-clean/CET4_Vocabulary.sql  # 导入词汇
# ... 其余 6 份 SQL 类似

# ========== 代码更新后重新部署 ==========
npm install                      # 新的依赖
npm run build                    # 构建 dist/
npx wrangler pages deploy dist   # Pages 部署（⚠️ 必须是 pages deploy）

# ========== 调试命令 ==========
npm run dev                     # Vite 本地开发（前端，API 用线上）
npm run preview                 # 本地预览 dist
npx wrangler pages deployment tail  # 实时查看线上 Functions 日志
npx wrangler d1 execute word-card-selection-db --remote --command='SELECT * FROM users;' # 查数据

# ========== 备份 ==========
npx wrangler d1 export word-card-selection-db --remote --output=backup-$(date +%Y%m%d).sql
```

祝部署顺利！🎉
