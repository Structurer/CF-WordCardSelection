/**
 * 获取所有词汇表
 */
export async function onRequestGet(context) {
  const { env } = context;

  try {
    const result = await env.DB.prepare('SELECT * FROM vocabularies ORDER BY id').all();
    return new Response(JSON.stringify({
      vocabularies: result.results
    }), {
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (err) {
    return new Response(JSON.stringify({ vocabularies: [] }), {
      headers: { 'Content-Type': 'application/json' }
    });
  }
}
