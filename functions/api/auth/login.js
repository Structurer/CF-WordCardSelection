﻿﻿// 验证加盐哈希密码
async function verifyPassword(password, storedHash) {
  // 检查是否是新的加盐格式 (salt:hash)
  if (storedHash.includes(':')) {
    const [salt, hash] = storedHash.split(':');
    const encoder = new TextEncoder();
    const data = encoder.encode(salt + password);
    const computedHash = await crypto.subtle.digest('SHA-256', data);
    const hashStr = Array.from(new Uint8Array(computedHash)).map(b => b.toString(16).padStart(2, '0')).join('');
    return hashStr === hash;
  } else {
    // 兼容旧的无盐格式（直接 SHA-256）
    const encoder = new TextEncoder();
    const data = encoder.encode(password);
    const computedHash = await crypto.subtle.digest('SHA-256', data);
    const hashStr = Array.from(new Uint8Array(computedHash)).map(b => b.toString(16).padStart(2, '0')).join('');
    return hashStr === storedHash;
  }
}

function generateToken(length = 32) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let result = '';
  for (let i = 0; i < length; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

async function verifyTurnstile(token, secret) {
  try {
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        secret: secret,
        response: token
      })
    });
    const data = await response.json();
    return data.success;
  } catch (err) {
    console.error('Turnstile verification failed:', err);
    return false;
  }
}

export async function onRequestPost(context) {
  const { request, env } = context;

  try {
    const { username, password, captchaToken } = await request.json();

    if (!username || !password) {
      return new Response(JSON.stringify({ error: '用户名和密码不能为空' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    if (!captchaToken) {
      return new Response(JSON.stringify({ error: '请完成人机验证' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const isHuman = await verifyTurnstile(captchaToken, env.TURNSTILE_SECRET);
    if (!isHuman) {
      return new Response(JSON.stringify({ error: '人机验证失败，请重试' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    // 先查询用户信息
    const result = await env.DB.prepare(
      'SELECT id, username, password_hash FROM users WHERE username = ?'
    ).bind(username).first();

    if (!result) {
      return new Response(JSON.stringify({ error: '用户名或密码错误' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    // 验证密码
    const isValid = await verifyPassword(password, result.password_hash);
    if (!isValid) {
      return new Response(JSON.stringify({ error: '用户名或密码错误' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const token = generateToken();

    await env.DB.prepare(
      'INSERT OR REPLACE INTO kv_storage (user_id, key, value) VALUES (?, ?, ?)'
    ).bind(String(result.id), 'auth_token', token).run();

    return new Response(JSON.stringify({
      success: true,
      token,
      user: { id: result.id, username: result.username }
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
