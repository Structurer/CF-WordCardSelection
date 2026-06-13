// 直接使用 cmd 命令格式
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const SQL_DIR = path.join(__dirname, 'sql-dedup');

console.log('开始上传去重数据...\n');

// 使用 cmd.exe 执行命令
function runCommand(cmd) {
    try {
        // 使用 cmd /c 来执行命令
        execSync(`cmd /c "${cmd}"`, { stdio: 'pipe', timeout: 60000 });
        return true;
    } catch (err) {
        return false;
    }
}

// 清空表
console.log('1. 清空 words 表...');
runCommand('npx wrangler d1 execute word-card-selection-db --command="DELETE FROM words;" --remote');
runCommand('npx wrangler d1 execute word-card-selection-db --command="DELETE FROM sqlite_sequence WHERE name=\'words\';" --remote');
console.log('已清空\n');

// 收集 INSERT 语句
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

console.log(`\n总计: ${allInserts.length} 条\n`);

// 每批 100 条
const BATCH_SIZE = 100;
let batchNum = 0;
let successCount = 0;

console.log('2. 开始上传...');

while (allInserts.length > 0) {
    batchNum++;
    const batch = allInserts.splice(0, BATCH_SIZE);
    const sql = batch.join('; ');

    if (batchNum % 50 === 0) {
        process.stdout.write(`\n批次 ${batchNum}: `);
    }
    process.stdout.write('.');

    const cmd = `npx wrangler d1 execute word-card-selection-db --command="${sql}" --remote`;
    const result = runCommand(cmd);
    if (result) {
        successCount += batch.length;
    }
}

console.log(`\n\n成功插入: ${successCount}/${successCount + allInserts.length} 条\n`);

// 更新词汇表计数
console.log('3. 更新词汇表计数...');
Object.keys(wordCounts).forEach(id => {
    const cmd = `npx wrangler d1 execute word-card-selection-db --command="UPDATE vocabularies SET word_count = ${wordCounts[id]} WHERE id = ${id};" --remote`;
    runCommand(cmd);
    console.log(`词汇表 ${id}: ${wordCounts[id]}`);
});

console.log('\n上传完成！');
