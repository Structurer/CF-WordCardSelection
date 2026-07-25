# WordCardSelection 产品需求文档（PRD）

> 版本：v2.0 ｜ 最后更新：2026-07-26 ｜ 状态：已上线迭代中

---

## 1. 产品概述

### 1.1 产品定位

WordCardSelection 是一款面向中文用户的**英语单词背诵应用**，核心采用「四选一选择题」模式，结合云端进度同步、多轮复习、学习统计等能力，帮助用户高效记忆单词。

### 1.2 核心价值

- **选择题模式**：降低记忆门槛，通过选项对比强化记忆
- **多设备同步**：基于 Cloudflare 全球边缘网络，进度实时云端持久化
- **离线可用**：断网时本地继续学习，联网后自动同步
- **轻量零运维**：Serverless 架构，按需付费，无需管理服务器

### 1.3 目标用户

| 用户画像 | 需求场景 |
|---------|---------|
| 中学生 / 高中生 | 备考中考、高考，背诵对应词汇表 |
| 大学生 | 备考 CET4/CET6、考研英语 |
| 留学备考人群 | 备考 SAT、TOEFL |
| 终身学习者 | 日常词汇积累，利用碎片时间 |

---

## 2. 功能需求

### 2.1 功能全景

```
WordCardSelection
├── 账号体系
│   ├── 用户注册（用户名 + 密码 + 人机验证）
│   ├── 用户登录（Token 单点登录）
│   └── 退出登录
├── 学习核心
│   ├── 四选一答题
│   ├── 真人发音（有道 API）
│   ├── 答对/答错反馈（音效 + 震动 + 动画）
│   └── 多轮复习机制
├── 词汇表管理
│   ├── 7 种内置词汇表
│   └── 词汇表切换
├── 进度管理
│   ├── 云端进度同步
│   ├── 离线队列重试
│   ├── 学习统计（每轮掌握数、尝试次数）
│   └── 进度重置
└── 设置
    ├── 词汇表选择
    └── 退出登录
```

### 2.2 功能清单与优先级

| 模块 | 功能 | 优先级 | 状态 |
|------|------|--------|------|
| 账号 | 用户注册 | P0 | ✅ 已实现 |
| 账号 | 用户登录 | P0 | ✅ 已实现 |
| 账号 | 单点登录（同账号互踢） | P1 | ✅ 已实现 |
| 学习 | 四选一答题 | P0 | ✅ 已实现 |
| 学习 | 单词发音 | P1 | ✅ 已实现 |
| 学习 | 答题音效反馈 | P2 | ✅ 已实现 |
| 学习 | 震动反馈 | P2 | ✅ 已实现 |
| 学习 | 庆祝动画 | P2 | ✅ 已实现 |
| 学习 | 多轮复习 | P1 | ✅ 已实现 |
| 学习 | 键盘快捷键 | P2 | ✅ 已实现 |
| 进度 | 云端同步 | P0 | ✅ 已实现 |
| 进度 | 离线队列 | P1 | ✅ 已实现 |
| 进度 | 学习统计 | P1 | ✅ 已实现 |
| 进度 | 进度重置 | P1 | ✅ 已实现 |
| 词汇 | 多词汇表 | P0 | ✅ 已实现 |
| 词汇 | 词汇表切换 | P0 | ✅ 已实现 |
| 安全 | 密码加盐哈希 | P0 | ✅ 已实现（注册） |
| 安全 | 人机验证 | P1 | ✅ 已实现 |

### 2.3 详细功能说明

#### 2.3.1 用户注册

**规则：**
- 用户名：3-20 位，仅允许字母、数字、下划线
- 密码：至少 6 位
- 必须通过 Cloudflare Turnstile 人机验证
- 用户名唯一，重复注册返回明确提示

**密码存储：**
- 注册时使用**加盐 SHA-256**（格式 `salt:hash`）
- 盐值为 16 位随机字符串

#### 2.3.2 用户登录与认证

**登录流程：**
1. 输入用户名 + 密码 + 完成人机验证
2. 服务端验证凭证
3. 验证通过后生成 32 位随机 Token
4. Token 存储到 `kv_storage` 表（`INSERT OR REPLACE`）
5. 返回 Token，前端存入 `localStorage`

**单点登录机制：**
- 同一账号同一时间仅保留一个有效 Token
- 新设备登录会覆盖旧 Token（依赖 `UNIQUE(user_id, key)` 约束）
- 旧设备请求时返回 401，前端自动清除本地状态并跳转登录页
- 加载期间仅显示加载动画，不展示任何业务卡片框架

**Token 验证：**
- 每次请求通过 `Authorization: Bearer {token}` 头携带
- 服务端查询 `kv_storage` 表验证 Token 有效性

#### 2.3.3 学习核心

**答题规则：**

| 场景 | 行为 |
|------|------|
| 第一次答对 | 标记为「已掌握」，播放庆祝动画，进入下一词 |
| 答错 | 禁用错误选项，继续选择直到答对 |
| 全部选项选错（4 次） | 记录为「未掌握」，进入下一词 |
| 当前轮次全部完成 | 进入下一轮，仅复习未掌握的单词 |
| 所有单词已掌握 | 显示「恭喜」页面，可重新学习 |

**发音：**
- 点击单词播放美式发音
- 来源：有道词典 API（`dict.youdao.com/dictvoice`）
- 自动播放：展示新单词时自动播放一次

**反馈系统：**
- 答对：上行音阶（523→659→784 Hz）+ 短震动
- 答错：下行音阶（400→300 Hz）+ 长震动
- 第一次答对：`+1 🎉` 庆祝动画

**键盘快捷键：**

| 按键 | 功能 |
|------|------|
| 1 / A / J | 选择选项 1 |
| 2 / S / K | 选择选项 2 |
| 3 / D / L | 选择选项 3 |
| 4 / F / ; | 选择选项 4 |

#### 2.3.4 进度同步与离线支持

**同步策略：**
- 每次答题后立即更新本地状态（不阻塞 UI）
- 后台异步调用 `POST /api/word-stats` 同步
- 同步失败时加入离线队列

**离线队列：**
- 存储于 `localStorage`（按词汇表隔离）
- 页面加载时优先重试离线队列
- 网络恢复（`online` 事件）时自动重试
- 同步时不覆盖服务端 `currentIndex`，避免进度回退

**重置进度：**
- 清除该词汇表的所有学习统计
- 重置轮次为 1，重置学习位置为 0
- 重新加载全部单词为复习队列

#### 2.3.5 词汇表

| ID | 词汇表 | 适用场景 |
|----|--------|---------|
| 1 | CET4 | 大学英语四级 |
| 2 | CET6 | 大学英语六级 |
| 3 | SAT | 美国高考 |
| 4 | TOEFL | 托福 |
| 5 | 初中 | 初中阶段 |
| 6 | 高中 | 高中阶段 |
| 7 | 考研 | 研究生考试 |

---

## 3. 非功能需求

### 3.1 性能

| 指标 | 目标 |
|------|------|
| 首屏加载 | < 2s（边缘节点缓存） |
| API 响应 | < 200ms（D1 边缘查询） |
| 答题反馈延迟 | < 100ms（本地即时更新） |
| 离线可用 | 断网时正常答题，联网自动同步 |

### 3.2 安全

| 项目 | 方案 |
|------|------|
| 密码存储 | 加盐 SHA-256（注册）/ SHA-256（登录） |
| 人机验证 | Cloudflare Turnstile |
| 认证机制 | Session-like Token，单点登录 |
| 传输安全 | Cloudflare 强制 HTTPS |
| 输入校验 | 前后端双重校验用户名/密码格式 |

### 3.3 兼容性

- 移动端优先（viewport 适配）
- 支持触摸操作与键盘操作
- 现代浏览器（Chrome / Safari / Edge / Firefox）

### 3.4 可用性

- 加载状态：仅显示三点加载动画，不展示业务卡片框架
- 错误处理：Token 失效自动跳转登录页
- 网络异常：静默降级为离线模式

---

## 4. 系统架构

### 4.1 技术栈

| 层级 | 技术 | 版本 |
|------|------|------|
| 前端框架 | Vue 3 | 3.4 |
| 语言 | TypeScript | 5.4 |
| 状态管理 | Pinia | 2.1 |
| 路由 | Vue Router | 4.3 |
| 构建工具 | Vite | 5.2 |
| 后端运行时 | Cloudflare Pages Functions | - |
| 数据库 | Cloudflare D1（SQLite） | - |
| 安全验证 | Cloudflare Turnstile | - |

### 4.2 架构图

```
┌──────────────────────────────────────────────────────────┐
│                        客户端                              │
│                                                          │
│  ┌───────────┐  ┌───────────┐  ┌─────────────────────┐  │
│  │  Vue 3    │  │  Pinia    │  │  Vue Router 4       │  │
│  │  视图层    │  │  状态管理  │  │  / /login /register │  │
│  └───────────┘  └───────────┘  └─────────────────────┘  │
│                                                          │
│  ┌────────────────────────────────────────────────────┐  │
│  │  localStorage                                       │  │
│  │  · token / user          （认证）                   │  │
│  │  · vocabularyId          （偏好）                   │  │
│  │  · lastWord_{vocabId}    （上一词缓存）             │  │
│  │  · offlineQueue_{vocabId}（离线队列）               │  │
│  └────────────────────────────────────────────────────┘  │
└───────────────────────────┬──────────────────────────────┘
                            │ HTTPS + Bearer Token
┌───────────────────────────▼──────────────────────────────┐
│                Cloudflare Pages（边缘节点）                │
│                                                          │
│  ┌────────────────────────────────────────────────────┐  │
│  │              Pages Functions (API)                  │  │
│  │                                                    │  │
│  │  /api/auth/register    POST  注册                   │  │
│  │  /api/auth/login       POST  登录                   │  │
│  │  /api/auth/me          GET   当前用户               │  │
│  │  /api/word-stats       GET   学习数据                │  │
│  │  /api/word-stats       POST  记录学习结果            │  │
│  │  /api/word-stats       DEL   重置进度                │  │
│  │  /api/word-stats/detail GET  详细统计                │  │
│  │  /api/vocabulary-list  GET   词汇表列表              │  │
│  │  /api/vocabulary-words GET   单词列表                │  │
│  │  /api/admin/init-vocabs POST 初始化词汇表            │  │
│  │  /api/admin/import-vocab POST 导入词汇               │  │
│  └────────────────────────────────────────────────────┘  │
│                                                          │
│  ┌────────────────────────────────────────────────────┐  │
│  │              Cloudflare D1 (SQLite)                 │  │
│  │                                                    │  │
│  │  users         用户表                              │  │
│  │  vocabularies  词汇表元数据                        │  │
│  │  words         单词数据                            │  │
│  │  kv_storage    KV 存储（Token / 进度）             │  │
│  │  word_stats    学习统计                            │  │
│  └────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────┘
```

### 4.3 数据模型

#### users（用户表）
| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| id | INTEGER | PK AUTOINCREMENT | 用户 ID |
| username | TEXT | NOT NULL UNIQUE | 用户名 |
| password_hash | TEXT | NOT NULL | 密码哈希（`salt:hash` 或 `hash`） |
| created_at | TIMESTAMP | DEFAULT NOW | 创建时间 |
| updated_at | TIMESTAMP | DEFAULT NOW | 更新时间 |

#### vocabularies（词汇表）
| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| id | INTEGER | PK | 词汇表 ID |
| name | TEXT | UNIQUE | 标识名 |
| display_name | TEXT | - | 显示名 |
| description | TEXT | - | 描述 |
| word_count | INTEGER | DEFAULT 0 | 单词数 |
| created_at | TIMESTAMP | DEFAULT NOW | - |

#### words（单词表）
| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| id | INTEGER | PK | - |
| vocabulary_id | INTEGER | FK | 所属词汇表 |
| word | TEXT | NOT NULL | 单词 |
| translation | TEXT | - | 中文释义 |
| word_type | TEXT | - | 词性 |
| phrases | TEXT | - | 短语（JSON） |
| created_at | TIMESTAMP | DEFAULT NOW | - |

**约束：** `UNIQUE(vocabulary_id, word)`

#### kv_storage（键值存储）
| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| id | INTEGER | PK | - |
| user_id | TEXT | NOT NULL | 用户 ID |
| key | TEXT | NOT NULL | 键名 |
| value | TEXT | - | 值 |
| created_at | TIMESTAMP | DEFAULT NOW | - |
| updated_at | TIMESTAMP | DEFAULT NOW | - |

**约束：** `UNIQUE(user_id, key)`（实现单点登录的关键）

**Key 规范：**
| Key | 说明 |
|-----|------|
| `auth_token` | 认证 Token |
| `currentRound_v{vocabId}` | 当前轮次 |
| `currentIndex_v{vocabId}` | 当前学习位置 |
| `reviewQueue_v{vocabId}` | 复习队列（JSON） |

#### word_stats（学习统计）
| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| id | INTEGER | PK | - |
| user_id | TEXT | NOT NULL | 用户 ID |
| vocabulary_id | INTEGER | NOT NULL | 词汇表 ID |
| word | TEXT | NOT NULL | 单词 |
| round_number | INTEGER | NOT NULL | 学习轮次 |
| attempt_count | INTEGER | NOT NULL | 尝试次数 |
| mastered_at_round | INTEGER | NULL | 掌握时的轮次（NULL=未掌握） |
| created_at | TIMESTAMP | DEFAULT NOW | - |

**约束：** `UNIQUE(user_id, vocabulary_id, word, round_number)`

---

## 5. API 规范

### 5.1 认证 API

#### POST /api/auth/register
注册新用户。

```json
// Request
{ "username": "string", "password": "string", "captchaToken": "string" }

// Response 200
{ "success": true, "message": "注册成功，请登录" }

// Response 400
{ "success": false, "message": "错误描述" }
```

#### POST /api/auth/login
登录并获取 Token。

```json
// Request
{ "username": "string", "password": "string", "captchaToken": "string" }

// Response 200
{ "success": true, "token": "string", "user": { "id": 1, "username": "string" } }

// Response 401
{ "error": "用户名或密码错误" }
```

#### GET /api/auth/me
获取当前登录用户（需鉴权）。

```
Header: Authorization: Bearer {token}

// Response 200
{ "user": { "id": 1, "username": "string" } }

// Response 401
{ "error": "Unauthorized" }
```

### 5.2 学习统计 API

#### GET /api/word-stats?vocabulary_id={id}
获取学习数据（需鉴权）。

```json
// Response 200
{
  "vocabularyId": "1",
  "vocabularies": [{ "id": 1, "name": "CET4", "display_name": "大学英语四级", "word_count": 4500 }],
  "currentRound": 1,
  "totalWordCount": 4500,
  "masteredCount": 30,
  "reviewWords": [{ "word": "apple", "translation": "苹果", "word_type": "n." }],
  "currentIndex": 5,
  "stats": [{ "round": 1, "masteredCount": 30 }]
}
```

#### POST /api/word-stats
记录单次学习结果（需鉴权）。

```json
// Request
{
  "vocabularyId": "1",
  "word": "apple",
  "roundNumber": 1,
  "attemptCount": 1,
  "mastered": true,
  "currentIndex": 6,
  "reviewWords": [{ "word": "apple", "translation": "苹果", "word_type": "n." }]
}

// Response 200
{ "success": true }
```

#### DELETE /api/word-stats?vocabulary_id={id}
重置学习进度（需鉴权）。

```json
// Response 200
{
  "success": true,
  "currentRound": 1,
  "reviewWords": [...],
  "vocabularies": [...]
}
```

#### GET /api/word-stats/detail?vocabulary_id={id}
获取详细统计分析（需鉴权）。

```json
// Response 200
{
  "vocabularyId": "1",
  "stats": [{ "word": "apple", "round": 1, "attempt": 1, "masteredRound": 1 }],
  "analysis": {
    "easyWords": ["apple"],
    "hardWords": [{ "word": "abandon", "rounds": 3 }],
    "attemptDistribution": { "attempt_1": 30 },
    "roundMastered": { "round_1": 30 }
  }
}
```

### 5.3 词汇表 API

#### GET /api/vocabulary-list
获取所有词汇表（无需鉴权）。

```json
// Response 200
{
  "vocabularies": [{ "id": 1, "name": "CET4", "display_name": "大学英语四级", "word_count": 4500 }]
}
```

#### GET /api/vocabulary-words?vocabulary_id={id}
获取词汇表所有单词（无需鉴权）。

```json
// Response 200
{ "words": [{ "word": "apple", "translation": "苹果", "word_type": "n." }] }
```

### 5.4 管理 API

#### POST /api/admin/init-vocabs
初始化 7 种默认词汇表。

#### POST /api/admin/import-vocab
导入词汇表单词。

```json
// Request
{
  "vocabulary_id": 1,
  "words": [{ "word": "apple", "translation": "苹果", "word_type": "n.", "phrases": "[]" }]
}

// Response 200
{ "success": true, "count": 4500 }
```

### 5.5 鉴权机制

所有需鉴权的 API 通过 `Authorization: Bearer {token}` 头携带 Token。服务端查询 `kv_storage` 表验证。Token 无效或过期返回 `401`，前端捕获 `AuthError` 后清除本地状态并跳转登录页。

---

## 6. 界面设计

### 6.1 页面结构

| 页面 | 路由 | 说明 |
|------|------|------|
| 学习主页 | `/` | 答题核心界面 |
| 登录页 | `/login` | 用户名密码登录 |
| 注册页 | `/register` | 用户注册 |

### 6.2 学习主页布局

```
┌──────────────────────────────────┐
│  上一词: apple  n. 苹果     ☰   │ ← 顶部状态栏（加载时不显示）
│  进度: 30/4500   第1轮   +1🎉   │
├──────────────────────────────────┤
│                                  │
│            apple                 │ ← 单词区（点击发音）
│            n.                    │
│                                  │
│   ┌────────────────────────┐    │
│   │  A. 苹果                │    │ ← 选项区（4 选 1）
│   ├────────────────────────┤    │
│   │  B. 香蕉                │    │
│   ├────────────────────────┤    │
│   │  C. 橘子                │    │
│   ├────────────────────────┤    │
│   │  D. 葡萄                │    │
│   └────────────────────────┘    │
│                                  │
└──────────────────────────────────┘
```

### 6.3 加载状态

- 加载中：仅显示居中的三点加载动画
- 加载时不渲染顶部状态栏、单词卡片、选项区
- 加载完成后统一展示所有内容

### 6.4 视觉规范

- 风格：极简浅色设计
- 主色：`#2a2a2a`（深灰）
- 背景：`#f8f9fa`（浅灰）
- 圆角：卡片 20px，按钮 14px，输入框 10px
- 答对：绿色 `#4ade80` 背景 `#dcfce7`
- 答错：红色 `#f87171` 背景 `#fee2e2`，伴随横向抖动动画

### 6.5 交互状态

| 状态 | 表现 |
|------|------|
| 答对 | 选项变绿 + 缩放动画 + 上行音阶 + 短震动 |
| 答错 | 选项变红 + 横向抖动 + 下行音阶 + 长震动 |
| 第一次答对 | `+1 🎉` 弹出动画 |
| 加载中 | 三点跳动动画 |
| Token 失效 | 保持加载动画，静默跳转登录页 |

---

## 7. 用户故事

### US-1：新用户注册并开始学习
> 作为一个新用户，我希望能够注册账号并立即开始背单词，以便记录我的学习进度。

**验收标准：**
- 输入用户名（3-20 位字母/数字/下划线）和密码（≥6 位）
- 完成 Turnstile 人机验证
- 注册成功后跳转登录页
- 登录后自动加载默认词汇表的第一批单词

### US-2：多设备学习
> 作为一个用户，我希望在手机和电脑上都能学习，进度保持同步。

**验收标准：**
- 设备 A 登录学习后，设备 B 登录可继续相同进度
- 设备 B 登录后，设备 A 的 Token 失效
- 设备 A 刷新时自动跳转登录页（不显示「恭喜」页面）

### US-3：离线学习
> 作为一个通勤用户，我希望在地铁里（无网络）也能继续背单词。

**验收标准：**
- 断网时可正常答题，UI 不卡顿
- 答题记录存入本地离线队列
- 网络恢复后自动同步离线队列
- 同步时不覆盖服务端的正确进度

### US-4：多轮复习
> 作为一个备考用户，我希望没记住的单词能反复出现，直到记住为止。

**验收标准：**
- 答错的单词在当前轮次继续，直到答对
- 当前轮次结束后，未掌握的单词进入下一轮
- 可查看每轮掌握数量统计
- 可一键重置进度重新开始

---

## 8. 项目结构

```
WordCardSelection/
├── functions/                      # Cloudflare Pages Functions（后端 API）
│   └── api/
│       ├── admin/
│       │   ├── import-vocab.js     # 导入词汇表
│       │   └── init-vocabs.js      # 初始化词汇表
│       ├── auth/
│       │   ├── login.js            # 登录
│       │   ├── register.js         # 注册（加盐哈希）
│       │   └── me.js               # 当前用户
│       ├── vocabulary-list.js      # 词汇表列表
│       ├── vocabulary-progress.js  # 学习进度（旧版，索引存储）
│       ├── vocabulary-words.js     # 单词列表
│       └── word-stats.js           # 学习统计（新版，统计表存储）
├── src/                            # 前端源码
│   ├── views/
│   │   ├── Home.vue                # 学习主页
│   │   ├── Login.vue               # 登录页
│   │   └── Register.vue            # 注册页
│   ├── stores/
│   │   ├── auth.ts                 # 认证状态
│   │   └── word.ts                 # 单词学习状态
│   ├── utils/
│   │   └── api.ts                  # API 请求封装（含 401 处理）
│   ├── router/index.ts             # 路由配置
│   ├── App.vue                     # 根组件
│   └── main.ts                     # 入口
├── sql-clean/                      # 清洗后的词汇 SQL
├── vocabulary-data/                # 词汇原始数据（JSON）
├── test/                           # 测试文件与工具脚本
├── schema.sql                      # 数据库表结构
├── wrangler.toml                   # Cloudflare 配置
├── vite.config.ts                  # Vite 配置
└── package.json                    # 依赖与脚本
```

---

## 9. 部署与运维

### 9.1 环境变量

| 变量 | 位置 | 说明 |
|------|------|------|
| `TURNSTILE_SECRET` | Cloudflare Pages 后端 | Turnstile 服务端密钥 |
| Turnstile SiteKey | 前端硬编码 | `0x4AAAAAADnoPZEpcSiYjlDy` |
| `DB` | wrangler.toml | D1 数据库绑定 |

### 9.2 部署流程

```bash
# 1. 安装依赖
npm install

# 2. 初始化数据库
wrangler d1 execute word-card-selection-db --file=schema.sql

# 3. 导入词汇数据
wrangler d1 execute word-card-selection-db --file=sql-clean/考研_Vocabulary.sql

# 4. 本地开发
npm run dev

# 5. 构建并部署
npm run build
wrangler pages deploy dist
```

### 9.3 脚本说明

| 命令 | 说明 |
|------|------|
| `npm run dev` | 启动 Vite 开发服务器（仅前端） |
| `npm run build` | 类型检查 + 构建 |
| `npm run preview` | 预览构建产物 |
| `npm run deploy` | 构建并部署到 Cloudflare |

---

## 10. 已知问题与后续规划

### 10.1 已知技术债

| 问题 | 影响 | 优先级 |
|------|------|--------|
| 登录密码哈希未加盐（与注册的加盐哈希不一致） | 安全性 | 高 |
| Token 使用 `Math.random()` 生成，熵值不足 | 安全性 | 中 |
| Token 无过期机制 | 安全性 | 中 |
| `vocabulary-progress.js` 旧版 API 仍保留 | 代码冗余 | 低 |
| Turnstile SiteKey 硬编码在前端 | 可维护性 | 低 |

### 10.2 后续规划

| 功能 | 优先级 | 说明 |
|------|--------|------|
| 学习数据分析页 | P2 | 可视化易错词、掌握曲线 |
| 支持多设备同时在线 | P3 | 引入 device_id 或 JWT |
| Token 过期与刷新 | P2 | 增加过期时间与 refresh 机制 |
| 词汇表自定义 | P3 | 用户上传自己的词汇表 |
| 深色模式 | P3 | 系统级主题适配 |
