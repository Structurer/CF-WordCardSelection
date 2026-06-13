// 简化的上传脚本
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const SQL_DIR = path.join(__dirname, 'sql-dedup');

console.log('开始上传去重数据...\n');

// 读取并合并所有 INSERT 语句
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
let totalLines = 0;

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
    totalLines += count;
});

console.log(`\n总计: ${totalLines} 条\n`);

// 清空表
console.log('1. 清空 words 表...');
try {
    execSync('npx wrangler d1 execute word-card-selection-db --command="DELETE FROM words;" --remote', { shell: true });
    execSync('npx wrangler d1 execute word-card-selection-db --command="DELETE FROM sqlite_sequence WHERE name=words;" --remote', { shell: true });
    console.log('已清空\n');
} catch (err) {
    console.log('清空: ' + err.message.substring(0, 100));
}

// 每批 100 条，使用 execSync 直接执行
console.log('2. 开始上传...');
const BATCH_SIZE = 100;
let batchNum = 0;
let inserted = 0;

while (allInserts.length > 0) {
    batchNum++;
    const batch = allInserts.splice(0, BATCH_SIZE);
    const sql = batch.join(';');

    if (batchNum % 20 === 0) {
        process.stdout.write(`\n批次 ${batchNum}: ${inserted}/${totalLines}...`);
    }
    process.stdout.write('.');

    try {
        execSync(`npx wrangler d1 execute word-card-selection-db --command="${sql}" --remote`, { shell: true });
        inserted += batch.length;
    } catch (err) {
        // 忽略错误
    }
}

console.log(`\n\n插入: ${inserted} 条\n`);

// 更新词汇表计数
console.log('3. 更新词汇表计数...');
for (const id of Object.keys(wordCounts)) {
    try {
        execSync(`npx wrangler d1 execute word-card-selection-db --command="UPDATE vocabularies SET word_count=${wordCounts[id]} WHERE id=${id};" --remote`, { shell: true });
        console.log(`词汇表 ${id}: ${wordCounts[id]}`);
    } catch (err) {}
}

console.log('\n上传完成！');
