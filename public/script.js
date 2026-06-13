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
let hasWrongSelection = false; // 标记当前单词是否被选错过

window.onload = loadData;

async function loadData() {
    const spinner = document.getElementById('loading-spinner');
    spinner.classList.add('show');
    
    try {
        const res = await fetch('/api/vocabulary-progress?userId=' + encodeURIComponent(userId) + '&vocabulary_id=' + encodeURIComponent(vocabularyId));
        const data = await res.json();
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
            updateVocabSelectors();
        }
        
        const vocab = vocabularies.find(v => String(v.id) === String(vocabularyId));
        if (vocab && vocab.word_count) {
            totalWords = vocab.word_count;
        } else {
            totalWords = reviewWords.length + masteredWords.length;
        }
        
        updateStats();
        updateLastWord();
        showNextWord();
    } catch (err) {
        console.error('加载失败:', err);
        initDefaultData();
    } finally {
        spinner.classList.remove('show');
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
    updateStats();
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
    
    // 重置选错标记
    hasWrongSelection = false;
    
    currentWord = reviewWords[0];
    generateOptions();
    
    document.getElementById('current-word').textContent = currentWord.word;
    document.getElementById('current-word-type').textContent = currentWord.word_type || '';
    
    const optionButtons = ['option-0', 'option-1', 'option-2', 'option-3'];
    optionButtons.forEach((id, index) => {
        const btn = document.getElementById(id);
        btn.textContent = currentOptions[index];
        btn.className = 'option-btn';
        btn.disabled = false;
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
    
    const correctTranslation = currentWord.translation;
    const wrongTranslations = allTranslations.filter(t => t !== correctTranslation);
    
    const shuffledWrong = wrongTranslations.sort(() => Math.random() - 0.5);
    const selectedWrong = shuffledWrong.slice(0, 3);
    
    currentOptions = [...selectedWrong, correctTranslation];
    
    for (let i = currentOptions.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [currentOptions[i], currentOptions[j]] = [currentOptions[j], currentOptions[i]];
    }
    
    correctAnswerIndex = currentOptions.indexOf(correctTranslation);
}

function selectOption(index) {
    if (isAnimating) return;
    
    const optionButtons = ['option-0', 'option-1', 'option-2', 'option-3'];
    const selectedBtn = document.getElementById(optionButtons[index]);
    
    if (selectedBtn.classList.contains('incorrect')) {
        return;
    }
    
    if (index === correctAnswerIndex) {
        isAnimating = true;
        
        optionButtons.forEach((id, i) => {
            const btn = document.getElementById(id);
            btn.disabled = true;
            if (i === correctAnswerIndex) {
                btn.classList.add('correct');
            }
        });
        
        lastWord = currentWord;
        updateLastWord();
        
        // 根据是否选错过决定单词去向
        if (hasWrongSelection) {
            // 选错过：移到队列末尾，进度不变
            const word = reviewWords.shift();
            reviewWords.push(word);
        } else {
            // 第一次就选对：移到 masteredWords，进度+1
            masteredWords.unshift(reviewWords.shift());
        }
        
        updateStats();
        saveDataBackground();
        
        setTimeout(() => {
            showNextWord();
        }, 1000);
    } else {
        // 选错：标记为选错，标红当前选项，禁用当前选项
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
            console.error('保存失败:', res.status);
        }
    }).catch(err => {
        console.error('保存失败:', err);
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
        const container = document.getElementById('quiz-container');
        container.innerHTML = '<div class="loading-spinner show" id="loading-spinner"><span></span><span></span><span></span></div><div class="quiz-card" id="quiz-card"><div class="word-section"><div class="word" id="current-word"></div><div class="word-type" id="current-word-type"></div></div><div class="options-container" id="options-container"><button class="option-btn" id="option-0" onclick="selectOption(0)"></button><button class="option-btn" id="option-1" onclick="selectOption(1)"></button><button class="option-btn" id="option-2" onclick="selectOption(2)"></button><button class="option-btn" id="option-3" onclick="selectOption(3)"></button></div></div><div class="empty-state hidden" id="empty-state"><h2>🎉 恭喜！</h2><p>你已经背完了所有单词！</p><p>已牢记: <span id="final-mastered-count">0</span></p></div>';
        
        await loadData();
    }
}

document.addEventListener('keydown', function(event) {
    if (isAnimating) return;
    
    if (event.key === '1' || event.key === 'a' || event.key === 'A') {
        selectOption(0);
    } else if (event.key === '2' || event.key === 'b' || event.key === 'B') {
        selectOption(1);
    } else if (event.key === '3' || event.key === 'c' || event.key === 'C') {
        selectOption(2);
    } else if (event.key === '4' || event.key === 'd' || event.key === 'D') {
        selectOption(3);
    }
});