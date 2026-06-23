import { defineStore } from 'pinia'
import { ref, computed } from 'vue'

export interface Word {
  word: string
  translation: string
  word_type: string
}

export interface WordStat {
  round: number
  masteredCount: number
}

export interface OfflineSyncItem {
  vocabularyId: string
  word: string
  roundNumber: number
  attemptCount: number
  mastered: boolean
  currentIndex: number
  timestamp: number
}

export const useWordStore = defineStore('word', () => {
  // 当前轮次要学习的单词队列
  const reviewWords = ref<Word[]>([])
  // 上一个学习的单词（本地存储）
  const getLastWord = () => {
    const stored = localStorage.getItem('lastWord_' + localStorage.getItem('vocabularyId'))
    return stored ? JSON.parse(stored) : null
  }
  const lastWord = ref<Word | null>(getLastWord())
  // 当前词汇表ID
  const vocabularyId = ref(localStorage.getItem('vocabularyId') || '1')
  // 词汇表列表
  const vocabularies = ref<{ id: number; name: string; display_name: string; word_count: number }[]>([])
  // 当前轮次
  const currentRound = ref(1)
  // 总单词数
  const totalWordCount = ref(0)
  // 已掌握单词数
  const masteredCount = ref(0)
  // 统计数据（每轮掌握数）
  const stats = ref<WordStat[]>([])
  // 学习是否完成
  const completed = ref(false)

  // 进度显示
  const progress = computed(() => {
    return `${masteredCount.value}/${totalWordCount.value}`
  })

  // 当前单词索引
  const currentIndex = ref(0)

  // 获取当前单词
  const currentWord = computed(() => {
    if (currentIndex.value < reviewWords.value.length) {
      return reviewWords.value[currentIndex.value]
    }
    return null
  })

  // 是否还有下一个单词
  const hasNextWord = computed(() => {
    return currentIndex.value < reviewWords.value.length - 1
  })

  // 移动到下一个单词
  const nextWord = () => {
    if (currentIndex.value < reviewWords.value.length - 1) {
      currentIndex.value++
    }
  }

  // 设置词汇表ID
  const setVocabularyId = (id: string) => {
    vocabularyId.value = id
    localStorage.setItem('vocabularyId', id)
  }

  // 重置学习进度
  const resetProgress = () => {
    reviewWords.value = []
    lastWord.value = null
    currentRound.value = 1
    masteredCount.value = 0
    currentIndex.value = 0
    stats.value = []
    completed.value = false
    // 注意：不删除离线队列，永久保留未同步的数据
  }

  // 设置学习数据
  const setLearningData = (data: {
    reviewWords: Word[]
    currentRound: number
    totalWordCount: number
    masteredCount: number
    currentIndex: number
    stats: WordStat[]
    vocabularies: { id: number; name: string; display_name: string; word_count: number }[]
    completed?: boolean
  }) => {
    reviewWords.value = data.reviewWords
    // lastWord 从 localStorage 读取，不从参数传入
    currentRound.value = data.currentRound
    totalWordCount.value = data.totalWordCount
    masteredCount.value = data.masteredCount
    currentIndex.value = data.currentIndex
    stats.value = data.stats
    vocabularies.value = data.vocabularies
    completed.value = data.completed || false
  }

  // 更新上一个单词（本地存储）
  const setLastWord = (word: Word | null) => {
    lastWord.value = word
    if (word) {
      localStorage.setItem('lastWord_' + vocabularyId.value, JSON.stringify(word))
    } else {
      localStorage.removeItem('lastWord_' + vocabularyId.value)
    }
  }

  // 离线同步队列
  const getOfflineQueue = (): OfflineSyncItem[] => {
    const stored = localStorage.getItem('offlineQueue_' + vocabularyId.value)
    return stored ? JSON.parse(stored) : []
  }

  const saveOfflineQueue = (queue: OfflineSyncItem[]) => {
    localStorage.setItem('offlineQueue_' + vocabularyId.value, JSON.stringify(queue))
  }

  const addToOfflineQueue = (item: Omit<OfflineSyncItem, 'timestamp'>) => {
    const queue = getOfflineQueue()
    queue.push({ ...item, timestamp: Date.now() })
    saveOfflineQueue(queue)
  }

  const removeFromOfflineQueue = (index: number) => {
    const queue = getOfflineQueue()
    queue.splice(index, 1)
    saveOfflineQueue(queue)
  }

  const clearOfflineQueue = () => {
    localStorage.removeItem('offlineQueue_' + vocabularyId.value)
  }

  return {
    reviewWords,
    lastWord,
    vocabularyId,
    vocabularies,
    currentRound,
    totalWordCount,
    masteredCount,
    stats,
    completed,
    progress,
    currentIndex,
    currentWord,
    hasNextWord,
    nextWord,
    setVocabularyId,
    resetProgress,
    setLearningData,
    setLastWord,
    getOfflineQueue,
    addToOfflineQueue,
    removeFromOfflineQueue,
    clearOfflineQueue
  }
})