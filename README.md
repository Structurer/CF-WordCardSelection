# 📚 背单词 - 滑动学习应用

一个背单词应用，支持手势滑动操作、多词汇表选择、持久化学习进度。采用现代化的卡片式堆叠设计，让背单词更有趣。

## ✨ 功能特性

### 核心功能
- 📱 **移动端适配** - 完美适配手机屏幕，支持触摸操作
- 👆 **手势滑动** - 向上滑动 = 已牢记，向下滑动 = 待巩固，拖拽时有流畅的卡片跟随动画
- 📚 **多词汇表** - 内置 7 种词汇表（初中、高中、CET4、CET6、考研、SAT、TOEFL）
- 💾 **云端存储** - 使用 Cloudflare D1 数据库持久化数据，切换设备不丢失进度
- 🎨 **美观界面** - 渐变色背景，6 层卡片堆叠设计，毛玻璃效果

### 增强功能
- ⌨️ **键盘快捷键** - 支持键盘操作，桌面端也能高效使用
- 👤 **多用户支持** - 可切换用户 ID，保存不同用户的学习进度
- 📊 **进度统计** - 实时显示已牢记和待巩固的单词数量
- 🔄 **快速复习** - 待巩固单词会回到队列末尾，反复记忆
- 💬 **短语搭配** - 每个单词配有常用短语和例句，加深记忆
- 🏷️ **词性标注** - 清晰标注单词词性（n. v. adj. adv. 等）

## 🎯 使用说明

### 基本操作

#### 滑动操作
- **向上滑动** - 标记为「已牢记」，单词从队列移除
- **向下滑动** - 标记为「待巩固」，单词移到队列第 10 位

#### 按钮操作
- 点击「↑ 已牢记」或「↓ 待巩固」按钮进行操作

#### 键盘快捷键
| 按键 | 功能 |
|------|------|
| Enter / ↑ / → | 标记为已牢记 |
| Space / ↓ / ← | 标记为待巩固 |

### 设置功能

点击右上角菜单按钮 ☰ 打开设置弹窗，可以：

1. **切换用户 ID** - 输入自定义用户 ID，保存不同的学习进度
2. **切换词汇表** - 从 7 种词汇表中选择，会自动加载对应单词

### 界面说明

- **顶部状态栏** - 显示上一个学习的单词（方便回顾）
- **进度统计栏** - 显示「已牢记」和「记忆区」的单词数量
- **卡片区域** - 6 层堆叠的单词卡片，拖拽时下层卡片有跟随动画
- **底部操作栏** - 快捷操作按钮

## 📁 项目结构

```
word-card-app/
├── functions/                      # Cloudflare Pages Functions
│   └── api/
│       ├── admin/
│       │   ├── import-vocab.js     # 导入词汇表 API
│       │   └── init-vocabs.js      # 初始化词汇表 API
│       ├── data.js                 # 学习数据读写 API (GET/POST/DELETE)
│       ├── reset.js                # 重置进度 API
│       ├── vocabularies.js         # 获取词汇表列表 API
│       └── words.js                # 获取单词列表 API
├── public/                         # 前端静态文件
│   ├── index.html                  # 主页面
│   ├── script.js                   # 前端逻辑（600+ 行）
│   └── style.css                   # 样式文件（卡片堆叠、动画等）
├── vocabulary-data/                # 词汇数据（JSON 格式）
│   ├── CET4_Vocabulary/
│   │   └── Vocabulary.json
│   ├── CET6_Vocabulary/
│   ├── SAT_Vocabulary/
│   ├── TOEFL_Vocabulary/
│   ├── 初中_Vocabulary/
│   ├── 考研_Vocabulary/
│   └── 高中_Vocabulary/
├── schema.sql                      # D1 数据库表结构
├── wrangler.toml                   # Cloudflare Pages 配置
├── package.json                    # 项目依赖
├── import-helper.html              # 词汇导入辅助页面
└── import-vocabulary.js            # 本地导入脚本
```

## 🔧 技术栈

| 技术 | 用途 |
|------|------|
| Cloudflare Pages | 静态页面托管 |
| Cloudflare D1 | SQLite 关系型数据库 |
| Cloudflare Pages Functions | 服务端 API（Serverless） |
| HTML5 | 页面结构 |
| CSS3 | 样式与动画（渐变、毛玻璃、卡片堆叠） |
| Vanilla JavaScript | 前端交互（无框架） |

## 🚀 部署步骤

### 前置准备

1. 拥有 Cloudflare 账号
2. 安装 Node.js 和 npm
3. 安装 wrangler CLI：`npm install -g wrangler`

### 1. 创建 D1 数据库

在 Cloudflare 控制台创建，或使用命令行：

```bash
wrangler d1 create word-vocabulary-db
```

创建成功后，复制返回的 `database_id`。

### 2. 初始化数据库表结构

执行 [schema.sql](file:///c:/Users/TMPlo/Downloads/WORDS_pages/schema.sql) 创建表：

```bash
wrangler d1 execute word-vocabulary-db --file=schema.sql
```

数据库包含 3 个表：
- `vocabularies` - 词汇表元数据（名称、显示名、单词数）
- `words` - 单词数据（单词、翻译、词性、短语 JSON）
- `kv_storage` - 用户进度存储（键值对格式）

### 3. 配置 wrangler.toml

编辑 [wrangler.toml](file:///c:/Users/TMPlo/Downloads/WORDS_pages/wrangler.toml)，填入你的 `database_id`：

```toml
name = "word-card-app"
compatibility_date = "2026-05-22"
pages_build_output_dir = "public"

[[d1_databases]]
binding = "DB"
database_name = "word-vocabulary-db"
database_id = "你的数据库ID"
```

### 4. 本地开发预览

启动本地开发服务器：

```bash
npm install
npm run dev
```

访问 `http://localhost:8788` 预览。

### 5. 导入词汇数据

方式一：使用管理 API（推荐）

1. 先初始化词汇表：
   ```
   POST /api/admin/init-vocabs
   ```

2. 逐个导入词汇表：
   ```
   POST /api/admin/import-vocab
   Content-Type: application/json
   
   {
     "vocabulary_id": 1,
     "words": [
       {
         "word": "abruptly",
         "translation": "突然地",
         "word_type": "adv.",
         "phrases": [...]
       }
     ]
   }
   ```

方式二：使用 [import-helper.html](file:///c:/Users/TMPlo/Downloads/WORDS_pages/import-helper.html) 辅助页面

### 6. 部署到 Cloudflare Pages

```bash
npm run deploy
```

部署成功后，Cloudflare 会分配一个 `*.pages.dev` 域名。

## 📡 API 文档

### 学习数据 API (`/api/data`)

#### GET - 获取学习数据
```
GET /api/data?userId=xxx&vocabulary_id=1
```
返回：
```json
{
  "userId": "xxx",
  "vocabularyId": "1",
  "vocabularies": [...],
  "reviewWords": [...],
  "masteredWords": [...],
  "lastWord": {...}
}
```

#### POST - 保存学习数据
```
POST /api/data
Content-Type: application/json

{
  "userId": "xxx",
  "vocabularyId": "1",
  "reviewWords": [...],
  "masteredWords": [...],
  "lastWord": {...}
}
```

#### DELETE - 重置学习数据
```
DELETE /api/data?userId=xxx&vocabulary_id=1
```

### 其他 API

- `GET /api/vocabularies` - 获取所有词汇表
- `GET /api/words?vocabulary_id=1` - 获取某个词汇表的所有单词
- `GET /api/reset?userId=xxx&vocabulary_id=1` - 重置进度

### 管理 API

- `POST /api/admin/init-vocabs` - 初始化 7 种词汇表
- `POST /api/admin/import-vocab` - 导入单个词汇表的单词

## 📊 数据存储设计

### 词汇数据格式

```json
{
  "word": "abruptly",
  "translations": [
    {"translation": "突然地", "type": "adv"}
  ],
  "phrases": [
    {"phrase": "...", "translation": "..."}
  ]
}
```

### 用户进度存储

使用 `kv_storage` 表，按用户和词汇表隔离：
- `reviewWordIndices_v{vocabId}` - 待复习单词索引数组
- `masteredWordIndices_v{vocabId}` - 已牢记单词索引数组
- `lastWord_v{vocabId}` - 上一个学习的单词

### 优化策略

只保存单词索引而不是完整单词对象，大幅减少存储占用。

## 🎨 界面设计亮点

### 卡片堆叠效果

显示 6 层卡片，每层有不同的缩放和位移：
- card-0: 100% 缩放，0px 位移（顶层）
- card-1: 97% 缩放，15px 位移
- card-2: 94% 缩放，28px 位移
- card-3: 91% 缩放，39px 位移
- card-4: 88% 缩放，48px 位移
- card-5: 85% 缩放，56px 位移（底层）

### 流畅动画

- 拖拽时，下层卡片有跟随动画
- 滑动完成时，卡片飞出屏幕
- 使用 `cubic-bezier(0.25, 0.46, 0.45, 0.94)` 缓动函数

### 视觉效果

- 紫色渐变背景
- 毛玻璃（backdrop-filter）效果的状态栏和操作栏
- 卡片阴影和圆角设计

## 🛠️ 本地开发

### 启动开发服务器

```bash
npm run dev
```

### 数据库本地预览

使用 wrangler D1 本地模式操作：

```bash
# 本地执行 SQL
wrangler d1 execute word-vocabulary-db --local --command="SELECT * FROM vocabularies"
```

## 📝 词汇表说明

| 词汇表 | 说明 | 单词数 |
|--------|------|--------|
| 初中词汇 | 初中阶段核心词汇 | ~1500 |
| 高中词汇 | 高中阶段核心词汇 | ~3500 |
| CET4 | 大学英语四级 | ~4500 |
| CET6 | 大学英语六级 | ~6000 |
| 考研 | 研究生英语考试 | ~5500 |
| SAT | 美国高考 | ~4000 |
| TOEFL | 托福考试 | ~5000 |

数据位于 [vocabulary-data/](file:///c:/Users/TMPlo/Downloads/WORDS_pages/vocabulary-data/) 目录。

## 🔍 代码亮点

### 前端 ([script.js](file:///c:/Users/TMPlo/Downloads/WORDS_pages/public/script.js))

1. **优化的卡片渲染** - 复用 DOM 元素，避免频繁创建
2. **平滑的滑动交互** - 同时支持触摸和鼠标操作
3. **本地存储** - 保存用户 ID 和当前词汇表偏好
4. **后台保存** - 操作后异步保存进度

### 后端 ([data.js](file:///c:/Users/TMPlo/Downloads/WORDS_pages/functions/api/data.js))

1. **索引存储** - 只保存单词索引，节省空间
2. **自动降级** - 没有词汇数据时使用默认单词
3. **多方法支持** - GET/POST/DELETE 统一处理

## 📄 许可证

MIT License
