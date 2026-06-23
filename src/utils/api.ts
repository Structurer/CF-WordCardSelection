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

export async function getCurrentUser() {
  return apiRequest<{ user: { id: number; username: string } }>('/api/auth/me')
}

// 新的学习统计 API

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

// 保留原有 API（向后兼容）

export async function getVocabularyProgress(vocabularyId: string) {
  return apiRequest<{
    reviewWords: { word: string; translation: string; word_type: string }[]
    masteredWords: { word: string; translation: string; word_type: string }[]
    lastWord: { word: string; translation: string; word_type: string } | null
    vocabularies: { id: number; name: string; display_name: string; word_count: number }[]
  }>(`/api/vocabulary-progress?vocabulary_id=${vocabularyId}`)
}

export async function saveVocabularyProgress(data: {
  vocabularyId: string
  reviewWords: { word: string; translation: string; word_type: string }[]
  masteredWords: { word: string; translation: string; word_type: string }[]
  lastWord: { word: string; translation: string; word_type: string } | null
}) {
  return apiRequest<{ success: boolean }>('/api/vocabulary-progress', {
    method: 'POST',
    body: data
  })
}

export async function getVocabularies() {
  return apiRequest<{ vocabularies: { id: number; name: string; display_name: string; word_count: number }[] }>('/api/vocabulary-list')
}