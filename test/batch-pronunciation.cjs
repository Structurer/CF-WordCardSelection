/**
 * 批量获取并下载单词发音脚本
 * 下载发音文件到本地目录
 */

const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');

// 配置
const VOCABULARY_DIR = path.join(__dirname, '..', 'vocabulary-data');
const OUTPUT_DIR = path.join(__dirname, '..', 'pronunciation-data');
const AUDIO_DIR = path.join(__dirname, '..', 'pronunciation-data', 'audio');
const API_BASE = 'api.dictionaryapi.dev';
const API_PATH = '/api/v2/entries/en/';
const DELAY_MS = 300; // API 请求间隔

// 创建输出目录
[OUTPUT_DIR, AUDIO_DIR].forEach(dir => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
});

// 进度文件路径
const PROGRESS_FILE = path.join(OUTPUT_DIR, 'progress.json');

// 初始化进度
const progress = {
  startTime: Date.now(),
  currentVocabulary: '',
  currentWord: '',
  currentIndex: 0,
  totalWords: 0,
  found: 0,
  notFound: 0,
  failed: 0,
  downloaded: 0,
  vocabularies: []
};

// 获取所有词汇表目录
const vocabDirs = fs.readdirSync(VOCABULARY_DIR)
  .filter(dir => fs.statSync(path.join(VOCABULARY_DIR, dir)).isDirectory());

console.log(`发现 ${vocabDirs.length} 个词汇表:`, vocabDirs);
console.log('开始批量获取发音...\n');

// 异步延迟函数
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// 更新进度文件
function updateProgress() {
  fs.writeFileSync(PROGRESS_FILE, JSON.stringify(progress, null, 2), 'utf8');
}

// 下载单个音频文件
function downloadAudio(url, filePath) {
  return new Promise((resolve, reject) => {
    const file = fs.createWriteStream(filePath);
    const protocol = url.startsWith('https') ? https : http;
    
    const req = protocol.get(url, (response) => {
      if (response.statusCode === 200) {
        response.pipe(file);
        file.on('finish', () => {
          file.close();
          resolve(true);
        });
      } else {
        file.close();
        fs.unlink(filePath, () => {}); // 删除无效文件
        resolve(false);
      }
    });

    req.on('error', (e) => {
      file.close();
      fs.unlink(filePath, () => {});
      resolve(false);
    });

    req.setTimeout(15000, () => {
      req.destroy();
      file.close();
      fs.unlink(filePath, () => {});
      resolve(false);
    });
  });
}

// 查询单个单词的发音
function fetchPronunciation(word) {
  return new Promise((resolve, reject) => {
    const encodedWord = encodeURIComponent(word);
    const options = {
      hostname: API_BASE,
      path: API_PATH + encodedWord,
      method: 'GET',
      headers: {
        'User-Agent': 'WordCardSelection/1.0 (Educational Purpose)'
      }
    };

    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          const json = JSON.parse(data);
          if (json.title === 'No Definitions Found') {
            resolve({
              word,
              found: false,
              phonetic: null,
              usAudio: null,
              ukAudio: null,
              audio: null
            });
            return;
          }

          const entry = json[0];
          const phonetics = entry.phonetics || [];
          
          const usAudio = phonetics.find(p => 
            p.audio && (p.sourceUrl?.includes('us') || p.text?.includes('US') || p.audio.includes('-us'))
          );
          const ukAudio = phonetics.find(p => 
            p.audio && (p.sourceUrl?.includes('uk') || p.text?.includes('UK') || p.audio.includes('-uk'))
          );
          const defaultAudio = phonetics.find(p => p.audio);

          resolve({
            word,
            found: true,
            phonetic: entry.phonetic || (phonetics[0]?.text) || null,
            usAudio: usAudio?.audio || null,
            ukAudio: ukAudio?.audio || null,
            audio: usAudio?.audio || ukAudio?.audio || defaultAudio?.audio || null
          });
        } catch (e) {
          reject(new Error(`解析失败: ${word} - ${e.message}`));
        }
      });
    });

    req.on('error', (e) => {
      reject(new Error(`请求失败: ${word} - ${e.message}`));
    });

    req.setTimeout(10000, () => {
      req.destroy();
      reject(new Error(`请求超时: ${word}`));
    });

    req.end();
  });
}

// 处理单个词汇表
async function processVocabulary(vocabDir) {
  const vocabPath = path.join(VOCABULARY_DIR, vocabDir, 'Vocabulary.json');
  const vocabName = vocabDir.replace('_Vocabulary', '');
  
  if (!fs.existsSync(vocabPath)) {
    console.log(`⚠️ 跳过 ${vocabName}: 找不到 Vocabulary.json`);
    return;
  }

  console.log(`\n📚 处理词汇表: ${vocabName}`);
  
  // 创建该词汇表的音频目录
  const vocabAudioDir = path.join(AUDIO_DIR, vocabName);
  if (!fs.existsSync(vocabAudioDir)) {
    fs.mkdirSync(vocabAudioDir, { recursive: true });
  }
  
  let words;
  try {
    const data = JSON.parse(fs.readFileSync(vocabPath, 'utf8'));
    words = Array.isArray(data) ? data : (data.words || []);
    console.log(`   共 ${words.length} 个单词`);
  } catch (e) {
    console.error(`❌ 读取失败 ${vocabName}: ${e.message}`);
    return;
  }

  // 初始化词汇表结果文件
  const outputFile = path.join(OUTPUT_DIR, `${vocabName}.json`);
  const results = {
    vocabulary: vocabName,
    total: words.length,
    processed: 0,
    found: 0,
    notFound: 0,
    failed: 0,
    downloaded: 0,
    words: []
  };
  
  // 写入初始结构
  fs.writeFileSync(outputFile, JSON.stringify(results, null, 2), 'utf8');

  // 更新进度
  progress.currentVocabulary = vocabName;
  progress.totalWords = words.length;
  progress.currentIndex = 0;
  progress.found = 0;
  progress.notFound = 0;
  progress.failed = 0;
  progress.downloaded = 0;
  progress.vocabularies.push({
    name: vocabName,
    total: words.length,
    processed: 0,
    found: 0,
    notFound: 0,
    failed: 0,
    downloaded: 0,
    status: 'processing'
  });
  updateProgress();

  // 逐个查询并下载
  for (let i = 0; i < words.length; i++) {
    const wordObj = words[i];
    const word = typeof wordObj === 'string' ? wordObj : (wordObj.word || wordObj.en || wordObj.english);
    
    if (!word) {
      results.processed++;
      continue;
    }

    progress.currentWord = word;
    progress.currentIndex = i + 1;

    try {
      const pronunciation = await fetchPronunciation(word);
      
      let audioFilePath = null;
      
      // 如果找到了发音URL，下载音频文件
      if (pronunciation.audio) {
        // 从URL中提取文件名
        const audioFileName = pronunciation.audio.split('/').pop();
        audioFilePath = path.join(vocabAudioDir, audioFileName);
        
        // 检查文件是否已存在
        if (!fs.existsSync(audioFilePath)) {
          const downloaded = await downloadAudio(pronunciation.audio, audioFilePath);
          if (downloaded) {
            pronunciation.downloaded = true;
            pronunciation.localPath = `audio/${vocabName}/${audioFileName}`;
            progress.downloaded++;
            results.downloaded++;
          } else {
            pronunciation.downloaded = false;
            pronunciation.localPath = null;
          }
        } else {
          // 文件已存在
          pronunciation.downloaded = true;
          pronunciation.localPath = `audio/${vocabName}/${audioFileName}`;
          progress.downloaded++;
          results.downloaded++;
          console.log(`   📁 已存在: ${word} -> ${audioFileName}`);
        }
      }
      
      results.words.push(pronunciation);
      results.processed++;
      
      if (pronunciation.found) {
        results.found++;
        progress.found++;
      } else {
        results.notFound++;
        progress.notFound++;
      }
      
      // 实时写入结果文件（每20个词写一次，避免频繁IO）
      if ((i + 1) % 20 === 0 || i === words.length - 1) {
        fs.writeFileSync(outputFile, JSON.stringify(results, null, 2), 'utf8');
      }
      
      // 更新进度文件
      const vocabProgress = progress.vocabularies.find(v => v.name === vocabName);
      if (vocabProgress) {
        vocabProgress.processed = results.processed;
        vocabProgress.found = results.found;
        vocabProgress.notFound = results.notFound;
        vocabProgress.failed = results.failed;
        vocabProgress.downloaded = results.downloaded;
      }
      updateProgress();
      
      // 显示进度
      if ((i + 1) % 20 === 0 || i === words.length - 1) {
        const pct = ((i + 1) / words.length * 100).toFixed(1);
        console.log(`   [${i + 1}/${words.length}] ${pct}% | ✅ ${results.found} | 🔊 ${results.downloaded}`);
      }
      
      if (i < words.length - 1) {
        await sleep(DELAY_MS);
      }
      
    } catch (e) {
      console.error(`   ❌ 错误: ${word} - ${e.message}`);
      results.words.push({
        word,
        found: false,
        phonetic: null,
        usAudio: null,
        ukAudio: null,
        audio: null,
        downloaded: false,
        localPath: null,
        error: e.message
      });
      results.failed++;
      results.processed++;
      progress.failed++;
      
      fs.writeFileSync(outputFile, JSON.stringify(results, null, 2), 'utf8');
      
      const vocabProgress = progress.vocabularies.find(v => v.name === vocabName);
      if (vocabProgress) {
        vocabProgress.processed = results.processed;
        vocabProgress.found = results.found;
        vocabProgress.notFound = results.notFound;
        vocabProgress.failed = results.failed;
      }
      updateProgress();
      
      await sleep(DELAY_MS * 2);
    }
  }

  // 标记完成
  const vocabProgress = progress.vocabularies.find(v => v.name === vocabName);
  if (vocabProgress) {
    vocabProgress.status = 'completed';
  }
  updateProgress();
  
  // 最终保存
  fs.writeFileSync(outputFile, JSON.stringify(results, null, 2), 'utf8');
  
  console.log(`\n   ✅ 已保存: ${outputFile}`);
  console.log(`   📊 统计: 总计 ${results.total} | 找到发音 ${results.found} | 下载成功 ${results.downloaded} | 未找到 ${results.notFound}`);
}

// 主函数
async function main() {
  console.log('============================================');
  console.log('  批量获取并下载单词发音');
  console.log('  API: dictionaryapi.dev');
  console.log('  输出目录:', OUTPUT_DIR);
  console.log('  音频目录:', AUDIO_DIR);
  console.log('============================================\n');

  for (const vocabDir of vocabDirs) {
    await processVocabulary(vocabDir);
  }

  progress.currentVocabulary = '全部完成';
  progress.currentWord = '';
  updateProgress();

  const duration = ((Date.now() - progress.startTime) / 1000 / 60).toFixed(1);
  console.log('\n============================================');
  console.log(`  全部完成! 耗时: ${duration} 分钟`);
  console.log(`  音频保存在: ${AUDIO_DIR}`);
  console.log('============================================');
}

main().catch(e => {
  console.error('程序错误:', e);
  process.exit(1);
});