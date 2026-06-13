// 分批上传去重后的数据到远程 D1
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');
const { promisify } = require('util');

const execPromise = promisify(exec);

const SQL_FILE = path.join(__dirname, 'sql-dedup', 'all-words-dedup.sql');
const BATCH_SIZE = 500; // 每批执行 500 条

async function runSql(sql) {
    // 转义引号
    const escaped = sql.replace(/"/g, '\\"');
    try {
        await execPromise(`npx wrangler d1 execute word-card-selection-db --command="${escaped}" --remote`, { timeout: 60000 });
    } catch (err) {
        // 忽略单条错误，继续执行
    }
}

async function uploadInBatches() {
    console.log('开始上传去重数据到远程 D1...\n');

    // 1. 清空表
    console.log('1. 清空 words 表...');
    await execPromise('npx wrangler d1 execute word-card-selection-db --command="DELETE FROM words;" --remote');
    await execPromise('npx wrangler d1 execute word-card-selection-db --command="DELETE FROM sqlite_sequence WHERE name=\'words\';" --remote');
    console.log('已清空\n');

    // 2. 读取 SQL 文件
    const content = fs.readFileSync(SQL_FILE, 'utf8');
    const statements = content.split(';').filter(s => {
        const trimmed = s.trim();
        return trimmed.length > 10 && !trimmed.startsWith('DELETE FROM words');
    });

    console.log(`共 ${statements.length} 条语句，开始分批上传...\n`);

    // 3. 分批执行
    let completed = 0;
    let batchNum = 0;

    while (completed < statements.length) {
        batchNum++;
        const batch = statements.slice(completed, completed + BATCH_SIZE);
        const batchSql = batch.join(';') + ';';

        process.stdout.write(`批次 ${batchNum}: ${completed + 1} - ${completed + batch.length}...`);

        // 逐条执行这批 SQL
        for (const stmt of batch) {
            const trimmed = stmt.trim();
            if (trimmed) {
                await runSql(trimmed);
            }
        }

        completed += batch.length;
        process.stdout.write(`完成 (${completed}/${statements.length})\n`);
    }

    console.log('\n数据上传完成！');
    console.log('正在验证数据...');

    // 验证
    try {
        const { stdout } = await execPromise('npx wrangler d1 execute word-card-selection-db --command="SELECT COUNT(*) as count FROM words;" --remote --json');
        const result = JSON.parse(stdout);
        console.log(`远程数据库单词数: ${result[0].count}`);
    } catch (err) {
        console.error('验证失败:', err.message);
    }
}

uploadInBatches().catch(console.error);
