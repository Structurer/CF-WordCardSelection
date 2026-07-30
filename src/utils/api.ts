import { useAuthStore } from '@/stores/auth'

const BASE_URL = ''

export async function apiRequest<T>(
  endpoint: string,
  options: {
    method?: string
    body?: Record<string, unknown>
    headers?: Record<string, string>
  } = {}
): Promise<T> {
  const authStore = useAuthStore()
  const token = authStore.getToken()

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...options.headers
  }

  if (token) {
    headers['Authorization'] = `Bearer ${token}`
  }

  const response = await fetch(`${BASE_URL}${endpoint}`, {
    method: options.method || 'GET',
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined
  })

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({ error: 'Unknown error' }))
    if (response.status === 401) {
      const authError = new Error(errorData.error || errorData.message || 'Unauthorized')
      authError.name = 'AuthError'
      throw authError
    }
    if (response.status === 400 && errorData.message) {
      throw new Error(errorData.message)
    }
    throw new Error(errorData.error || 'Request failed')
  }

  return response.json() as Promise<T>
}

// ============================================================
// 认证相关 API
// ============================================================

export async function login(username: string, password: string, captchaToken: string) {
  return apiRequest<{ token: string; user: { id: number; username: string } }>('/api/auth/login', {
    method: 'POST',
    body: { username, password, captchaToken }
  })
}

export async function register(username: string, password: string, captchaToken: string) {
  return apiRequest<{ success: boolean; message: string }>('/api/auth/register', {
    method: 'POST',
    body: { username, password, captchaToken }
  })
}

/**
 * 获取当前登录用户信息（目前前端暂无地方调用，
 * 保留用于将来「设置」面板显示用户名等场景，勿删）
 */
export async function getCurrentUser() {
  return apiRequest<{ user: { id: number; username: string } }>('/api/auth/me')
}

// ============================================================
// 学习统计相关 API（核心，正被 Home.vue 使用）
// ============================================================

export interface WordStatsResponse {
  vocabularyId: string
  vocabularies: { id: number; name: string; display_name: string; word_count: number }[]
  currentRound: number
  totalWordCount: number
  masteredCount: number
  reviewWords: { word: string; translation: string; word_type: string }[]
  currentIndex: number
  stats: { round: number; masteredCount: number }[]
  completed?: boolean
}

export async function getWordStats(vocabularyId: string) {
  return apiRequest<WordStatsResponse>(`/api/word-stats?vocabulary_id=${vocabularyId}`)
}

export async function saveWordStats(data: {
  vocabularyId: string
  word: string
  roundNumber: number
  attemptCount: number
  mastered: boolean
  currentIndex?: number
  reviewWords?: { word: string; translation: string; word_type: string }[]
}) {
  return apiRequest<{ success: boolean }>('/api/word-stats', {
    method: 'POST',
    body: data
  })
}

export async function resetWordStats(vocabularyId: string) {
  return apiRequest<{
    success: boolean
    currentRound: number
    reviewWords: { word: string; translation: string; word_type: string }[]
    vocabularies: { id: number; name: string; display_name: string; word_count: number }[]
  }>(`/api/word-stats?vocabulary_id=${vocabularyId}`, {
    method: 'DELETE'
  })
}