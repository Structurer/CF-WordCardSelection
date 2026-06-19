<script setup lang="ts">
import { ref, onMounted, computed } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { login } from '@/utils/api'

const router = useRouter()
const authStore = useAuthStore()

const username = ref('')
const password = ref('')
const error = ref('')
const loading = ref(false)

// 实时验证
const usernameError = computed(() => {
  if (username.value && !/^[a-zA-Z0-9_]{3,20}$/.test(username.value)) {
    return '用户名只能包含字母、数字、下划线，长度3-20位'
  }
  return ''
})

const passwordError = computed(() => {
  if (password.value && password.value.length < 6) {
    return '密码长度至少6位'
  }
  return ''
})

const handleLogin = async () => {
  if (!username.value || !password.value) {
    error.value = '请输入用户名和密码'
    return
  }

  const captchaToken = (window as unknown as { turnstile: { getResponse: () => string } }).turnstile?.getResponse()
  if (!captchaToken) {
    error.value = '请完成人机验证'
    return
  }

  loading.value = true
  error.value = ''

  // 设置震动标志，主页加载完成后触发震动
  localStorage.setItem('needVibrate', 'true')

  try {
    const response = await login(username.value, password.value, captchaToken)
    authStore.login(response.token, response.user)
    router.push('/')
  } catch (e) {
    error.value = e instanceof Error ? e.message : '登录失败'
    localStorage.removeItem('needVibrate')
    ;(window as unknown as { turnstile: { reset: () => void } }).turnstile?.reset()
  } finally {
    loading.value = false
  }
}

const goToRegister = () => {
  router.push('/register')
}

onMounted(() => {
  const loadTurnstile = () => {
    const turnstile = (window as unknown as { turnstile: { render: (id: string, options: { sitekey: string }) => void } }).turnstile
    if (turnstile) {
      turnstile.render('#cf-turnstile', {
        sitekey: '0x4AAAAAADnoPZEpcSiYjlDy'
      })
    } else {
      const script = document.createElement('script')
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js'
      script.async = true
      script.defer = true
      script.onload = () => {
        ;(window as unknown as { turnstile: { render: (id: string, options: { sitekey: string }) => void } }).turnstile?.render('#cf-turnstile', {
          sitekey: '0x4AAAAAADnoPZEpcSiYjlDy'
        })
      }
      document.head.appendChild(script)
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', loadTurnstile)
  } else {
    loadTurnstile()
  }
})
</script>

<template>
  <div class="login-container">
    <div class="login-card">
      <h1 class="login-title">背单词</h1>
      <p class="login-subtitle">登录您的账号</p>

      <div class="form-group">
        <label class="form-label">用户名</label>
        <input
          v-model="username"
          type="text"
          class="form-input"
          placeholder="请输入用户名"
          @keyup.enter="handleLogin"
        />
        <div class="form-hint">{{ usernameError }}</div>
      </div>

      <div class="form-group">
        <label class="form-label">密码</label>
        <input
          v-model="password"
          type="password"
          class="form-input"
          placeholder="请输入密码"
          @keyup.enter="handleLogin"
        />
        <div class="form-hint">{{ passwordError }}</div>
      </div>

      <div class="form-group">
        <div id="cf-turnstile" class="turnstile-container"></div>
      </div>

      <div class="error-placeholder">
        <span v-if="error" class="error-message">{{ error }}</span>
      </div>

      <button class="login-btn" :disabled="loading" @click="handleLogin">
        {{ loading ? '登录中...' : '登录' }}
      </button>

      <p class="register-link" @click="goToRegister">
        还没有账号？立即注册
      </p>
    </div>
  </div>
</template>

<style scoped>
.login-container {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  background: #f8f9fa;
}

.login-card {
  background: white;
  border-radius: 16px;
  padding: 20px 20px;
  width: 100%;
  max-width: 380px;
  box-shadow: 0 10px 40px rgba(0, 0, 0, 0.1);
}

.login-title {
  font-size: 24px;
  font-weight: bold;
  text-align: center;
  margin-bottom: 4px;
  color: #2a2a2a;
}

.login-subtitle {
  text-align: center;
  color: #888;
  margin-bottom: 14px;
  font-size: 13px;
}

.form-group {
  margin-bottom: 10px;
}

.form-label {
  display: block;
  font-size: 13px;
  color: #5a5a5a;
  margin-bottom: 4px;
}

.form-input {
  width: 100%;
  padding: 14px 14px;
  border: 1px solid #e8e8e8;
  border-radius: 10px;
  font-size: 15px;
  transition: border-color 0.2s;
}

.form-input:focus {
  outline: none;
  border-color: #2a2a2a;
}

.form-hint {
  font-size: 12px;
  color: #f87171;
  margin-top: 4px;
  min-height: 20px;
}

.error-placeholder {
  min-height: 30px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.error-message {
  color: #f87171;
  font-size: 14px;
  text-align: center;
}

.login-btn {
  width: 100%;
  padding: 13px;
  background: #2a2a2a;
  color: white;
  border: none;
  border-radius: 10px;
  font-size: 16px;
  font-weight: 600;
  cursor: pointer;
  transition: opacity 0.2s;
}

.login-btn:disabled {
  opacity: 0.7;
  cursor: not-allowed;
}

.login-btn:active:not(:disabled) {
  transform: scale(0.98);
}

.register-link {
  text-align: center;
  margin-top: 14px;
  color: #2a2a2a;
  cursor: pointer;
  font-size: 14px;
}

.register-link:hover {
  text-decoration: underline;
}

.turnstile-container {
  min-height: 70px;
  display: flex;
  justify-content: center;
  align-items: center;
}
</style>
