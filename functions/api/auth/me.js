﻿﻿﻿export async function onRequestGet(context) {
  const { request, env } = context;

  try {
    const authHeader = request.headers.get('Authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return new Response(JSON.stringify({ error: '未授权' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const token = authHeader.substring(7);

    const kvResult = await env.DB.prepare(
      'SELECT user_id FROM kv_storage WHERE key = ? AND value = ?'
    ).bind('auth_token', token).first();

    if (!kvResult) {
      return new Response(JSON.stringify({ error: '无效的token' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const userResult = await env.DB.prepare(
      'SELECT id, username FROM users WHERE id = ?'
    ).bind(kvResult.user_id).first();

    if (!userResult) {
      return new Response(JSON.stringify({ error: '用户不存在' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    return new Response(JSON.stringify({
      success: true,
      user: { id: userResult.id, username: userResult.username }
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
