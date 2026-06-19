/**
 * 统一认证中间件
 */
async function authenticate(context) {
  const { request, env } = context;

  const authHeader = request.headers.get('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { error: 'Unauthorized', status: 401, userId: null, env };
  }

  const token = authHeader.substring(7);
  const kvResult = await env.DB.prepare(
    'SELECT user_id FROM kv_storage WHERE key = ? AND value = ?'
  ).bind('auth_token', token).first();

  if (!kvResult) {
    return { error: 'Unauthorized', status: 401, userId: null, env };
  }

  return { error: null, status: 200, userId: kvResult.user_id, env };
}

/**
 * 获取词汇表列表（用于初始化下拉框）
 */
async function getVocabularies(env) {
  let vocabularies = await env.DB.prepare('SELECT * FROM vocabularies ORDER BY id').all();

  if (!vocabularies.results || vocabularies.results.length === 0) {
    const defaultVocabs = [
      { name: 'CET4', display_name: '大学英语四级' },
      { name: 'CET6', display_name: '大学英语六级' },
      { name: 'SAT', display_name: 'SAT' },
      { name: 'TOEFL', display_name: '托福' },
      { name: '初中', display_name: '初中词汇' },
      { name: '高中', display_name: '高中词汇' },
      { name: '考研', display_name: '考研词汇' }
    ];

    for (const vocab of defaultVocabs) {
      await env.DB.prepare(
        'INSERT OR IGNORE INTO vocabularies (name, display_name) VALUES (?, ?)'
      ).bind(vocab.name, vocab.display_name).run();
    }

    vocabularies = await env.DB.prepare('SELECT * FROM vocabularies ORDER BY id').all();
  }

  return vocabularies.results;
}

/**
 * 获取学习数据 - 优化版：只保存索引，避免数据过大
 */
async function handleGet(context) {
  const auth = await authenticate(context);
  if (auth.error) {
    return new Response(JSON.stringify({ error: auth.error }), {
      status: auth.status,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  const { userId, env } = auth;
  const url = new URL(context.request.url);
  const requestedVocabularyId = url.searchParams.get('vocabulary_id') || '1';

  try {
    const allWords = await env.DB.prepare(
      'SELECT word, translation, word_type, phrases FROM words WHERE vocabulary_id = ?'
    ).bind(requestedVocabularyId).all();

    const wordList = (allWords.results || []).map(row => ({
      word: row.word,
      translation: row.translation || '',
      word_type: row.word_type || '',
      phrases: row.phrases ? JSON.parse(row.phrases) : []
    }));

    const vocabularyHasWords = wordList.length > 0;

    let reviewWordIndices = await env.DB.prepare(
      'SELECT key, value FROM kv_storage WHERE user_id = ? AND key = ?'
    ).bind(userId, 'reviewWordIndices_v' + requestedVocabularyId).first();

    let masteredWordIndices = await env.DB.prepare(
      'SELECT key, value FROM kv_storage WHERE user_id = ? AND key = ?'
    ).bind(userId, 'masteredWordIndices_v' + requestedVocabularyId).first();

    let lastWord = await env.DB.prepare(
      'SELECT key, value FROM kv_storage WHERE user_id = ? AND key = ?'
    ).bind(userId, 'lastWord_v' + requestedVocabularyId).first();

    reviewWordIndices = reviewWordIndices ? JSON.parse(reviewWordIndices.value) : null;
    masteredWordIndices = masteredWordIndices ? JSON.parse(masteredWordIndices.value) : null;
    lastWord = lastWord ? JSON.parse(lastWord.value) : null;

    let reviewWords = [];
    let masteredWords = [];

    if (!vocabularyHasWords) {
      return new Response(JSON.stringify({
        userId,
        vocabularyId: requestedVocabularyId,
        vocabularies: [],
        reviewWords: [],
        masteredWords: [],
        lastWord: null,
        error: 'Vocabulary has no words'
      }), {
        headers: { 'Content-Type': 'application/json' }
      });
    }

    if (!reviewWordIndices || !Array.isArray(reviewWordIndices) || reviewWordIndices.length === 0) {
      reviewWords = wordList;
      masteredWords = [];
    } else {
      reviewWords = reviewWordIndices.map(index => wordList[index] || null).filter(Boolean);
      masteredWords = (masteredWordIndices || []).map(index => wordList[index] || null).filter(Boolean);

      if (reviewWords.length === 0 && wordList.length > 0) {
        reviewWords = wordList;
        masteredWords = [];
      }
    }

    const vocabularies = await getVocabularies(env);

    return new Response(JSON.stringify({
      userId,
      vocabularyId: requestedVocabularyId,
      vocabularies,
      reviewWords,
      masteredWords,
      lastWord
    }), {
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (err) {
    return new Response(JSON.stringify({
      error: err.message,
      stack: err.stack
    }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}

/**
 * 获取学习进度统计 - 新 API：只返回索引，不返回完整单词
 * GET /api/vocabulary-progress/stats?userId=xxx&vocabulary_id=1
 */
async function handleStats(context) {
  const auth = await authenticate(context);
  if (auth.error) {
    return new Response(JSON.stringify({ error: auth.error }), {
      status: auth.status,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  const { userId, env } = auth;
  const url = new URL(context.request.url);
  const requestedVocabularyId = url.searchParams.get('vocabulary_id') || '1';

  try {
    // 获取总单词数
    const totalResult = await env.DB.prepare(
      'SELECT COUNT(*) as count FROM words WHERE vocabulary_id = ?'
    ).bind(requestedVocabularyId).first();
    const totalWordCount = totalResult ? totalResult.count : 0;

    // 获取进度索引
    let reviewWordIndices = await env.DB.prepare(
      'SELECT value FROM kv_storage WHERE user_id = ? AND key = ?'
    ).bind(userId, 'reviewWordIndices_v' + requestedVocabularyId).first();

    let masteredWordIndices = await env.DB.prepare(
      'SELECT value FROM kv_storage WHERE user_id = ? AND key = ?'
    ).bind(userId, 'masteredWordIndices_v' + requestedVocabularyId).first();

    let lastWord = await env.DB.prepare(
      'SELECT value FROM kv_storage WHERE user_id = ? AND key = ?'
    ).bind(userId, 'lastWord_v' + requestedVocabularyId).first();

    reviewWordIndices = reviewWordIndices ? JSON.parse(reviewWordIndices.value) : [];
    masteredWordIndices = masteredWordIndices ? JSON.parse(masteredWordIndices.value) : [];
    lastWord = lastWord ? JSON.parse(lastWord.value) : null;

    // 获取词汇表列表
    const vocabularies = await getVocabularies(env);

    // 如果没有进度，初始化为全部单词
    if (!reviewWordIndices || reviewWordIndices.length === 0) {
      reviewWordIndices = Array.from({ length: totalWordCount }, (_, i) => i);
    }

    return new Response(JSON.stringify({
      userId,
      vocabularyId: requestedVocabularyId,
      vocabularies,
      totalWordCount,
      reviewWordCount: reviewWordIndices.length,
      masteredWordCount: masteredWordIndices.length,
      reviewWordIndices,
      masteredWordIndices,
      lastWord
    }), {
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (err) {
    return new Response(JSON.stringify({
      error: err.message,
      stack: err.stack
    }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}

/**
 * 按索引获取单词 - 新 API：不返回 phrases 字段
 * GET /api/vocabulary-progress/words?vocabulary_id=1&indices=0,1,2,3,4
 */
async function handleGetWords(context) {
  const auth = await authenticate(context);
  if (auth.error) {
    return new Response(JSON.stringify({ error: auth.error }), {
      status: auth.status,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  const { env } = auth;
  const url = new URL(context.request.url);
  const vocabularyId = url.searchParams.get('vocabulary_id') || '1';
  const indicesParam = url.searchParams.get('indices') || '';

  try {
    if (!indicesParam) {
      return new Response(JSON.stringify({ words: [] }), {
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const indices = indicesParam.split(',').map(i => parseInt(i.trim())).filter(i => !isNaN(i));

    if (indices.length === 0) {
      return new Response(JSON.stringify({ words: [] }), {
        headers: { 'Content-Type': 'application/json' }
      });
    }

    // 构建查询：使用 rowid
    const placeholders = indices.map(() => '?').join(',');
    const result = await env.DB.prepare(
      `SELECT rowid, word, translation, word_type FROM words WHERE vocabulary_id = ? AND rowid IN (${placeholders})`
    ).bind(vocabularyId, ...indices).all();

    // 按原顺序返回
    const wordMap = {};
    (result.results || []).forEach(row => {
      wordMap[row.rowid] = {
        word: row.word,
        translation: row.translation || '',
        word_type: row.word_type || ''
      };
    });

    const words = indices.map(index => wordMap[index]).filter(Boolean);

    return new Response(JSON.stringify({ words }), {
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (err) {
    return new Response(JSON.stringify({
      error: err.message,
      stack: err.stack
    }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}

/**
 * 保存学习数据 - 优化版：只保存单词索引
 */
async function handlePost(context) {
  const { request, env } = context;

  const authHeader = request.headers.get('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  const token = authHeader.substring(7);

  const kvResult = await env.DB.prepare(
    'SELECT user_id FROM kv_storage WHERE key = ? AND value = ?'
  ).bind('auth_token', token).first();

  if (!kvResult) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  const userId = kvResult.user_id;

  try {
    const data = await request.json();
    const vocabularyId = data.vocabularyId || '1';

    const allWords = await env.DB.prepare(
      'SELECT word FROM words WHERE vocabulary_id = ?'
    ).bind(vocabularyId).all();

    const wordMap = {};
    (allWords.results || []).forEach((row, index) => {
      wordMap[row.word] = index;
    });

    const reviewWordIndices = (data.reviewWords || []).map(word => wordMap[word.word]).filter(index => index !== undefined);
    const masteredWordIndices = (data.masteredWords || []).map(word => wordMap[word.word]).filter(index => index !== undefined);

    try {
      await env.DB.prepare(
        'INSERT OR REPLACE INTO kv_storage (user_id, key, value) VALUES (?, ?, ?)'
      ).bind(userId, 'reviewWordIndices_v' + vocabularyId, JSON.stringify(reviewWordIndices)).run();
    } catch (err) {
      console.error('Save reviewWordIndices error:', err);
    }

    try {
      await env.DB.prepare(
        'INSERT OR REPLACE INTO kv_storage (user_id, key, value) VALUES (?, ?, ?)'
      ).bind(userId, 'masteredWordIndices_v' + vocabularyId, JSON.stringify(masteredWordIndices)).run();
    } catch (err) {
      console.error('Save masteredWordIndices error:', err);
    }

    if (data.lastWord) {
      await env.DB.prepare(
        'INSERT OR REPLACE INTO kv_storage (user_id, key, value) VALUES (?, ?, ?)'
      ).bind(userId, 'lastWord_v' + vocabularyId, JSON.stringify(data.lastWord)).run();
    }

    if (data.vocabularyId) {
      await env.DB.prepare(
        'INSERT OR REPLACE INTO kv_storage (user_id, key, value) VALUES (?, ?, ?)'
      ).bind(userId, 'currentVocabularyId', String(data.vocabularyId)).run();
    }

    return new Response(JSON.stringify({ success: true }), {
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (err) {
    console.error('handlePost error:', err);
    return new Response(JSON.stringify({ success: false, error: err.message }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}

/**
 * 重置学习数据 - 优化版
 */
async function handleDelete(context) {
  const { request, env } = context;

  const authHeader = request.headers.get('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  const token = authHeader.substring(7);

  const kvResult = await env.DB.prepare(
    'SELECT user_id FROM kv_storage WHERE key = ? AND value = ?'
  ).bind('auth_token', token).first();

  if (!kvResult) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  const userId = kvResult.user_id;

  const url = new URL(request.url);

  try {
    const vocabularyId = url.searchParams.get('vocabulary_id') || '1';

    const allWords = await env.DB.prepare(
      'SELECT word, translation, word_type, phrases FROM words WHERE vocabulary_id = ?'
    ).bind(vocabularyId).all();

    let reviewWords = [];
    if (allWords.results && allWords.results.length > 0) {
      reviewWords = allWords.results.map(row => ({
        word: row.word,
        translation: row.translation || '',
        word_type: row.word_type || '',
        phrases: row.phrases ? JSON.parse(row.phrases) : []
      }));
    } else {
      reviewWords = [
        { word: 'abruptly', translation: '突然地', word_type: 'adv.', phrases: [] },
        { word: 'absorb', translation: '吸收', word_type: 'v.', phrases: [] },
        { word: 'abuse', translation: '滥用/虐待', word_type: 'v.', phrases: [] },
        { word: 'academic', translation: '学术的', word_type: 'adj.', phrases: [] },
        { word: 'accept', translation: '接受', word_type: 'v.', phrases: [] }
      ];
    }

    const reviewWordIndices = reviewWords.map((_, index) => index);

    await env.DB.prepare(
      'INSERT OR REPLACE INTO kv_storage (user_id, key, value) VALUES (?, ?, ?)'
    ).bind(userId, 'reviewWordIndices_v' + vocabularyId, JSON.stringify(reviewWordIndices)).run();

    await env.DB.prepare(
      'INSERT OR REPLACE INTO kv_storage (user_id, key, value) VALUES (?, ?, ?)'
    ).bind(userId, 'masteredWordIndices_v' + vocabularyId, JSON.stringify([])).run();

    await env.DB.prepare(
      'DELETE FROM kv_storage WHERE user_id = ? AND key = ?'
    ).bind(userId, 'lastWord_v' + vocabularyId).run();

    let vocabularies = await env.DB.prepare('SELECT * FROM vocabularies ORDER BY id').all();

    return new Response(JSON.stringify({
      success: true,
      reviewWords,
      masteredWords: [],
      lastWord: null,
      vocabularies: vocabularies.results
    }), {
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (err) {
    console.error('handleDelete error:', err);
    return new Response(JSON.stringify({ success: false, error: err.message }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}

export async function onRequest(context) {
  const { request } = context;
  const url = new URL(request.url);
  const pathname = url.pathname;

  // 新 API：获取进度统计
  if (pathname.endsWith('/stats')) {
    return await handleStats(context);
  }

  // 新 API：按索引获取单词
  if (pathname.endsWith('/words')) {
    return await handleGetWords(context);
  }

  // 原有 API
  switch (request.method) {
    case 'GET':
      return await handleGet(context);
    case 'POST':
      return await handlePost(context);
    case 'DELETE':
      return await handleDelete(context);
    default:
      return new Response('Method Not Allowed', { status: 405 });
  }
}
