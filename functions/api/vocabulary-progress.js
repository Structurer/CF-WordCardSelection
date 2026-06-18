/**
 * 获取学习数据 - 优化版：只保存索引，避免数据过大
 */
async function handleGet(context) {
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

    return new Response(JSON.stringify({
      userId,
      vocabularyId: requestedVocabularyId,
      vocabularies: vocabularies.results,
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
