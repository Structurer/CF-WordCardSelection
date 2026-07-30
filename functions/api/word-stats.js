/**
 * 单词学习统计 API
 */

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
 * 获取词汇表列表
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
 * 获取当前轮次要学习的单词
 * GET /api/word-stats?vocabulary_id=1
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
  const vocabularyId = url.searchParams.get('vocabulary_id') || '1';

  try {
    // 获取词汇表所有单词
    const allWords = await env.DB.prepare(
      'SELECT word, translation, word_type FROM words WHERE vocabulary_id = ?'
    ).bind(vocabularyId).all();

    const wordList = (allWords.results || []).map(row => ({
      word: row.word,
      translation: row.translation || '',
      word_type: row.word_type || ''
    }));

    const totalWordCount = wordList.length;

    if (totalWordCount === 0) {
      return new Response(JSON.stringify({
        vocabularyId,
        vocabularies: await getVocabularies(env),
        currentRound: 1,
        totalWordCount: 0,
        masteredCount: 0,
        reviewWords: [],
        currentIndex: 0,
        stats: [],
        completed: true
      }), {
        headers: { 'Content-Type': 'application/json' }
      });
    }

    // 获取当前轮次（从 kv_storage）
    let currentRoundData = await env.DB.prepare(
      'SELECT value FROM kv_storage WHERE user_id = ? AND key = ?'
    ).bind(userId, 'currentRound_v' + vocabularyId).first();

    let currentRound = currentRoundData ? parseInt(currentRoundData.value) : 1;

    // 获取已掌握的单词（mastered_at_round IS NOT NULL）
    const masteredResult = await env.DB.prepare(
      'SELECT DISTINCT word FROM word_stats WHERE user_id = ? AND vocabulary_id = ? AND mastered_at_round IS NOT NULL'
    ).bind(userId, vocabularyId).all();

    const masteredWords = (masteredResult.results || []).map(r => r.word);
    const masteredCount = masteredWords.length;

    // 获取当前轮次待学习的单词（从 kv_storage 读取队列）
    let reviewWords = [];

    // 尝试从 kv_storage 读取队列
    const queueData = await env.DB.prepare(
      'SELECT value FROM kv_storage WHERE user_id = ? AND key = ?'
    ).bind(userId, 'reviewQueue_v' + vocabularyId).first();

    if (queueData && queueData.value) {
      try {
        reviewWords = JSON.parse(queueData.value);
      } catch (e) {
        reviewWords = [];
      }
    }

    // 获取当前学习位置（currentIndex）
    let currentIndexData = await env.DB.prepare(
      'SELECT value FROM kv_storage WHERE user_id = ? AND key = ?'
    ).bind(userId, 'currentIndex_v' + vocabularyId).first();

    let currentIndex = currentIndexData ? parseInt(currentIndexData.value) : 0;

    // 计算相关条件
    const hasUnmastered = masteredCount < totalWordCount;
    const queueEmpty = reviewWords.length === 0;
    // 之前有学习过？（用于判断是否真的在开启下一轮 vs 只是第一次初始化）
    const hasAnyLearning = masteredCount > 0 || currentRound > 1 || currentIndex > 0 || (queueData && queueData.value);

    // 如果队列为空，初始化
    if (queueEmpty && hasAnyLearning && hasUnmastered) {
      // 之前学过但还有未掌握 → 开启下一轮：复习未掌握的单词
      const masteredWordSet = new Set(masteredWords);
      const unmasteredWords = wordList.filter(w => !masteredWordSet.has(w.word));

      if (unmasteredWords.length > 0) {
        reviewWords = unmasteredWords;
        currentIndex = 0;
        currentRound = currentRound + 1;
        await env.DB.prepare(
          'INSERT OR REPLACE INTO kv_storage (user_id, key, value) VALUES (?, ?, ?)'
        ).bind(userId, 'currentRound_v' + vocabularyId, String(currentRound)).run();
        await env.DB.prepare(
          'INSERT OR REPLACE INTO kv_storage (user_id, key, value) VALUES (?, ?, ?)'
        ).bind(userId, 'reviewQueue_v' + vocabularyId, JSON.stringify(reviewWords)).run();
        await env.DB.prepare(
          'INSERT OR REPLACE INTO kv_storage (user_id, key, value) VALUES (?, ?, ?)'
        ).bind(userId, 'currentIndex_v' + vocabularyId, '0').run();
      } else {
        reviewWords = wordList;
        currentIndex = 0;
      }
    } else if (queueEmpty) {
      // 第一次学习 or 队列空但全部掌握了 or 没有历史记录 → 直接使用全部单词
      reviewWords = wordList;
      currentIndex = 0;
    }

    // 获取统计数据（每轮掌握数）
    const statsResult = await env.DB.prepare(
      'SELECT round_number, COUNT(*) as count FROM word_stats WHERE user_id = ? AND vocabulary_id = ? AND mastered_at_round = round_number GROUP BY round_number ORDER BY round_number'
    ).bind(userId, vocabularyId).all();

    const stats = (statsResult.results || []).map(r => ({
      round: r.round_number,
      masteredCount: r.count
    }));

    // 真正完成的条件：所有单词都已掌握
    const completed = masteredCount >= totalWordCount && totalWordCount > 0;

    return new Response(JSON.stringify({
      vocabularyId,
      vocabularies: await getVocabularies(env),
      currentRound,
      totalWordCount,
      masteredCount,
      reviewWords,
      currentIndex,
      stats,
      completed
    }), {
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (err) {
    return new Response(JSON.stringify({
      error: '服务器内部错误'
    }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}

/**
 * 记录单词学习结果
 * POST /api/word-stats
 * Body: { vocabularyId, word, roundNumber, attemptCount, mastered }
 */
async function handlePost(context) {
  const auth = await authenticate(context);
  if (auth.error) {
    return new Response(JSON.stringify({ error: auth.error }), {
      status: auth.status,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  const { userId, env } = auth;

  try {
    const data = await context.request.json();
    const vocabularyId = data.vocabularyId || '1';
    const word = data.word;
    const roundNumber = data.roundNumber || 1;
    const attemptCount = data.attemptCount || 1;
    const mastered = data.mastered || false;
    const currentIndex = data.currentIndex;

    if (!word) {
      return new Response(JSON.stringify({ error: 'word is required' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    // 插入或更新学习记录
    const masteredAtRound = mastered ? roundNumber : null;

    await env.DB.prepare(
      'INSERT OR REPLACE INTO word_stats (user_id, vocabulary_id, word, round_number, attempt_count, mastered_at_round) VALUES (?, ?, ?, ?, ?, ?)'
    ).bind(userId, vocabularyId, word, roundNumber, attemptCount, masteredAtRound).run();

    // 更新当前轮次到 kv_storage
    await env.DB.prepare(
      'INSERT OR REPLACE INTO kv_storage (user_id, key, value) VALUES (?, ?, ?)'
    ).bind(userId, 'currentRound_v' + vocabularyId, String(roundNumber)).run();

    // 更新当前学习位置
    if (currentIndex !== undefined) {
      await env.DB.prepare(
        'INSERT OR REPLACE INTO kv_storage (user_id, key, value) VALUES (?, ?, ?)'
      ).bind(userId, 'currentIndex_v' + vocabularyId, String(currentIndex)).run();
    }

    // 保存复习队列到 kv_storage
    if (data.reviewWords && Array.isArray(data.reviewWords)) {
      await env.DB.prepare(
        'INSERT OR REPLACE INTO kv_storage (user_id, key, value) VALUES (?, ?, ?)'
      ).bind(userId, 'reviewQueue_v' + vocabularyId, JSON.stringify(data.reviewWords)).run();
    }

    return new Response(JSON.stringify({ success: true }), {
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (err) {
    return new Response(JSON.stringify({
      error: '服务器内部错误'
    }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}

/**
 * 重置学习进度
 * DELETE /api/word-stats?vocabulary_id=1
 */
async function handleDelete(context) {
  const auth = await authenticate(context);
  if (auth.error) {
    return new Response(JSON.stringify({ error: auth.error }), {
      status: auth.status,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  const { userId, env } = auth;
  const url = new URL(context.request.url);
  const vocabularyId = url.searchParams.get('vocabulary_id') || '1';

  try {
    // 删除所有学习记录
    await env.DB.prepare(
      'DELETE FROM word_stats WHERE user_id = ? AND vocabulary_id = ?'
    ).bind(userId, vocabularyId).run();

    // 重置轮次
    await env.DB.prepare(
      'INSERT OR REPLACE INTO kv_storage (user_id, key, value) VALUES (?, ?, ?)'
    ).bind(userId, 'currentRound_v' + vocabularyId, '1').run();

    // 重置学习位置
    await env.DB.prepare(
      'INSERT OR REPLACE INTO kv_storage (user_id, key, value) VALUES (?, ?, ?)'
    ).bind(userId, 'currentIndex_v' + vocabularyId, '0').run();

    // 获取词汇表所有单词
    const allWords = await env.DB.prepare(
      'SELECT word, translation, word_type FROM words WHERE vocabulary_id = ?'
    ).bind(vocabularyId).all();

    const reviewWords = (allWords.results || []).map(row => ({
      word: row.word,
      translation: row.translation || '',
      word_type: row.word_type || ''
    }));

    return new Response(JSON.stringify({
      success: true,
      currentRound: 1,
      reviewWords,
      vocabularies: await getVocabularies(env)
    }), {
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (err) {
    return new Response(JSON.stringify({
      error: '服务器内部错误'
    }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}

/**
 * 获取详细统计（用于分析页面）
 * GET /api/word-stats/detail?vocabulary_id=1
 */
async function handleGetDetail(context) {
  const auth = await authenticate(context);
  if (auth.error) {
    return new Response(JSON.stringify({ error: auth.error }), {
      status: auth.status,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  const { userId, env } = auth;
  const url = new URL(context.request.url);
  const vocabularyId = url.searchParams.get('vocabulary_id') || '1';

  try {
    // 获取所有学习记录
    const allStats = await env.DB.prepare(
      'SELECT word, round_number, attempt_count, mastered_at_round FROM word_stats WHERE user_id = ? AND vocabulary_id = ? ORDER BY word, round_number'
    ).bind(userId, vocabularyId).all();

    const stats = (allStats.results || []).map(r => ({
      word: r.word,
      round: r.round_number,
      attempt: r.attempt_count,
      masteredRound: r.mastered_at_round
    }));

    // 统计分析
    const analysis = {
      // 一遍就会的单词
      easyWords: stats.filter(s => s.round === 1 && s.attempt === 1).map(s => s.word),
      // 需要多轮的单词
      hardWords: stats.filter(s => s.masteredRound && s.masteredRound > 1).map(s => ({
        word: s.word,
        rounds: s.masteredRound
      })),
      // 尝试次数分布
      attemptDistribution: {},
      // 每轮掌握数
      roundMastered: {}
    };

    stats.forEach(s => {
      // 尝试次数分布
      const key = `attempt_${s.attempt}`;
      analysis.attemptDistribution[key] = (analysis.attemptDistribution[key] || 0) + 1;

      // 每轮掌握数
      if (s.masteredRound) {
        analysis.roundMastered[`round_${s.masteredRound}`] = (analysis.roundMastered[`round_${s.masteredRound}`] || 0) + 1;
      }
    });

    return new Response(JSON.stringify({
      vocabularyId,
      stats,
      analysis
    }), {
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (err) {
    return new Response(JSON.stringify({
      error: '服务器内部错误'
    }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}

export async function onRequest(context) {
  const { request } = context;
  const url = new URL(request.url);
  const pathname = url.pathname;

  // 详细统计
  if (pathname.endsWith('/detail')) {
    return await handleGetDetail(context);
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