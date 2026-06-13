/**
 * 获取所有单词
 */
export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);

  try {
    const vocabularyId = url.searchParams.get('vocabulary_id');
    let query = 'SELECT word, translation, word_type FROM words';
    const params = [];

    if (vocabularyId) {
      query += ' WHERE vocabulary_id = ?';
      params.push(vocabularyId);
    }

    const result = await env.DB.prepare(query).bind(...params).all();
    return new Response(JSON.stringify({
      words: result.results
    }), {
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}
