// 生成随机盐值
function generateSalt(length = 16) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let result = '';
  for (let i = 0; i < length; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

// 加盐哈希密码，返回格式: salt:hash
async function hashPassword(password) {
  const salt = generateSalt();
  const encoder = new TextEncoder();
  const data = encoder.encode(salt + password);
  const hash = await crypto.subtle.digest('SHA-256', data);
  const hashStr = Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, '0')).join('');
  return `${salt}:${hashStr}`;
}

// 验证用户名格式：3-20位，只允许字母、数字、下划线
function validateUsername(username) {
  if (!username) return { valid: false, message: '用户名不能为空' };
  if (username.length < 3) return { valid: false, message: '用户名长度至少3位' };
  if (username.length > 20) return { valid: false, message: '用户名长度最多20位' };
  const pattern = /^[a-zA-Z0-9_]+$/;
  if (!pattern.test(username)) return { valid: false, message: '用户名只能包含字母、数字、下划线' };
  return { valid: true };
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

    // 验证用户名格式
    const usernameValidation = validateUsername(username);
    if (!usernameValidation.valid) {
      return new Response(JSON.stringify({ success: false, message: usernameValidation.message }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    // 验证密码长度
    if (!password || password.length < 6) {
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
        return new Response(JSON.stringify({ success: false, message: '用户名已被注册，请更换用户名' }), {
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
