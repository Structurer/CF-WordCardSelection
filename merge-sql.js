// 生成合并的 SQL 文件用于上传
const fs = require('fs');
const path = require('path');

const sqlDir = path.join(__dirname, 'sql-dedup');
const outputFile = path.join(__dirname, 'sql-dedup', 'all-words-dedup.sql');

// 清空 words 表
let mergedSql = 'DELETE FROM words;\nDELETE FROM sqlite_sequence WHERE name=\'words\';\n\n';

// 获取所有词汇表 SQL 文件（按顺序）
const vocabularies = [
    'CET4_Vocabulary', 'CET6_Vocabulary', 'SAT_Vocabulary',
    'TOEFL_Vocabulary', '初中_Vocabulary', '高中_Vocabulary', '考研_Vocabulary'
];

for (const vocab of vocabularies) {
    const filePath = path.join(sqlDir, `insert-${vocab}.sql`);
    if (fs.existsSync(filePath)) {
        let content = fs.readFileSync(filePath, 'utf8');
        // 移除注释和空行
        content = content.split('\n')
            .filter(line => !line.trim().startsWith('--'))
            .join('\n');
        mergedSql += content + '\n';
    }
}

fs.writeFileSync(outputFile, mergedSql, 'utf8');
console.log(`合并 SQL 已保存: ${outputFile}`);
console.log(`文件大小: ${(mergedSql.length / 1024 / 1024).toFixed(2)} MB`);

// 由于远程 D1 单次执行有大小限制，需要分批执行
// 将 SQL 按批次分割
const statements = mergedSql.split(';').filter(s => s.trim().length > 10);
console.log(`共 ${statements.length} 条 SQL 语句`);
