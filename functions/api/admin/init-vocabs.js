/**
 * 初始化词汇表
 */
export async function onRequestPost(context) {
  const { request, env } = context;

  try {
    const vocabList = [
      { name: 'CET4', display_name: '大学英语四级' },
      { name: 'CET6', display_name: '大学英语六级' },
      { name: 'SAT', display_name: 'SAT' },
      { name: 'TOEFL', display_name: '托福' },
      { name: '初中', display_name: '初中词汇' },
      { name: '高中', display_name: '高中词汇' },
      { name: '考研', display_name: '考研词汇' }
    ];

    for (const vocab of vocabList) {
      await env.DB.prepare(
        'INSERT OR IGNORE INTO vocabularies (name, display_name) VALUES (?, ?)'
      ).bind(vocab.name, vocab.display_name).run();
    }

    const result = await env.DB.prepare('SELECT * FROM vocabularies ORDER BY id').all();

    return new Response(JSON.stringify({
      success: true,
      vocabularies: result.results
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