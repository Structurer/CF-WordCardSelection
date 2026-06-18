const fs = require('fs');
const path = require('path');

const vocabularies = [
    { name: 'CET4_Vocabulary', display_name: 'CET4 大学英语四级' },
    { name: 'CET6_Vocabulary', display_name: 'CET6 大学英语六级' },
    { name: 'SAT_Vocabulary', display_name: 'SAT' },
    { name: 'TOEFL_Vocabulary', display_name: 'TOEFL 托福' },
    { name: '初中_Vocabulary', display_name: '初中词汇' },
    { name: '高中_Vocabulary', display_name: '高中词汇' },
    { name: '考研_Vocabulary', display_name: '考研词汇' }
];

const outputDir = path.join(__dirname, 'sql-dedup');

if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
}

let totalDuplicates = 0;
let totalWordsAfterDedup = 0;

vocabularies.forEach((vocab, vocabIndex) => {
    const jsonPath = path.join(__dirname, 'vocabulary-data', vocab.name, 'Vocabulary.json');
    const data = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));

    // 去重：按 word 字段保留第一个
    const seen = new Map();
    const deduped = [];

    data.forEach(item => {
        const wordLower = item.word.toLowerCase();
        if (!seen.has(wordLower)) {
            seen.set(wordLower, true);
            deduped.push(item);
        } else {
            totalDuplicates++;
            console.log(`[${vocab.name}] 重复: ${item.word}`);
        }
    });

    const originalCount = data.length;
    const afterCount = deduped.length;
    totalWordsAfterDedup += afterCount;

    console.log(`\n${vocab.display_name}:`);
    console.log(`  原始: ${originalCount}, 去重后: ${afterCount}, 重复: ${originalCount - afterCount}`);

    // 生成 SQL
    let sql = `-- ${vocab.display_name} 词汇表\n`;
    sql += `-- 去重后共 ${afterCount} 个单词\n\n`;

    deduped.forEach((item, index) => {
        const translations = item.translations || [];
        const translation = translations.length > 0 ? translations[0].translation : '';
        const type = translations.length > 0 ? translations[0].type || '' : '';
        const phrases = JSON.stringify(item.phrases || []);

        const word = item.word.replace(/'/g, "''");
        const translationEsc = translation.replace(/'/g, "''");
        const typeEsc = type.replace(/'/g, "''");

        sql += `INSERT INTO words (vocabulary_id, word, translation, word_type, phrases) VALUES (${vocabIndex + 1}, '${word}', '${translationEsc}', '${typeEsc}', '${phrases}');\n`;
    });

    sql += `\nUPDATE vocabularies SET word_count = ${afterCount} WHERE id = ${vocabIndex + 1};\n`;

    const sqlFile = path.join(outputDir, `insert-${vocab.name}.sql`);
    fs.writeFileSync(sqlFile, sql, 'utf8');
    console.log(`  已生成: ${sqlFile}`);
});

console.log(`\n========================================`);
console.log(`总计: 去重 ${totalDuplicates} 个重复单词`);
console.log(`去重后总计: ${totalWordsAfterDedup} 个单词`);
console.log(`SQL 文件保存在: ${outputDir}`);
