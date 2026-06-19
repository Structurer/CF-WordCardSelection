﻿﻿﻿import { defineStore } from 'pinia'
import { ref, computed } from 'vue'

export interface Word {
  word: string
  translation: string
  word_type: string
  phrases?: string[]
}

export const useWordStore = defineStore('word', () => {
  const reviewWords = ref<Word[]>([])
  const masteredWords = ref<Word[]>([])
  const lastWord = ref<Word | null>(null)
  const vocabularyId = ref(localStorage.getItem('vocabularyId') || '1')
  const vocabularies = ref<{ id: number; name: string; display_name: string; word_count: number }[]>([])

  const totalWords = computed(() => {
    const vocab = vocabularies.value.find(v => String(v.id) === vocabularyId.value)
    return vocab?.word_count || reviewWords.value.length + masteredWords.value.length
  })

  const addToMastered = (word: Word) => {
    const index = reviewWords.value.findIndex(w => w.word === word.word)
    if (index > -1) {
      reviewWords.value.splice(index, 1)
      masteredWords.value.unshift(word)
    }
    lastWord.value = word
  }

  const addToReview = (word: Word) => {
    const index = reviewWords.value.findIndex(w => w.word === word.word)
    if (index > -1) {
      reviewWords.value.splice(index, 1)
    }
    reviewWords.value.push(word)
    lastWord.value = word
  }

  const setVocabularyId = (id: string) => {
    vocabularyId.value = id
    localStorage.setItem('vocabularyId', id)
  }

  const resetProgress = () => {
    reviewWords.value = [...masteredWords.value, ...reviewWords.value]
    masteredWords.value = []
    lastWord.value = null
  }

  return {
    reviewWords,
    masteredWords,
    lastWord,
    vocabularyId,
    vocabularies,
    totalWords,
    addToMastered,
    addToReview,
    setVocabularyId,
    resetProgress
  }
})
