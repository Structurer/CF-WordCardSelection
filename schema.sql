-- 词汇表类型表
CREATE TABLE IF NOT EXISTS vocabularies (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    description TEXT,
    word_count INTEGER DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 单词表
CREATE TABLE IF NOT EXISTS words (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    vocabulary_id INTEGER NOT NULL,
    word TEXT NOT NULL,
    translation TEXT,
    word_type TEXT,
    phrases TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (vocabulary_id) REFERENCES vocabularies(id),
    UNIQUE(vocabulary_id, word)
);

-- 创建单词索引
CREATE INDEX IF NOT EXISTS idx_word_vocab ON words(vocabulary_id);
CREATE INDEX IF NOT EXISTS idx_word_text ON words(word);

-- 用户学习进度存储表（KV存储格式）
CREATE TABLE IF NOT EXISTS kv_storage (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    key TEXT NOT NULL,
    value TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, key)
);

-- 创建用户ID索引
CREATE INDEX IF NOT EXISTS idx_kv_user_id ON kv_storage(user_id);
CREATE INDEX IF NOT EXISTS idx_kv_key ON kv_storage(key);

-- 用户表
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 创建用户名索引
CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);

-- 单词学习统计表
CREATE TABLE IF NOT EXISTS word_stats (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    vocabulary_id INTEGER NOT NULL,
    word TEXT NOT NULL,
    round_number INTEGER NOT NULL,
    attempt_count INTEGER NOT NULL,
    mastered_at_round INTEGER,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, vocabulary_id, word, round_number)
);

-- 创建学习统计索引
CREATE INDEX IF NOT EXISTS idx_word_stats_user_vocab ON word_stats(user_id, vocabulary_id);
CREATE INDEX IF NOT EXISTS idx_word_stats_word ON word_stats(word);
CREATE INDEX IF NOT EXISTS idx_word_stats_mastered ON word_stats(mastered_at_round);

