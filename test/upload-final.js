// 重新上传去重数据 - 使用更兼容的方式
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const SQL_DIR = path.join(__dirname, 'sql-dedup');

console.log('开始重新上传去重数据到远程 D1...\n');

// 1. 清空表
console.log('1. 清空 words 表...');
spawnSync('npx', ['wrangler', 'd1', 'execute', 'word-card-selection-db', '--command=DELETE FROM words;', '--remote'], { stdio: 'inherit' });
spawnSync('npx', ['wrangler', 'd1', 'execute', 'word-card-selection-db', '--command=DELETE FROM sqlite_sequence WHERE name=\'words\';', '--remote'], { stdio: 'inherit' });
console.log('已清空\n');

// 2. 上传词汇表
const vocabularies = [
    { name: 'CET4_Vocabulary', display: 'CET4' },
    { name: 'CET6_Vocabulary', display: 'CET6' },
    { name: 'SAT_Vocabulary', display: 'SAT' },
    { name: 'TOEFL_Vocabulary', display: 'TOEFL' },
    { name: '初中_Vocabulary', display: '初中' },
    { name: '高中_Vocabulary', display: '高中' },
    { name: '考研_Vocabulary', display: '考研' }
];

vocabularies.forEach((vocab, index) => {
    const sqlFile = path.join(SQL_DIR, `insert-${vocab.name}.sql`);
    if (!fs.existsSync(sqlFile)) {
        console.log(`跳过 ${vocab.display}: 文件不存在`);
        return;
    }

    console.log(`2. 上传 ${vocab.display}...`);
    const content = fs.readFileSync(sqlFile, 'utf8');
    const statements = content.split(';').filter(s => s.trim().length > 10);

    let inserted = 0;
    statements.forEach(stmt => {
        const trimmed = stmt.trim();
        if (trimmed && !trimmed.startsWith('--') && !trimmed.toUpperCase().startsWith('UPDATE')) {
            try {
                const result = spawnSync('npx', [
                    'wrangler', 'd1', 'execute', 'word-card-selection-db',
                    `--command=${trimmed}`,
                    '--remote'
                ], { stdio: 'pipe', timeout: 30000 });

                if (result.status === 0) {
                    inserted++;
                }
            } catch (err) {
                // 忽略错误
            }
        }
    });
    console.log(`   ${vocab.display}: 已插入 ${inserted} 条\n`);
});

// 3. 更新词汇表计数
console.log('3. 更新词汇表计数...');
vocabularies.forEach((vocab, index) => {
    const sqlFile = path.join(SQL_DIR, `insert-${vocab.name}.sql`);
    if (fs.existsSync(sqlFile)) {
        const content = fs.readFileSync(sqlFile, 'utf8');
        const match = content.match(/UPDATE vocabularies SET word_count = (\d+)/);
        if (match) {
            const count = match[1];
            console.log(`   ${vocab.display}: 更新为 ${count}`);
            spawnSync('npx', [
                'wrangler', 'd1', 'execute', 'word-card-selection-db',
                `--command=UPDATE vocabularies SET word_count = ${count} WHERE id = ${index + 1};`,
                '--remote'
            ], { stdio: 'pipe' });
        }
    }
});

console.log('\n上传完成！');
