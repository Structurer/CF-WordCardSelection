let reviewWords = [];
let masteredWords = [];
let lastWord = null;
let userId = localStorage.getItem('userId') || 'user_123456';
let vocabularyId = localStorage.getItem('vocabularyId') || '1';
let isAnimating = false;
let vocabularies = [];
let currentWord = null;
let currentOptions = [];
let correctAnswerIndex = -1;
let totalWords = 0;
let hasWrongSelection = false;

// 索引相关（用于分页加载）
let reviewWordIndices = [];
let masteredWordIndices = [];
let loadedIndices = new Set(); // 已加载的索引
let isPreloading = false;
const INITIAL_LOAD_COUNT = 10; // 首次加载的单词数量
const PRELOAD_THRESHOLD = 5; // 当剩余单词少于这个数量时开始预加载

// 震动反馈
function vibrate(pattern) {
    if (navigator.vibrate) {
        navigator.vibrate(pattern);
    }
}

// ============ 分页加载相关函数 ============

// 获取学习进度统计（只返回索引，不返回完整单词）
async function fetchStats() {
    const res = await fetch('/api/vocabulary-progress/stats?userId=' + encodeURIComponent(userId) + '&vocabulary_id=' + encodeURIComponent(vocabularyId));
    const data = await res.json();
    return data;
}

// 按索引获取单词（不返回 phrases 字段）
async function fetchWordsByIndices(indices) {
    if (!indices || indices.length === 0) return [];
    
    const res = await fetch('/api/vocabulary-progress/words?vocabulary_id=' + encodeURIComponent(vocabularyId) + '&indices=' + indices.join(','));
    const data = await res.json();
    return data.words || [];
}

// 预加载单词到内存
async function preloadWords() {
    if (isPreloading) return;
    
    // 计算还未加载的索引
    const unloadedIndices = reviewWordIndices.filter(i => !loadedIndices.has(i));
    
    if (unloadedIndices.length === 0) return;
    
    isPreloading = true;
    
    try {
        // 批量加载剩余单词
        const words = await fetchWordsByIndices(unloadedIndices);
        
        words.forEach(word => {
            // 找到这个单词在 reviewWordIndices 中的位置
            const index = reviewWordIndices.findIndex((i, idx) => {
                const originalWord = reviewWords[idx];
                return originalWord && originalWord.word === word.word;
            });
            
            if (index !== -1) {
                // 更新内存中的单词数据
                reviewWords[index] = word;
                loadedIndices.add(reviewWordIndices[index]);
            }
        });
    } catch (err) {
        console.error('预加载失败:', err);
    } finally {
        isPreloading = false;
    }
}

// 加载指定索引的单词
async function loadWordsForIndices(indices, isMastered = false) {
    const unloadedIndices = indices.filter(i => !loadedIndices.has(i));
    
    if (unloadedIndices.length === 0) return;
    
    try {
        const words = await fetchWordsByIndices(unloadedIndices);
        
        words.forEach(word => {
            loadedIndices.add(word.word); // 用 word 作为 key 来跟踪已加载
            
            if (isMastered) {
                // 找到位置并更新
                const idx = masteredWordIndices.findIndex(i => {
                    const existing = masteredWords[masteredWordIndices.indexOf(i)];
                    return existing && existing.word === word.word;
                });
                if (idx !== -1) {
                    masteredWords[idx] = word;
                } else {
                    masteredWords.push(word);
                }
            } else {
                // 找到位置并更新
                const idx = reviewWordIndices.findIndex(i => {
                    const existing = reviewWords[reviewWordIndices.indexOf(i)];
                    return existing && existing.word === word.word;
                });
                if (idx !== -1) {
                    reviewWords[idx] = word;
                } else {
                    reviewWords.push(word);
                }
            }
        });
    } catch (err) {
        console.error('加载单词失败:', err);
    }
}

// 检查是否需要预加载
function checkPreload() {
    if (isPreloading) return;
    
    // 计算当前显示位置之后还有多少未加载的单词
    const currentIndex = reviewWordIndices.indexOf(currentWord ? getWordIndex(currentWord) : -1);
    const remainingIndices = reviewWordIndices.slice(currentIndex + 1);
    const unloadedCount = remainingIndices.filter(i => !loadedIndices.has(i)).length;
    
    if (unloadedCount < PRELOAD_THRESHOLD && unloadedCount > 0) {
        preloadWords();
    }
}

// 获取单词在原始列表中的索引
function getWordIndex(word) {
    if (!word) return -1;
    return reviewWordIndices.findIndex(i => {
        const existing = reviewWords[reviewWordIndices.indexOf(i)];
        return existing && existing.word === word.word;
    });
}

// 音效反馈
let audioContext = null;

function getAudioContext() {
    if (!audioContext) {
        audioContext = new (window.AudioContext || window.webkitAudioContext)();
    }
    return audioContext;
}

// 播放音调
function playTone(frequency, duration) {
    try {
        const ctx = getAudioContext();
        const oscillator = ctx.createOscillator();
        const gainNode = ctx.createGain();

        oscillator.connect(gainNode);
        gainNode.connect(ctx.destination);

        oscillator.frequency.value = frequency;
        oscillator.type = 'sine';

        const now = ctx.currentTime;
        gainNode.gain.setValueAtTime(0.1, now);
        gainNode.gain.exponentialRampToValueAtTime(0.01, now + duration / 1000);

        oscillator.start(now);
        oscillator.stop(now + duration / 1000);
    } catch (e) {
        console.log('Audio play failed:', e);
    }
}

// 答对音效：上升音阶 C5 -> E5 -> G5
function playCorrectSound() {
    setTimeout(() => playTone(523, 80), 0);
    setTimeout(() => playTone(659, 80), 100);
    setTimeout(() => playTone(784, 150), 200);
}

window.onload = loadData;

// 本地存储 key
function getLocalDataKey() {
    return `vocabData_${vocabularyId}`;
}

function getLocalProgressKey() {
    return `progressData_${userId}_${vocabularyId}`;
}

// 保存数据到本地
function saveToLocal() {
    const progressKey = getLocalProgressKey();
    const progressData = {
        reviewWords,
        masteredWords,
        lastWord,
        totalWords,
        savedAt: Date.now()
    };
    localStorage.setItem(progressKey, JSON.stringify(progressData));
}

// 从本地读取数据
function loadFromLocal() {
    const progressKey = getLocalProgressKey();
    const dataStr = localStorage.getItem(progressKey);
    if (dataStr) {
        try {
            const data = JSON.parse(dataStr);
            return data;
        } catch (e) {
            console.error('解析本地数据失败:', e);
            return null;
        }
    }
    return null;
}

// 保存单词列表到本地
function saveWordsToLocal(words) {
    const dataKey = getLocalDataKey();
    localStorage.setItem(dataKey, JSON.stringify(words));
}

// 从本地读取单词列表
function loadWordsFromLocal() {
    const dataKey = getLocalDataKey();
    const dataStr = localStorage.getItem(dataKey);
    if (dataStr) {
        try {
            return JSON.parse(dataStr);
        } catch (e) {
            console.error('解析本地单词数据失败:', e);
            return null;
        }
    }
    return null;
}

// 保存词汇表列表到本地
function saveVocabulariesToLocal(vocabs) {
    localStorage.setItem('vocabularies', JSON.stringify(vocabs));
}

// 从本地读取词汇表列表
function loadVocabulariesFromLocal() {
    const dataStr = localStorage.getItem('vocabularies');
    if (dataStr) {
        try {
            return JSON.parse(dataStr);
        } catch (e) {
            return null;
        }
    }
    return null;
}

async function loadData() {
    const spinner = document.getElementById('loading-spinner');
    const quizCard = document.getElementById('quiz-card');
    const emptyState = document.getElementById('empty-state');
    
    spinner.classList.add('show');
    quizCard.style.display = 'flex';
    emptyState.classList.add('hidden');
    
    // 重置状态
    loadedIndices = new Set();
    reviewWords = [];
    masteredWords = [];
    reviewWordIndices = [];
    masteredWordIndices = [];
    
    try {
        // 使用新的 stats API 快速获取进度信息
        const statsData = await fetchStats();
        
        if (statsData.error) {
            console.error('云端返回错误:', statsData.error);
            initDefaultData();
            return;
        }
        
        // 更新用户 ID 和词汇表 ID
        if (statsData.userId) {
            userId = statsData.userId;
        }
        if (statsData.vocabularyId) {
            vocabularyId = statsData.vocabularyId;
        }
        if (statsData.vocabularies) {
            vocabularies = statsData.vocabularies;
            saveVocabulariesToLocal(vocabularies);
            updateVocabSelectors();
        }
        
        // 设置总单词数
        totalWords = statsData.totalWordCount || 0;
        
        // 设置索引
        reviewWordIndices = statsData.reviewWordIndices || [];
        masteredWordIndices = statsData.masteredWordIndices || [];
        lastWord = statsData.lastWord || null;
        
        // 首次只加载前 N 个单词
        const initialIndices = reviewWordIndices.slice(0, INITIAL_LOAD_COUNT);
        
        // 按索引获取单词
        const initialWords = await fetchWordsByIndices(initialIndices);
        
        // 填充 reviewWords 数组（用空对象占位）
        reviewWords = initialIndices.map(() => ({}));
        initialWords.forEach((word, idx) => {
            reviewWords[idx] = word;
            loadedIndices.add(word.word);
        });
        
        // 填充 masteredWords
        masteredWords = [];
        
        updateStats();
        updateLastWord();
        showNextWord();
        
        // 后台预加载剩余单词
        setTimeout(() => {
            preloadWords();
        }, 500);
        
    } catch (err) {
        console.error('加载失败:', err);
        initDefaultData();
    } finally {
        spinner.classList.remove('show');
        quizCard.style.display = 'flex';
        emptyState.classList.add('hidden');
    }
}

async function fetchFromCloud(spinner) {
    // 使用新的分页加载方式
    await loadData();
}

// 后台从云端同步数据
async function syncFromCloud() {
    try {
        const res = await fetch('/api/vocabulary-progress?userId=' + encodeURIComponent(userId) + '&vocabulary_id=' + encodeURIComponent(vocabularyId));
        const data = await res.json();
        
        if (data.vocabularies) {
            vocabularies = data.vocabularies;
            saveVocabulariesToLocal(vocabularies);
            updateVocabSelectors();
            
            const vocab = vocabularies.find(v => String(v.id) === String(vocabularyId));
            if (vocab && vocab.word_count) {
                totalWords = vocab.word_count;
                updateStats();
            }
        }
    } catch (err) {
        console.error('云端同步失败:', err);
    }
}

function updateVocabSelectors() {
    const selectModal = document.getElementById('vocabulary-select-modal');
    if (selectModal && vocabularies.length > 0) {
        selectModal.innerHTML = vocabularies.map(function(v) {
            return '<option value="' + v.id + '">' + v.display_name + '(' + (v.word_count || 0) + ')</option>';
        }).join('');
        selectModal.value = vocabularyId;
    }
}

function initDefaultData() {
    reviewWords = [
        { word: 'abruptly', translation: '突然地', word_type: 'adv.' },
        { word: 'absorb', translation: '吸收', word_type: 'v.' },
        { word: 'abuse', translation: '滥用/虐待', word_type: 'v.' },
        { word: 'academic', translation: '学术的', word_type: 'adj.' },
        { word: 'accept', translation: '接受', word_type: 'v.' },
        { word: 'achieve', translation: '实现', word_type: 'v.' },
        { word: 'adapt', translation: '适应', word_type: 'v.' },
        { word: 'adequate', translation: '足够的', word_type: 'adj.' }
    ];
    masteredWords = [];
    totalWords = reviewWords.length;
    saveToLocal();
    updateStats();
    showNextWord();
}

function restartLearning() {
    // 将所有已牢记的单词移回记忆区
    reviewWords = [...masteredWords, ...reviewWords];
    masteredWords = [];
    lastWord = null;
    
    // 更新统计和UI
    updateStats();
    updateLastWord();
    saveToLocal();
    saveDataBackground();
    
    // 显示下一个单词
    showNextWord();
}

function updateStats() {
    const progressDisplay = document.getElementById('progress-display');
    progressDisplay.textContent = masteredWords.length + '/' + totalWords;
}

function updateLastWord() {
    const section = document.getElementById('last-word-section');
    if (lastWord) {
        section.classList.remove('hidden');
        document.getElementById('last-word-english').textContent = lastWord.word;
        document.getElementById('last-word-type').textContent = lastWord.word_type || '';
        document.getElementById('last-word-chinese-text').textContent = lastWord.translation;
    } else {
        section.classList.add('hidden');
    }
}

function showNextWord() {
    const quizCard = document.getElementById('quiz-card');
    const emptyState = document.getElementById('empty-state');
    
    if (reviewWords.length === 0) {
        quizCard.style.display = 'none';
        emptyState.classList.remove('hidden');
        document.getElementById('final-mastered-count').textContent = masteredWords.length;
        return;
    }
    
    quizCard.style.display = 'flex';
    emptyState.classList.add('hidden');
    
    hasWrongSelection = false;
    
    vibrate(20);  // 新单词：20ms 轻微震动
    
    currentWord = reviewWords[0];
    generateOptions();
    
    const wordElement = document.getElementById('current-word');
    wordElement.textContent = currentWord.word;
    wordElement.classList.remove('placeholder');
    
    const wordTypeElement = document.getElementById('current-word-type');
    wordTypeElement.textContent = currentWord.word_type || '';
    wordTypeElement.classList.remove('placeholder');
    
    const optionButtons = ['option-0', 'option-1', 'option-2', 'option-3'];
    optionButtons.forEach((id, index) => {
        const btn = document.getElementById(id);
        btn.blur();
        btn.textContent = currentOptions[index];
        btn.className = 'option-btn';
        btn.disabled = false;
        btn.style.outline = '';
        btn.style.borderColor = '';
        btn.style.backgroundColor = '';
        btn.style.color = '';
    });
    
    isAnimating = false;
}

function generateOptions() {
    const allTranslations = [];
    
    reviewWords.forEach(word => {
        if (word.translation && !allTranslations.includes(word.translation)) {
            allTranslations.push(word.translation);
        }
    });
    
    masteredWords.forEach(word => {
        if (word.translation && !allTranslations.includes(word.translation)) {
            allTranslations.push(word.translation);
        }
    });
    
    console.log('generateOptions:', { allTranslationsCount: allTranslations.length, currentWord: currentWord?.word });
    
    const correctTranslation = currentWord.translation;
    const wrongTranslations = allTranslations.filter(t => t !== correctTranslation);
    
    console.log('Options:', { correctTranslation, wrongTranslationsCount: wrongTranslations.length });
    
    const shuffledWrong = wrongTranslations.sort(() => Math.random() - 0.5);
    const selectedWrong = shuffledWrong.slice(0, 3);
    
    currentOptions = [...selectedWrong, correctTranslation];
    
    // 如果选项不足4个，复制一些选项来凑够4个
    while (currentOptions.length < 4 && allTranslations.length > 0) {
        const randomTranslation = allTranslations[Math.floor(Math.random() * allTranslations.length)];
        if (!currentOptions.includes(randomTranslation)) {
            currentOptions.push(randomTranslation);
        }
    }
    
    for (let i = currentOptions.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [currentOptions[i], currentOptions[j]] = [currentOptions[j], currentOptions[i]];
    }
    
    correctAnswerIndex = currentOptions.indexOf(correctTranslation);
    console.log('Final options:', { currentOptions, correctAnswerIndex });
}

function selectOption(index) {
    if (isAnimating) return;
    
    const optionButtons = ['option-0', 'option-1', 'option-2', 'option-3'];
    const selectedBtn = document.getElementById(optionButtons[index]);
    
    if (selectedBtn.classList.contains('incorrect')) {
        return;
    }
    
    console.log('selectOption called:', { index, correctAnswerIndex, reviewWordsLength: reviewWords.length });
    
    if (index === correctAnswerIndex) {
        isAnimating = true;
        playCorrectSound();  // 答对：播放上升音阶音效
        
        // 立即添加正确样式，颜色立刻变化
        optionButtons.forEach((id, i) => {
            const btn = document.getElementById(id);
            btn.disabled = true;
            if (i === correctAnswerIndex) {
                btn.classList.add('correct');
            }
        });
        
        // 记录状态（同步完成）
        lastWord = currentWord;
        
        if (hasWrongSelection) {
            const word = reviewWords.shift();
            reviewWords.push(word);
        } else {
            masteredWords.unshift(reviewWords.shift());
            // 第一次答对，立即播放礼花效果
            showConfetti();
        }
        
        console.log('After shift:', { reviewWordsLength: reviewWords.length, masteredWordsLength: masteredWords.length });
        
        // 600ms 后统一渲染（绿色持续显示这段时间）
        setTimeout(() => {
            console.log('showNextWord called');
            updateLastWord();   // 更新上一个单词显示
            updateStats();      // 更新进度
            showNextWord();     // 显示下一个单词
            saveToLocal();      // 保存到本地
            saveDataBackground(); // 异步保存到云端
        }, 600);
    } else {
        vibrate(40);  // 答错：40ms 震动警示
        hasWrongSelection = true;
        selectedBtn.classList.add('incorrect');
        selectedBtn.disabled = true;
    }
}

function saveDataBackground() {
    fetch('/api/vocabulary-progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            userId,
            vocabularyId,
            reviewWords,
            masteredWords,
            lastWord
        })
    }).then(res => {
        if (!res.ok) {
            console.error('云端保存失败:', res.status);
        }
    }).catch(err => {
        console.error('云端保存失败:', err);
    });
}

function toggleSettings() {
    const modal = document.getElementById('settings-modal');
    if (modal.classList.contains('show')) {
        modal.classList.remove('show');
    } else {
        document.getElementById('user-id-input').value = userId;
        const modalSelect = document.getElementById('vocabulary-select-modal');
        if (modalSelect && vocabularies.length > 0) {
            modalSelect.innerHTML = vocabularies.map(v =>
                '<option value="' + v.id + '">' + v.display_name + '(' + (v.word_count || 0) + ')</option>'
            ).join('');
            modalSelect.value = vocabularyId;
        }
        modal.classList.add('show');
    }
}

function closeModalOnOverlay(event) {
    if (event.target.id === 'settings-modal') {
        toggleSettings();
    }
}

// 显示加载动画（灰色框嵌套样式）
function showLoadingAnimation() {
    const quizCard = document.getElementById('quiz-card');
    const emptyState = document.getElementById('empty-state');
    const wordElement = document.getElementById('current-word');
    const wordTypeElement = document.getElementById('current-word-type');
    const optionButtons = ['option-0', 'option-1', 'option-2', 'option-3'];
    const lastWordSection = document.getElementById('last-word-section');
    
    // 确保 quizCard 显示，emptyState 隐藏
    quizCard.style.display = 'flex';
    emptyState.classList.add('hidden');
    
    // 隐藏上一个单词区域
    lastWordSection.classList.add('hidden');
    
    // 添加 placeholder 类显示加载动画
    wordElement.classList.add('placeholder');
    wordElement.textContent = '';
    wordTypeElement.classList.add('placeholder');
    wordTypeElement.textContent = '';
    
    optionButtons.forEach((id) => {
        const btn = document.getElementById(id);
        btn.classList.add('placeholder');
        btn.textContent = '';
        btn.disabled = true;
    });
}

async function saveSettings() {
    const newUserId = document.getElementById('user-id-input').value.trim();
    const newVocabId = document.getElementById('vocabulary-select-modal').value;

    let changed = false;

    if (newUserId && newUserId !== userId) {
        userId = newUserId;
        localStorage.setItem('userId', userId);
        changed = true;
    }

    if (newVocabId !== vocabularyId) {
        vocabularyId = newVocabId;
        localStorage.setItem('vocabularyId', vocabularyId);
        changed = true;
    }

    toggleSettings();

    if (changed) {
        // 直接刷新页面，用新的词汇表ID和用户ID请求新数据
        window.location.reload();
    }
}

// 清除本地缓存（调试用）
function clearLocalCache() {
    localStorage.removeItem(getLocalProgressKey());
    localStorage.removeItem(getLocalDataKey());
    localStorage.removeItem('vocabularies');
    console.log('本地缓存已清除');
}

document.addEventListener('keydown', function(event) {
    if (isAnimating) return;
    
    if (event.key === '1' || event.key === 'a' || event.key === 'A' || event.key === 'j' || event.key === 'J') {
        selectOption(0);
    } else if (event.key === '2' || event.key === 'b' || event.key === 'B' || event.key === 'k' || event.key === 'K') {
        selectOption(1);
    } else if (event.key === '3' || event.key === 'c' || event.key === 'C' || event.key === 'l' || event.key === 'L') {
        selectOption(2);
    } else if (event.key === '4' || event.key === 'd' || event.key === 'D' || event.key === ';') {
        selectOption(3);
    }
});

function showConfetti() {
    const confettiEl = document.getElementById('confetti-effect');
    if (confettiEl) {
        confettiEl.classList.remove('show');
        setTimeout(() => {
            confettiEl.classList.add('show');
        }, 50);
        
        setTimeout(() => {
            confettiEl.classList.remove('show');
        }, 1000);
    }
}