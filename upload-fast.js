// 高效上传去重数据 - 使用 bulk insert
const fs = require('fs');
const path = require('path');
const { execSync, spawn } = require('child_process');

const SQL_FILE = path.join(__dirname, 'sql-dedup', 'all-words-dedup.sql');

console.log('开始上传去重数据到远程 D1...\n');

// 1. 清空表
console.log('1. 清空 words 表...');
try {
    execSync('npx wrangler d1 execute word-card-selection-db --command="DELETE FROM words;" --remote', { stdio: 'inherit' });
    execSync('npx wrangler d1 execute word-card-selection-db --command="DELETE FROM sqlite_sequence WHERE name=\'words\';" --remote', { stdio: 'inherit' });
    console.log('已清空\n');
} catch (err) {
    console.log('清空过程中可能有警告，继续...\n');
}

// 2. 读取 SQL
const content = fs.readFileSync(SQL_FILE, 'utf8');
const statements = content.split(';').filter(s => {
    const trimmed = s.trim();
    return trimmed.length > 10 && !trimmed.startsWith('DELETE FROM words');
});

console.log(`共 ${statements.length} 条语句\n`);

// 3. 使用 wrangler d1 execute --file 通过 stdin 传递
// 由于远程 D1 对单次请求大小有限制，我们需要分批
const BATCH_SIZE = 1000;
let completed = 0;
let batchNum = 0;

console.log('2. 开始上传数据...\n');

while (completed < statements.length) {
    batchNum++;
    const batch = statements.slice(completed, completed + BATCH_SIZE);
    const batchContent = batch.join(';') + ';';

    // 写入临时文件
    const tempFile = path.join(__dirname, `temp-batch-${batchNum}.sql`);
    fs.writeFileSync(tempFile, batchContent, 'utf8');

    process.stdout.write(`批次 ${batchNum}: ${completed + 1} - ${Math.min(completed + BATCH_SIZE, statements.length)} / ${statements.length}\n`);

    try {
        execSync(`type ${tempFile} | npx wrangler d1 execute word-card-selection-db --remote`, {
            stdio: 'pipe',
            timeout: 120000,
            shell: 'cmd.exe'
        });
    } catch (err) {
        // 即使出错也继续，因为有些 INSERT 可能成功
    }

    // 删除临时文件
    fs.unlinkSync(tempFile);

    completed += batch.length;
}

console.log('\n数据上传完成！');

// 3. 验证
console.log('\n验证数据...');
try {
    const output = execSync('npx wrangler d1 execute word-card-selection-db --command="SELECT COUNT(*) as count FROM words;" --remote --json', {
        encoding: 'utf8',
        shell: 'cmd.exe'
    });
    const result = JSON.parse(output);
    console.log(`远程数据库单词数: ${result[0].count}`);
} catch (err) {
    console.error('验证失败');
}
