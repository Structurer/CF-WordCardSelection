<script setup lang="ts">
import { ref, onMounted, computed } from 'vue'
import { useRouter } from 'vue-router'
import { register } from '@/utils/api'

const router = useRouter()

const username = ref('')
const password = ref('')
const confirmPassword = ref('')
const error = ref('')
const success = ref('')
const loading = ref(false)

// 实时验证
const usernameError = computed(() => {
  if (!username.value) return ''
  if (username.value.length < 3) return '用户名长度至少3位'
  if (username.value.length > 20) return '用户名长度最多20位'
  if (!/^[a-zA-Z0-9_]+$/.test(username.value)) return '用户名只能包含字母、数字、下划线'
  return ''
})

const passwordError = computed(() => {
  if (!password.value) return ''
  if (password.value.length < 6) return '密码长度至少6位'
  return ''
})

const confirmPasswordError = computed(() => {
  if (!confirmPassword.value) return ''
  if (confirmPassword.value !== password.value) return '两次密码不一致'
  return ''
})

const handleRegister = async () => {
  if (!username.value || !password.value) {
    error.value = '请输入用户名和密码'
    return
  }

  if (password.value !== confirmPassword.value) {
    error.value = '两次密码不一致'
    return
  }

  if (password.value.length < 6) {
    error.value = '密码长度至少6位'
    return
  }

  const captchaToken = (window as unknown as { turnstile: { render: () => string; getResponse: () => string } }).turnstile?.getResponse()
  if (!captchaToken) {
    error.value = '请完成人机验证'
    return
  }

  loading.value = true
  error.value = ''
  success.value = ''

  try {
    const response = await register(username.value, password.value, captchaToken)
    if (response.success) {
      success.value = response.message
      setTimeout(() => {
        router.push('/login')
      }, 1500)
    } else {
      error.value = response.message
      ;(window as unknown as { turnstile: { reset: () => void } }).turnstile?.reset()
    }
  } catch (e) {
    error.value = e instanceof Error ? e.message : '注册失败'
    ;(window as unknown as { turnstile: { reset: () => void } }).turnstile?.reset()
  } finally {
    loading.value = false
  }
}

const goToLogin = () => {
  router.push('/login')
}

onMounted(() => {
  const loadTurnstile = () => {
    const turnstile = (window as unknown as { turnstile: { render: (id: string, options: { sitekey: string }) => void } }).turnstile
    if (turnstile) {
      turnstile.render('#cf-turnstile', {
        sitekey: '0x4AAAAAAECKp5-U7MR1ElVd'
      })
    } else {
      const script = document.createElement('script')
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js'
      script.async = true
      script.defer = true
      script.onload = () => {
        ;(window as unknown as { turnstile: { render: (id: string, options: { sitekey: string }) => void } }).turnstile?.render('#cf-turnstile', {
          sitekey: '0x4AAAAAAECKp5-U7MR1ElVd'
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
      <p class="login-subtitle">创建新账号</p>

      <div class="form-group">
        <label class="form-label">用户名</label>
        <input
          v-model="username"
          type="text"
          class="form-input"
          placeholder="请输入用户名"
          @keyup.enter="handleRegister"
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
          @keyup.enter="handleRegister"
        />
        <div class="form-hint">{{ passwordError }}</div>
      </div>

      <div class="form-group">
        <label class="form-label">确认密码</label>
        <input
          v-model="confirmPassword"
          type="password"
          class="form-input"
          placeholder="请再次输入密码"
          @keyup.enter="handleRegister"
        />
        <div class="form-hint">{{ confirmPasswordError }}</div>
      </div>

      <div class="form-group">
        <div id="cf-turnstile" class="turnstile-container"></div>
      </div>

      <div class="error-placeholder">
        <span v-if="error" class="error-message">{{ error }}</span>
        <span v-else-if="success" class="success-message">{{ success }}</span>
      </div>

      <button class="login-btn" :disabled="loading" @click="handleRegister">
        {{ loading ? '注册中...' : '注册' }}
      </button>

      <p class="register-link" @click="goToLogin">
        已有账号？立即登录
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

.success-message {
  color: #4ade80;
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
