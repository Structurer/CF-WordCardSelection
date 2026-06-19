async function hashPassword(password) {
  const encoder = new TextEncoder();
  const data = encoder.encode(password);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, '0')).join('');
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
      return new Response(JSON.stringify({ success: false, message: '用户名和密码不能为空' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    if (password.length < 6) {
      return new Response(JSON.stringify({ success: false, message: '密码长度至少6位' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    if (!captchaToken) {
      return new Response(JSON.stringify({ success: false, message: '请完成人机验证' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const isHuman = await verifyTurnstile(captchaToken, env.TURNSTILE_SECRET);
    if (!isHuman) {
      return new Response(JSON.stringify({ success: false, message: '人机验证失败，请重试' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const passwordHash = await hashPassword(password);

    try {
      await env.DB.prepare(
        'INSERT INTO users (username, password_hash) VALUES (?, ?)'
      ).bind(username, passwordHash).run();
    } catch (err) {
      if (err.message.includes('UNIQUE constraint failed')) {
        return new Response(JSON.stringify({ success: false, message: '用户名已存在' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      throw err;
    }

    return new Response(JSON.stringify({
      success: true,
      message: '注册成功，请登录'
    }), {
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (err) {
    return new Response(JSON.stringify({ success: false, message: err.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}
