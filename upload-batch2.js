// 高效批量上传
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const SQL_DIR = path.join(__dirname, 'sql-dedup');

console.log('开始高效上传去重数据...\n');

// 清空表
console.log('1. 清空 words 表...');
spawnSync('npx', ['wrangler', 'd1', 'execute', 'word-card-selection-db', '--command=DELETE FROM words;', '--remote'], { stdio: 'inherit' });
spawnSync('npx', ['wrangler', 'd1', 'execute', 'word-card-selection-db', '--command=DELETE FROM sqlite_sequence WHERE name="words";', '--remote'], { stdio: 'inherit' });
console.log('已清空\n');

// 生成合并的 INSERT 语句
const vocabularies = [
    { name: 'CET4_Vocabulary', display: 'CET4', id: 1 },
    { name: 'CET6_Vocabulary', display: 'CET6', id: 2 },
    { name: 'SAT_Vocabulary', display: 'SAT', id: 3 },
    { name: 'TOEFL_Vocabulary', display: 'TOEFL', id: 4 },
    { name: '初中_Vocabulary', display: '初中', id: 5 },
    { name: '高中_Vocabulary', display: '高中', id: 6 },
    { name: '考研_Vocabulary', display: '考研', id: 7 }
];

let allInserts = [];
let wordCounts = {};

vocabularies.forEach((vocab) => {
    const sqlFile = path.join(SQL_DIR, `insert-${vocab.name}.sql`);
    if (!fs.existsSync(sqlFile)) return;

    const content = fs.readFileSync(sqlFile, 'utf8');
    const lines = content.split('\n');

    let count = 0;
    lines.forEach(line => {
        const trimmed = line.trim();
        if (trimmed.startsWith('INSERT INTO words')) {
            allInserts.push(trimmed);
            count++;
        } else if (trimmed.toUpperCase().startsWith('UPDATE VOCABULARIES')) {
            const match = trimmed.match(/word_count = (\d+)/);
            if (match) wordCounts[vocab.id] = parseInt(match[1]);
        }
    });
    console.log(`${vocab.display}: ${count} 条`);
});

console.log(`\n总计: ${allInserts.length} 条 INSERT\n`);

// 分批执行，每批 2000 条
const BATCH_SIZE = 2000;
let batchNum = 0;

console.log('2. 开始上传...');

while (allInserts.length > 0) {
    batchNum++;
    const batch = allInserts.splice(0, BATCH_SIZE);
    const sql = batch.join('; ') + ';';

    process.stdout.write(`批次 ${batchNum}: ${(batchNum - 1) * BATCH_SIZE + 1} - ${(batchNum - 1) * BATCH_SIZE + batch.length}... `);

    try {
        const result = spawnSync('npx', [
            'wrangler', 'd1', 'execute', 'word-card-selection-db',
            `--command=${sql}`,
            '--remote'
        ], { stdio: 'pipe', timeout: 120000 });

        if (result.status === 0) {
            console.log('成功');
        } else {
            console.log('失败 (可能部分成功)');
        }
    } catch (err) {
        console.log('超时/错误 (可能部分成功)');
    }
}

console.log('\n3. 更新词汇表计数...');
Object.keys(wordCounts).forEach(id => {
    console.log(`词汇表 ${id}: ${wordCounts[id]}`);
    spawnSync('npx', [
        'wrangler', 'd1', 'execute', 'word-card-selection-db',
        `--command=UPDATE vocabularies SET word_count = ${wordCounts[id]} WHERE id = ${id};`,
        '--remote'
    ], { stdio: 'pipe' });
});

console.log('\n上传完成！');

// 验证
console.log('\n验证...');
const output = spawnSync('npx', [
    'wrangler', 'd1', 'execute', 'word-card-selection-db',
    '--command=SELECT COUNT(*) as count FROM words;',
    '--remote'
], { encoding: 'utf8', timeout: 30000 });

console.log(output.stdout);
