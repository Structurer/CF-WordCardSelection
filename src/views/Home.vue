<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useWordStore, type Word } from '@/stores/word'
import { getWordStats, saveWordStats, resetWordStats } from '@/utils/api'

const router = useRouter()
const authStore = useAuthStore()
const wordStore = useWordStore()

const loading = ref(true)
const isAnimating = ref(false)
const currentWord = ref<Word | null>(null)
const currentOptions = ref<string[]>([])
const correctAnswerIndex = ref(-1)
const showConfetti = ref(false)
const disabledOptions = ref<boolean[]>([])
const correctOptionIndex = ref<number>(-1)
const incorrectOptionIndices = ref<number[]>([])
// 当前单词的尝试次数（选择了几次才答对）
const currentAttemptCount = ref(0)
const errorMessage = ref('')

let audioContext: AudioContext | null = null

const getAudioContext = (): AudioContext => {
  if (!audioContext) {
    audioContext = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)()
  }
  return audioContext
}

const playTone = (frequency: number, duration: number) => {
  try {
    const ctx = getAudioContext()
    const oscillator = ctx.createOscillator()
    const gainNode = ctx.createGain()

    oscillator.connect(gainNode)
    gainNode.connect(ctx.destination)

    oscillator.frequency.value = frequency
    oscillator.type = 'sine'

    const now = ctx.currentTime
    gainNode.gain.setValueAtTime(1.0, now)
    gainNode.gain.exponentialRampToValueAtTime(0.01, now + duration / 1000)

    oscillator.start(now)
    oscillator.stop(now + duration / 1000)
  } catch (e) {
    console.log('Audio play failed:', e)
  }
}

const playCorrectSound = () => {
  setTimeout(() => playTone(523, 80), 0)
  setTimeout(() => playTone(659, 80), 100)
  setTimeout(() => playTone(784, 150), 200)
  vibrate(20)
}

const playWrongSound = () => {
  setTimeout(() => playTone(400, 150), 0)
  setTimeout(() => playTone(300, 200), 180)
}

const vibrate = (pattern: number | number[]) => {
  if ('vibrate' in navigator) {
    navigator.vibrate(pattern)
  }
}

// 播放单词美音发音
const playPronunciation = (word: string) => {
  if (!word) return
  const audio = new Audio()
  audio.src = `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(word)}&type=1`
  audio.play().catch(e => console.log('发音播放失败:', e))
}

// 键盘快捷键映射
const keyboardMap: Record<string, number> = {
  '1': 0,
  '2': 1,
  '3': 2,
  '4': 3,
  'a': 0,
  's': 1,
  'd': 2,
  'f': 3,
  'j': 0,
  'k': 1,
  'l': 2,
  ';': 3,
}

const handleKeydown = (e: KeyboardEvent) => {
  // 如果正在加载、没有单词、或者选项已禁用，跳过
  if (loading.value || !currentWord.value || disabledOptions.value.length === 0) {
    return
  }
  
  // 获取按键的小写形式
  const key = e.key.toLowerCase()
  
  // 检查是否是有效的快捷键
  if (key in keyboardMap) {
    e.preventDefault()
    const optionIndex = keyboardMap[key]
    // 确保索引有效且选项可用
    if (optionIndex < currentOptions.value.length && !disabledOptions.value[optionIndex]) {
      selectOption(optionIndex)
    }
  }
}

onMounted(async () => {
  window.addEventListener('keydown', handleKeydown)
  window.addEventListener('online', handleNetworkChange)
  window.addEventListener('offline', handleNetworkChange)

  if (!authStore.isLoggedIn()) {
    router.push('/login')
    return
  }

  // 1. 先同步离线队列（确保服务器数据是最新的）
  await retryOfflineQueue()

  // 2. 再获取最新数据（包含已同步的离线数据）
  await loadData()
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown)
  window.removeEventListener('online', handleNetworkChange)
  window.removeEventListener('offline', handleNetworkChange)
})

const progress = computed(() => {
  return wordStore.progress
})

const masteredCount = computed(() => wordStore.masteredCount)

const generateOptions = () => {
  if (!currentWord.value) return

  const allTranslations = new Set<string>()
  
  wordStore.reviewWords.forEach(w => {
    if (w.translation) allTranslations.add(w.translation)
  })

  const correctTranslation = currentWord.value.translation
  const wrongTranslations = Array.from(allTranslations).filter(t => t !== correctTranslation)
  
  const shuffledWrong = wrongTranslations.sort(() => Math.random() - 0.5)
  const selectedWrong = shuffledWrong.slice(0, 3)
  
  let options = [...selectedWrong, correctTranslation]
  
  while (options.length < 4 && allTranslations.size > 0) {
    const randomTranslation = Array.from(allTranslations)[Math.floor(Math.random() * allTranslations.size)]
    if (!options.includes(randomTranslation)) {
      options.push(randomTranslation)
    }
  }
  
  for (let i = options.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[options[i], options[j]] = [options[j], options[i]]
  }
  
  currentOptions.value = options
  correctAnswerIndex.value = options.indexOf(correctTranslation)
}

const showNextWord = async () => {
  // 检查是否还有单词
  if (wordStore.reviewWords.length === 0) {
    // 本地队列为空，先从服务器再同步一次
    //   可能开启下一轮（未掌握单词组成的新队列），或服务器判定 completed=true
    loading.value = true
    try {
      await retryOfflineQueue()
      const data = await getWordStats(wordStore.vocabularyId)
      wordStore.setLearningData(data)
      if (data.completed || wordStore.reviewWords.length === 0) {
        currentWord.value = null
      } else {
        // 服务器给了新队列（通常是下一轮），继续显示下一个
        hasWrongSelection.value = false
        disabledOptions.value = [false, false, false, false]
        correctOptionIndex.value = -1
        incorrectOptionIndices.value = []
        currentAttemptCount.value = 0
        if (currentWord.value) {
          wordStore.setLastWord(currentWord.value)
        }
        currentWord.value = wordStore.reviewWords[wordStore.currentIndex]
        generateOptions()
        playPronunciation(currentWord.value.word)
        vibrate(20)
      }
    } catch (e) {
      console.error('Reload on empty queue failed:', e)
      if (e instanceof Error && e.name === 'AuthError') {
        authStore.logout()
        router.push('/login')
        return
      }
      currentWord.value = null
    } finally {
      loading.value = false
    }
    return
  }

  hasWrongSelection.value = false
  disabledOptions.value = [false, false, false, false]
  correctOptionIndex.value = -1
  incorrectOptionIndices.value = []
  currentAttemptCount.value = 0

  // 更新上一个单词（展示新卡片时同步更新）
  if (currentWord.value) {
    wordStore.setLastWord(currentWord.value)
  }

  currentWord.value = wordStore.reviewWords[wordStore.currentIndex]
  generateOptions()

  // 自动播放美音发音
  playPronunciation(currentWord.value.word)
  vibrate(20)
}

const hasWrongSelection = ref(false)

const selectOption = async (index: number) => {
  if (isAnimating.value) return
  if (disabledOptions.value[index]) return

  // 增加尝试次数
  currentAttemptCount.value++

  if (index === correctAnswerIndex.value) {
    // 答对了
    isAnimating.value = true
    correctOptionIndex.value = index
    
    disabledOptions.value = currentOptions.value.map(() => true)

    playCorrectSound()
    
    // 判断是否是第一次答对（attempt_count = 1）
    const mastered = currentAttemptCount.value === 1

    if (mastered) {
      // 第一次答对，标记掌握
      triggerConfetti()
    }

    // 先更新本地状态（立即生效，不依赖网络）
    // 重要：只做「删除当前位置元素」，不再同时 currentIndex++，否则跳过下一单词（跳词 Bug）
    //   filter 掉当前元素后，下一个元素会移动到 currentIndex 的位置，showNextWord 再取 reviewWords[currentIndex] 即可
    if (mastered) {
      wordStore.masteredCount++
    }
    const updatedReviewWords = wordStore.reviewWords.filter((_, i) => i !== wordStore.currentIndex)
    wordStore.reviewWords = updatedReviewWords
    // 删除后若索引越界则夹回到数组末尾（通常是已经到末尾，队列为空的情况由 showNextWord 处理）
    if (wordStore.currentIndex >= updatedReviewWords.length) {
      wordStore.currentIndex = Math.max(0, updatedReviewWords.length - 1)
    }

    // 后台上传统计（不阻塞 UI）
    const syncData = {
      vocabularyId: wordStore.vocabularyId,
      word: currentWord.value!.word,
      roundNumber: wordStore.currentRound,
      attemptCount: currentAttemptCount.value,
      mastered,
      currentIndex: wordStore.currentIndex,
      reviewWords: updatedReviewWords
    }
    saveWordStats(syncData).catch(e => {
      console.warn('Save failed, adding to offline queue:', e)
      wordStore.addToOfflineQueue(syncData)
    })

    setTimeout(() => {
      showNextWord()
      isAnimating.value = false
    }, 600)
  } else {
    // 答错了
    hasWrongSelection.value = true
    incorrectOptionIndices.value.push(index)
    disabledOptions.value[index] = true
    vibrate(40)
    playWrongSound()

    // 检查是否已经尝试了所有选项（4次全错）
    if (currentAttemptCount.value >= 4) {
      // 所有选项都选错了，记录为未掌握
      isAnimating.value = true

      setTimeout(() => {
        // 4 次全错 → 未掌握，同样的策略：只删除当前索引位置元素，不再递增索引
        //   删除后下一个元素左移到 currentIndex 位置，showNextWord 取 currentIndex 位置即可
        const updatedReviewWords = wordStore.reviewWords.filter((_, i) => i !== wordStore.currentIndex)
        wordStore.reviewWords = updatedReviewWords
        if (wordStore.currentIndex >= updatedReviewWords.length) {
          wordStore.currentIndex = Math.max(0, updatedReviewWords.length - 1)
        }

        // 后台上传统计（不阻塞 UI）
        const syncData = {
          vocabularyId: wordStore.vocabularyId,
          word: currentWord.value!.word,
          roundNumber: wordStore.currentRound,
          attemptCount: 4,
          mastered: false,
          currentIndex: wordStore.currentIndex,
          reviewWords: updatedReviewWords
        }
        saveWordStats(syncData).catch(e => {
          console.warn('Save failed, adding to offline queue:', e)
          wordStore.addToOfflineQueue(syncData)
        })

        showNextWord()
        isAnimating.value = false
      }, 600)
    }
  }
}

const triggerConfetti = () => {
  showConfetti.value = true
  setTimeout(() => {
    showConfetti.value = false
  }, 1000)
}

const loadData = async () => {
  loading.value = true
  errorMessage.value = ''
  
  try {
    const data = await getWordStats(wordStore.vocabularyId)
    wordStore.setLearningData(data)
    
    if (data.completed) {
      currentWord.value = null
    } else {
      showNextWord()
    }
  } catch (e) {
    console.error('Load failed:', e)
    if (e instanceof Error && e.name === 'AuthError') {
      authStore.logout()
      await router.push('/login')
      return
    }
    // 非鉴权错误（例如 500）：显示错误提示，不要误显示「恭喜」
    currentWord.value = null
    errorMessage.value = (e instanceof Error ? e.message : '加载失败，请稍后重试') + '（若问题持续存在请刷新页面）'
  } finally {
    if (authStore.isLoggedIn()) {
      loading.value = false
      if (localStorage.getItem('needVibrate') === 'true') {
        localStorage.removeItem('needVibrate')
        setTimeout(() => vibrate(20), 100)
      }
    }
  }
}

const restartLearning = async () => {
  loading.value = true
  
  try {
    const data = await resetWordStats(wordStore.vocabularyId)
    wordStore.setLearningData({
      reviewWords: data.reviewWords,
      currentRound: data.currentRound,
      totalWordCount: data.reviewWords.length,
      masteredCount: 0,
      currentIndex: 0,
      stats: [],
      vocabularies: data.vocabularies,
      completed: false
    })
    // 重置本地 lastWord
    wordStore.setLastWord(null)
    showNextWord()
  } catch (e) {
    console.error('Reset failed:', e)
  } finally {
    loading.value = false
  }
}

const logout = () => {
  authStore.logout()
  router.push('/login')
}

// 离线队列重试逻辑
const retryOfflineQueue = async () => {
  const queue = wordStore.getOfflineQueue()
  if (queue.length === 0) return

  console.log(`Retrying ${queue.length} items from offline queue...`)

  for (let i = queue.length - 1; i >= 0; i--) {
    const item = queue[i]
    try {
      // 同步时不使用离线队列中的 currentIndex，避免覆盖服务器上的正确进度
      await saveWordStats({
        vocabularyId: item.vocabularyId,
        word: item.word,
        roundNumber: item.roundNumber,
        attemptCount: item.attemptCount,
        mastered: item.mastered,
        currentIndex: undefined // 不传入 currentIndex
      })
      wordStore.removeFromOfflineQueue(i)
      console.log('Successfully synced:', item.word)
    } catch (e) {
      console.warn('Failed to sync, keeping in queue:', item.word)
      break
    }
  }
}

// 监听网络状态变化
const handleNetworkChange = () => {
  if (navigator.onLine) {
    console.log('Network restored, retrying offline queue...')
    retryOfflineQueue()
  }
}

const openSettings = () => {
  document.getElementById('settings-modal')?.classList.add('show')
}

const closeSettings = () => {
  document.getElementById('settings-modal')?.classList.remove('show')
}

const changeVocabulary = (event: Event) => {
  const target = event.target as HTMLSelectElement
  wordStore.setVocabularyId(target.value)
  closeSettings()
}

watch(() => wordStore.vocabularyId, async () => {
  loadData()
  // 切换词汇表后，同步该词汇表的离线队列
  await retryOfflineQueue()
})
</script>

<template>
  <div class="app-container">
    <div v-if="!loading" class="header">
      <div class="header-row">
        <div v-if="wordStore.lastWord" class="last-word">
          <div class="last-word-english">{{ wordStore.lastWord.word }}</div>
          <div class="last-word-chinese">
            <span class="last-word-type">{{ wordStore.lastWord.word_type }}</span>
            {{ wordStore.lastWord.translation }}
          </div>
        </div>
        <button class="settings-btn" @click="openSettings">☰</button>
      </div>
      <div class="stats">
        <span class="progress-display">{{ progress }}</span>
        <span class="round-display">第{{ wordStore.currentRound }}轮</span>
        <span class="confetti-effect" :class="{ show: showConfetti }">+1 🎉</span>
      </div>
    </div>

    <div class="container">
      <div v-if="loading" class="loading-spinner">
        <span></span><span></span><span></span>
      </div>

      <div v-else-if="errorMessage" class="error-state">
        <h2>😕 加载失败</h2>
        <p>{{ errorMessage }}</p>
        <button class="restart-btn" @click="loadData">重新加载</button>
      </div>

      <div v-else-if="currentWord" class="quiz-card">
        <div class="word-section">
          <div class="word" @click="playPronunciation(currentWord.word)">{{ currentWord.word }}</div>
          <div class="word-type">{{ currentWord.word_type }}</div>
        </div>

        <div class="options-container">
          <button
            v-for="(option, index) in currentOptions"
            :key="index"
            class="option-btn"
            :class="{
              correct: correctOptionIndex === index,
              incorrect: incorrectOptionIndices.includes(index)
            }"
            :disabled="disabledOptions[index]"
            @click="selectOption(index)"
          >
            {{ option }}
          </button>
        </div>
      </div>

      <div v-else class="empty-state">
        <h2>🎉 恭喜！</h2>
        <p>你已经背完了所有单词！</p>
        <p>已牢记: {{ masteredCount }}</p>
        <p v-if="wordStore.stats.length > 1" class="stats-summary">
          学习轮次: {{ wordStore.stats.map(s => `第${s.round}轮${s.masteredCount}个`).join(' → ') }}
        </p>
        <button class="restart-btn" @click="restartLearning">重新学习</button>
      </div>
    </div>

    <div class="modal-overlay" id="settings-modal" @click.self="closeSettings">
      <div class="modal">
        <div class="modal-header">
          <span class="modal-title">设置</span>
          <button class="modal-close" @click="closeSettings">×</button>
        </div>
        <div class="modal-section">
          <label class="modal-label">用户名</label>
          <input type="text" class="modal-input" :value="authStore.user?.username || ''" disabled />
        </div>
        <div class="modal-section">
          <label class="modal-label">词汇表</label>
          <select class="modal-select" :value="wordStore.vocabularyId" @change="changeVocabulary">
            <option v-for="vocab in wordStore.vocabularies" :key="vocab.id" :value="vocab.id">
              {{ vocab.display_name }} ({{ vocab.word_count }})
            </option>
          </select>
        </div>
        <button class="modal-btn modal-btn-danger" @click="logout">退出登录</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.app-container {
  min-height: 100vh;
  padding: 12px;
  display: flex;
  flex-direction: column;
  align-items: center;
}

.header {
  width: 100%;
  max-width: 400px;
  margin-bottom: 15px;
  color: #5a5a5a;
  background: rgba(40,40,40,0.03);
  border: 1px solid #e8e8e8;
  border-radius: 14px;
  padding: 12px 16px;
}

.header-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  min-height: 50px;
}

.last-word {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.last-word-english {
  font-size: 18px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.last-word-chinese {
  font-size: 15px;
  opacity: 0.9;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 320px;
}

.last-word-type {
  display: inline-block;
  background: #f5f5f5;
  border: 1px solid #e5e5e5;
  padding: 2px 8px;
  border-radius: 4px;
  font-size: 12px;
  margin-right: 8px;
  flex-shrink: 0;
}

.settings-btn {
  background: transparent;
  border: none;
  color: #5a5a5a;
  font-size: 28px;
  cursor: pointer;
  padding: 8px;
  margin-left: auto;
}

.stats {
  display: flex;
  justify-content: center;
  align-items: center;
  background: rgba(40,40,40,0.03);
  border: 1px solid #e8e8e8;
  border-radius: 12px;
  padding: 16px 20px;
  color: #5a5a5a;
  font-size: 16px;
  margin-top: 10px;
  position: relative;
  gap: 16px;
}

.progress-display {
  font-weight: 600;
}

.round-display {
  font-size: 14px;
  opacity: 0.8;
}

.confetti-effect {
  position: absolute;
  left: calc(50% + 100px);
  font-size: 18px;
  font-weight: bold;
  color: #9C27B0;
  opacity: 0;
}

.confetti-effect.show {
  animation: confettiPop 1s ease-out forwards;
}

@keyframes confettiPop {
  0% { opacity: 0; transform: scale(0) rotate(0deg); }
  25% { opacity: 1; transform: scale(1.4) rotate(15deg); }
  50% { transform: scale(1.1) rotate(-10deg); }
  75% { transform: scale(1.2) rotate(5deg); }
  100% { opacity: 0; transform: translateY(-30px) scale(1) rotate(0deg); }
}

.container {
  width: 100%;
  max-width: 400px;
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}

.loading-spinner {
  display: flex;
  gap: 12px;
  justify-content: center;
  padding: 40px 0;
}

.loading-spinner span {
  width: 12px;
  height: 12px;
  background: #a0a0a0;
  border-radius: 50%;
  animation: bounce 1.4s infinite ease-in-out both;
}

.loading-spinner span:nth-child(1) { animation-delay: -0.32s; }
.loading-spinner span:nth-child(2) { animation-delay: -0.16s; }

@keyframes bounce {
  0%, 80%, 100% { transform: scale(0); }
  40% { transform: scale(1); }
}

.quiz-card {
  width: 100%;
  background: rgba(40,40,40,0.03);
  border: 1px solid #e8e8e8;
  border-radius: 20px;
  box-shadow: 0 2px 10px rgba(0,0,0,0.03);
  padding: 30px 25px;
  display: flex;
  flex-direction: column;
  gap: 25px;
}

.word-section {
  text-align: center;
}

.word {
  font-size: 48px;
  font-weight: bold;
  color: #0a0a0a;
  margin-bottom: 8px;
  cursor: pointer;
}

.word-type {
  font-size: 16px;
  color: #5a5a5a;
  background: #f5f5f5;
  border: 1px solid #e5e5e5;
  padding: 4px 12px;
  border-radius: 20px;
  display: inline-block;
}

.options-container {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.option-btn {
  width: 100%;
  padding: 18px 20px;
  border: 1px solid #e8e8e8;
  border-radius: 14px;
  font-size: 18px;
  color: #2a2a2a;
  background: rgba(40,40,40,0.03);
  cursor: pointer;
  text-align: left;
  transition: all 0.2s;
}

.option-btn:active {
  transform: scale(0.98);
}

.option-btn.correct {
  border-color: #4ade80 !important;
  background: #dcfce7 !important;
  color: #166534 !important;
  animation: pulseScale 0.2s ease-out;
}

.option-btn.incorrect {
  border-color: #f87171 !important;
  background: #fee2e2 !important;
  color: #991b1b !important;
  animation: shakeHorizontal 0.4s ease-out;
}

@keyframes pulseScale {
  0% { transform: scale(1); }
  50% { transform: scale(1.1); }
  100% { transform: scale(1); }
}

@keyframes shakeHorizontal {
  0%, 100% { transform: translateX(0); }
  15% { transform: translateX(-8px); }
  30% { transform: translateX(8px); }
  45% { transform: translateX(-6px); }
  60% { transform: translateX(6px); }
  75% { transform: translateX(-4px); }
  90% { transform: translateX(4px); }
}

.empty-state {
  text-align: center;
  color: #2a2a2a;
  padding: 40px 20px;
  min-height: 300px;
}

.empty-state h2 {
  font-size: 32px;
  margin-bottom: 20px;
}

.empty-state p {
  font-size: 18px;
  margin-bottom: 10px;
  opacity: 0.9;
}

.error-state {
  text-align: center;
  color: #2a2a2a;
  padding: 40px 20px;
  min-height: 300px;
  background: #fefefe;
  border: 1px solid #e5e7eb;
  border-radius: 20px;
}

.error-state h2 {
  font-size: 28px;
  margin-bottom: 16px;
}

.error-state p {
  font-size: 16px;
  opacity: 0.8;
  margin-bottom: 10px;
  word-break: break-all;
}

.stats-summary {
  font-size: 14px;
  color: #5a5a5a;
  margin-top: 10px;
}

.restart-btn {
  display: block;
  margin: 25px auto 0;
  padding: 14px 32px;
  background: #2a2a2a;
  color: white;
  border: none;
  border-radius: 12px;
  font-size: 18px;
  font-weight: 600;
  cursor: pointer;
}

.modal-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0,0,0,0.5);
  display: none;
  justify-content: center;
  align-items: center;
  z-index: 100;
}

.modal-overlay.show {
  display: flex;
}

.modal {
  background: white;
  border-radius: 16px;
  width: 90%;
  max-width: 360px;
  padding: 24px;
  box-shadow: 0 4px 20px rgba(0,0,0,0.1);
}

.modal-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20px;
}

.modal-title {
  font-size: 20px;
  font-weight: 600;
  color: #2a2a2a;
}

.modal-close {
  background: none;
  border: none;
  font-size: 24px;
  color: #5a5a5a;
  cursor: pointer;
}

.modal-section {
  margin-bottom: 20px;
}

.modal-label {
  font-size: 14px;
  color: #5a5a5a;
  margin-bottom: 8px;
  display: block;
}

.modal-input {
  width: 100%;
  padding: 12px;
  border: 1px solid #d5d5d5;
  border-radius: 8px;
  font-size: 16px;
}

.modal-select {
  width: 100%;
  padding: 12px 40px 12px 12px;
  border: 1px solid #d5d5d5;
  border-radius: 8px;
  font-size: 16px;
  background-color: #fff;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath fill='%235a5a5a' d='M6 8L1 3h10z'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: right 12px center;
  background-size: 12px;
  cursor: pointer;
  appearance: none;
  -webkit-appearance: none;
  -moz-appearance: none;
  color: #2a2a2a;
  transition: border-color 0.2s, box-shadow 0.2s;
}

.modal-select:focus {
  outline: none;
  border-color: #2a2a2a;
  box-shadow: 0 0 0 3px rgba(42, 42, 42, 0.1);
}

.modal-select:hover {
  border-color: #a0a0a0;
}

.modal-select option {
  padding: 10px;
  font-size: 16px;
  background: #fff;
  color: #2a2a2a;
}

.modal-btn {
  width: 100%;
  padding: 14px;
  border: none;
  border-radius: 8px;
  font-size: 16px;
  font-weight: 600;
  cursor: pointer;
}

.modal-btn-danger {
  background: #f87171;
  color: white;
}
</style>