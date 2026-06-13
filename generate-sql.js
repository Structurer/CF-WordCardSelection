const fs = require('fs');
const path = require('path');

// 词汇表目录映射
const vocabDirs = {
  'CET4_Vocabulary': { id: 1, name: 'CET4', display_name: '大学英语四级' },
  'CET6_Vocabulary': { id: 2, name: 'CET6', display_name: '大学英语六级' },
  'SAT_Vocabulary': { id: 3, name: 'SAT', display_name: 'SAT' },
  'TOEFL_Vocabulary': { id: 4, name: 'TOEFL', display_name: '托福' },
  '初中_Vocabulary': { id: 5, name: '初中', display_name: '初中词汇' },
  '高中_Vocabulary': { id: 6, name: '高中', display_name: '高中词汇' },
  '考研_Vocabulary': { id: 7, name: '考研', display_name: '考研词汇' }
};

const vocabDataDir = path.join(__dirname, 'vocabulary-data');

// 生成词汇表插入语句
let vocabInserts = [];
let wordInserts = [];
let vocabUpdates = [];

// 先生成词汇表插入
Object.entries(vocabDirs).forEach(([dirName, vocabInfo]) => {
  vocabInserts.push(
    `INSERT OR IGNORE INTO vocabularies (id, name, display_name, word_count) VALUES (${vocabInfo.id}, '${vocabInfo.name}', '${vocabInfo.display_name}', 0);`
  );
});

// 读取每个词汇表的 JSON 文件并生成单独的 SQL 文件
Object.entries(vocabDirs).forEach(([dirName, vocabInfo]) => {
  const jsonPath = path.join(vocabDataDir, dirName, 'Vocabulary.json');
  
  if (fs.existsSync(jsonPath)) {
    try {
      const content = fs.readFileSync(jsonPath, 'utf-8');
      const words = JSON.parse(content);
      
      let count = 0;
      let vocabWordInserts = [];
      
      words.forEach(wordObj => {
        const word = wordObj.word;
        
        // 处理 translations 可能不存在的情况
        let translation = '';
        let wordType = '';
        
        if (wordObj.translations && wordObj.translations.length > 0) {
          translation = wordObj.translations[0].translation || '';
          wordType = wordObj.translations[0].type || '';
        }
        
        // 处理短语
        let phrases = [];
        if (wordObj.phrases && wordObj.phrases.length > 0) {
          // 只取前5个短语
          phrases = wordObj.phrases.slice(0, 5).map(p => ({
            phrase: p.phrase || '',
            translation: p.translation || ''
          }));
        }
        
        // 转义单引号
        const escapedWord = (word || '').replace(/'/g, "''");
        const escapedTranslation = (translation || '').replace(/'/g, "''");
        const escapedWordType = (wordType || '').replace(/'/g, "''");
        const escapedPhrases = JSON.stringify(phrases).replace(/'/g, "''");
        
        vocabWordInserts.push(
          `INSERT OR IGNORE INTO words (vocabulary_id, word, translation, word_type, phrases) VALUES (${vocabInfo.id}, '${escapedWord}', '${escapedTranslation}', '${escapedWordType}', '${escapedPhrases}');`
        );
        count++;
      });
      
      // 生成单独的 SQL 文件
      const sqlContent = `-- ${vocabInfo.display_name} 单词数据\n${vocabWordInserts.join('\n')}\n\n-- 更新词汇表单词数量\nUPDATE vocabularies SET word_count = ${count} WHERE id = ${vocabInfo.id};`;
      
      const sqlFileName = `insert-${vocabInfo.name.toLowerCase()}-words.sql`;
      fs.writeFileSync(path.join(__dirname, sqlFileName), sqlContent);
      
      wordInserts.push(...vocabWordInserts);
      vocabUpdates.push(`UPDATE vocabularies SET word_count = ${count} WHERE id = ${vocabInfo.id};`);
      
      console.log(`${vocabInfo.display_name}: ${count} 个单词 -> ${sqlFileName}`);
      
    } catch (err) {
      console.error(`读取 ${dirName} 失败:`, err.message);
    }
  } else {
    console.log(`${dirName} 目录不存在`);
  }
});

// 生成词汇表初始化 SQL
const vocabSqlContent = `-- 词汇表数据\n${vocabInserts.join('\n')}`;
fs.writeFileSync(path.join(__dirname, 'insert-vocabularies.sql'), vocabSqlContent);
console.log('\n词汇表初始化文件: insert-vocabularies.sql');

console.log(`\n总计: ${wordInserts.length} 个单词`);
console.log('\n导入顺序:');
console.log('1. npx wrangler d1 execute word-vocabulary-db --local --file=insert-vocabularies.sql');
console.log('2. npx wrangler d1 execute word-vocabulary-db --local --file=insert-cet4-words.sql');
console.log('3. npx wrangler d1 execute word-vocabulary-db --local --file=insert-cet6-words.sql');
console.log('4. npx wrangler d1 execute word-vocabulary-db --local --file=insert-sat-words.sql');
console.log('5. npx wrangler d1 execute word-vocabulary-db --local --file=insert-toefl-words.sql');
console.log('6. npx wrangler d1 execute word-vocabulary-db --local --file=insert-初中-words.sql');
console.log('7. npx wrangler d1 execute word-vocabulary-db --local --file=insert-高中-words.sql');
console.log('8. npx wrangler d1 execute word-vocabulary-db --local --file=insert-考研-words.sql');