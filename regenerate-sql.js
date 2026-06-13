// 重新生成干净的 SQL 文件
const fs = require('fs');
const path = require('path');

const vocabularies = [
    { name: 'CET4_Vocabulary', display: 'CET4', id: 1 },
    { name: 'CET6_Vocabulary', display: 'CET6', id: 2 },
    { name: 'SAT_Vocabulary', display: 'SAT', id: 3 },
    { name: 'TOEFL_Vocabulary', display: 'TOEFL', id: 4 },
    { name: '初中_Vocabulary', display: '初中', id: 5 },
    { name: '高中_Vocabulary', display: '高中', id: 6 },
    { name: '考研_Vocabulary', display: '考研', id: 7 }
];

const outputDir = path.join(__dirname, 'sql-clean');

if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
}

vocabularies.forEach((vocab) => {
    const jsonPath = path.join(__dirname, 'vocabulary-data', vocab.name, 'Vocabulary.json');
    const data = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));

    // 去重
    const seen = new Map();
    const deduped = [];

    data.forEach(item => {
        const wordLower = item.word.toLowerCase();
        if (!seen.has(wordLower)) {
            seen.set(wordLower, true);
            deduped.push(item);
        }
    });

    // 生成干净的 SQL（每条一行）
    let sql = '';
    deduped.forEach((item, index) => {
        const translations = item.translations || [];
        const translation = translations.length > 0 ? translations[0].translation : '';
        const type = translations.length > 0 ? translations[0].type || '' : '';
        const phrases = JSON.stringify(item.phrases || []).replace(/'/g, "''");

        const word = item.word.replace(/'/g, "''");
        const translationEsc = translation.replace(/'/g, "''");
        const typeEsc = type.replace(/'/g, "''");

        sql += `INSERT INTO words (vocabulary_id, word, translation, word_type, phrases) VALUES (${vocab.id}, '${word}', '${translationEsc}', '${typeEsc}', '${phrases}');\n`;
    });

    // 添加更新 word_count
    sql += `UPDATE vocabularies SET word_count = ${deduped.length} WHERE id = ${vocab.id};\n`;

    const sqlFile = path.join(outputDir, `${vocab.name}.sql`);
    fs.writeFileSync(sqlFile, sql, 'utf8');
    console.log(`${vocab.display}: ${deduped.length} 条 -> ${sqlFile}`);
});

console.log('\nSQL 文件已重新生成在 sql-clean 目录');
