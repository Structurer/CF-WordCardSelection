const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const vocabularies = [
  { id: 1, name: 'CET4', displayName: '大学英语四级', dir: 'CET4_Vocabulary' },
  { id: 2, name: 'CET6', displayName: '大学英语六级', dir: 'CET6_Vocabulary' },
  { id: 3, name: 'SAT', displayName: 'SAT', dir: 'SAT_Vocabulary' },
  { id: 4, name: 'TOEFL', displayName: '托福', dir: 'TOEFL_Vocabulary' },
  { id: 5, name: '初中', displayName: '初中词汇', dir: '初中_Vocabulary' },
  { id: 6, name: '高中', displayName: '高中词汇', dir: '高中_Vocabulary' },
  { id: 7, name: '考研', displayName: '考研词汇', dir: '考研_Vocabulary' }
];

console.log('=== 从 JSON 导入词汇数据 ===\n');

// 1. 清空数据库
console.log('1. 清空数据库...');
try {
  execSync('npx wrangler d1 execute word-vocabulary-db --command="DELETE FROM kv_storage; DELETE FROM words; DELETE FROM vocabularies;" --remote', {
    cwd: __dirname,
    stdio: 'pipe'
  });
  console.log('   ✓ 数据库已清空\n');
} catch (e) {
  console.log('   ⚠ 清空数据库时可能出错，但继续...\n');
}

// 2. 初始化词汇表
console.log('2. 初始化词汇表...');
const vocabValues = vocabularies.map(v => `(${v.id}, '${v.name}', '${v.displayName}')`).join(', ');
try {
  execSync(`npx wrangler d1 execute word-vocabulary-db --command="INSERT INTO vocabularies (id, name, display_name) VALUES ${vocabValues};" --remote`, {
    cwd: __dirname,
    stdio: 'pipe'
  });
  console.log('   ✓ 词汇表已初始化\n');
} catch (e) {
  console.log('   ⚠ 初始化词汇表时可能出错，但继续...\n');
}

// 3. 逐个导入词汇数据
for (const vocab of vocabularies) {
  console.log(`3. 导入 ${vocab.displayName}...`);
  
  const jsonPath = path.join(__dirname, 'vocabulary-data', vocab.dir, 'Vocabulary.json');
  if (!fs.existsSync(jsonPath)) {
    console.log(`   ✗ 文件不存在: ${jsonPath}\n`);
    continue;
  }

  try {
    const rawData = fs.readFileSync(jsonPath, 'utf8');
    const allWords = JSON.parse(rawData);

    console.log(`   读取到 ${allWords.length} 个单词`);

    // 去重：综合评分策略，保留短语多 + 翻译长的版本
    const wordMap = new Map();
    for (const word of allWords) {
      const firstTranslation = word.translations && word.translations[0];
      const translation = firstTranslation ? firstTranslation.translation : '';
      const phraseCount = word.phrases ? word.phrases.length : 0;
      
      // 综合评分：短语数量 * 10 + 翻译长度（短语更重要）
      const score = phraseCount * 10 + translation.length;
      
      const existing = wordMap.get(word.word);
      if (!existing) {
        // 第一次出现，直接添加
        wordMap.set(word.word, { word, score });
      } else {
        // 比较评分，保留更高的
        if (score > existing.score) {
          wordMap.set(word.word, { word, score });
        }
      }
    }

    const uniqueWords = Array.from(wordMap.values()).map(item => item.word);
    console.log(`   去重后: ${uniqueWords.length} 个单词`);

    // 构建 SQL
    const sqlLines = [];
    sqlLines.push(`DELETE FROM words WHERE vocabulary_id = ${vocab.id};`);
    
    for (const word of uniqueWords) {
      const firstTranslation = word.translations && word.translations[0];
      const translation = firstTranslation ? firstTranslation.translation : '';
      const wordType = firstTranslation ? firstTranslation.type : '';
      const phrasesJson = word.phrases ? JSON.stringify(word.phrases) : null;
      
      // 转义单引号
      const escapedWord = word.word.replace(/'/g, "''");
      const escapedTranslation = translation.replace(/'/g, "''");
      const escapedPhrases = phrasesJson ? phrasesJson.replace(/'/g, "''") : null;
      
      const sql = `INSERT INTO words (vocabulary_id, word, translation, word_type, phrases) VALUES (${vocab.id}, '${escapedWord}', '${escapedTranslation}', '${wordType}', ${escapedPhrases ? `'${escapedPhrases}'` : 'NULL'});`;
      sqlLines.push(sql);
    }
    
    // 更新单词计数
    sqlLines.push(`UPDATE vocabularies SET word_count = ${uniqueWords.length} WHERE id = ${vocab.id};`);

    // 写入临时 SQL 文件
    const tempSqlFile = path.join(__dirname, `temp_${vocab.id}.sql`);
    fs.writeFileSync(tempSqlFile, sqlLines.join('\n'), 'utf8');

    // 执行导入
    console.log(`   执行导入...`);
    execSync(`npx wrangler d1 execute word-vocabulary-db --file="${tempSqlFile}" --remote`, {
      cwd: __dirname,
      stdio: 'pipe'
    });

    // 删除临时文件
    fs.unlinkSync(tempSqlFile);
    
    console.log(`   ✓ ${vocab.displayName} 导入完成: ${uniqueWords.length} 个单词\n`);
    
  } catch (e) {
    console.log(`   ✗ 导入 ${vocab.displayName} 失败:`, e.message);
    if (e.stdout) console.log(e.stdout.toString());
    if (e.stderr) console.log(e.stderr.toString());
    console.log('');
  }
}

// 4. 验证结果
console.log('=== 验证导入结果 ===');
try {
  execSync('npx wrangler d1 execute word-vocabulary-db --command="SELECT v.id, v.name, v.display_name, COUNT(w.id) as word_count FROM vocabularies v LEFT JOIN words w ON v.id = w.vocabulary_id GROUP BY v.id, v.name, v.display_name ORDER BY v.id;" --remote', {
    cwd: __dirname,
    stdio: 'inherit'
  });
} catch (e) {
  console.log('验证时出错');
}

console.log('\n=== 导入完成 ===');
