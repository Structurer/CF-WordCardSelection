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

// 震动反馈
function vibrate(pattern) {
    if (navigator.vibrate) {
        navigator.vibrate(pattern);
    }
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
    
    // 先从云端获取词汇表列表（确保 word_count 是最新的）
    try {
        const vocabRes = await fetch('/api/vocabulary-progress?userId=' + encodeURIComponent(userId) + '&vocabulary_id=' + encodeURIComponent(vocabularyId));
        const vocabData = await vocabRes.json();
        
        if (vocabData.vocabularies) {
            vocabularies = vocabData.vocabularies;
            saveVocabulariesToLocal(vocabularies);
        }
    } catch (e) {
        // 如果云端获取失败，使用本地缓存的词汇表列表
        vocabularies = loadVocabulariesFromLocal() || [];
    }
    
    // 从本地读取进度
    const localProgress = loadFromLocal();
    
    if (localProgress) {
        // 检查词汇表单词数量是否匹配
        const vocab = vocabularies.find(v => String(v.id) === String(vocabularyId));
        const dbWordCount = vocab ? vocab.word_count : 0;
        const localWordCount = localProgress.totalWords || ((localProgress.reviewWords || []).length + (localProgress.masteredWords || []).length);
        
        // 如果数据库单词数与本地不一致，重新从云端获取单词列表
        if (dbWordCount > 0 && dbWordCount !== localWordCount) {
            await fetchFromCloud(spinner);
            return;
        }
        
        // 本地数据有效，直接使用
        reviewWords = localProgress.reviewWords || [];
        masteredWords = localProgress.masteredWords || [];
        lastWord = localProgress.lastWord || null;
        totalWords = localWordCount;
        
        updateVocabSelectors();
        updateStats();
        updateLastWord();
        showNextWord();
        spinner.classList.remove('show');
        return;
    }
    
    // 本地没有数据，从云端拉取
    await fetchFromCloud(spinner);
}

async function fetchFromCloud(spinner) {
    const quizCard = document.getElementById('quiz-card');
    const emptyState = document.getElementById('empty-state');
    
    try {
        const res = await fetch('/api/vocabulary-progress?userId=' + encodeURIComponent(userId) + '&vocabulary_id=' + encodeURIComponent(vocabularyId));
        const data = await res.json();
        
        if (data.error) {
            console.error('云端返回错误:', data.error);
            initDefaultData();
            return;
        }
        
        reviewWords = data.reviewWords || [];
        masteredWords = data.masteredWords || [];
        lastWord = data.lastWord || null;
        
        if (data.userId) {
            userId = data.userId;
        }
        if (data.vocabularyId) {
            vocabularyId = data.vocabularyId;
        }
        if (data.vocabularies) {
            vocabularies = data.vocabularies;
            saveVocabulariesToLocal(vocabularies);
            updateVocabSelectors();
        }
        
        const vocab = vocabularies.find(v => String(v.id) === String(vocabularyId));
        if (vocab && vocab.word_count) {
            totalWords = vocab.word_count;
        } else {
            totalWords = reviewWords.length + masteredWords.length;
        }
        
        saveToLocal();
        
        updateStats();
        updateLastWord();
        showNextWord();
    } catch (err) {
        console.error('加载失败:', err);
        // 即使失败也要尝试显示本地数据或默认数据
        if (reviewWords.length === 0 && masteredWords.length === 0) {
            initDefaultData();
        } else {
            // 有部分数据，显示它们
            updateStats();
            updateLastWord();
            showNextWord();
        }
    } finally {
        spinner.classList.remove('show');
        quizCard.style.display = 'flex';
        emptyState.classList.add('hidden');
    }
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