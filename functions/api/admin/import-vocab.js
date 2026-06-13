/**
 * 导入单个词汇表
 */
export async function onRequestPost(context) {
  const { request, env } = context;

  try {
    const { vocabulary_id, words } = await request.json();

    const deleteStmt = await env.DB.prepare(
      'DELETE FROM words WHERE vocabulary_id = ?'
    );
    await deleteStmt.bind(vocabulary_id).run();

    const insertStmt = await env.DB.prepare(
      'INSERT INTO words (vocabulary_id, word, translation, word_type, phrases) VALUES (?, ?, ?, ?, ?)'
    );

    for (const word of words) {
      await insertStmt.bind(
        vocabulary_id,
        word.word,
        word.translation,
        word.word_type,
        word.phrases || null
      ).run();
    }

    const countResult = await env.DB.prepare(
      'SELECT COUNT(*) AS cnt FROM words WHERE vocabulary_id = ?'
    ).bind(vocabulary_id).first();

    await env.DB.prepare(
      'UPDATE vocabularies SET word_count = ? WHERE id = ?'
    ).bind(countResult.cnt, vocabulary_id).run();

    return new Response(JSON.stringify({
      success: true,
      count: countResult.cnt
    }), {
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (err) {
    return new Response(JSON.stringify({
      success: false,
      error: err.message
    }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}