// 合并所有去重后的 SQL 文件并上传到远程 D1
const fs = require('fs');
const path = require('path');

async function uploadToRemote() {
    console.log('开始上传去重后的数据到远程数据库...\n');

    // 1. 清空 words 表
    console.log('1. 清空 words 表...');
    const { stdout: clearOut } = await runCommand('npx wrangler d1 execute word-card-selection-db --command="DELETE FROM words;" --remote');
    console.log('已清空 words 表\n');

    // 2. 重置 words 表的自增 ID
    console.log('2. 重置自增 ID...');
    await runCommand('npx wrangler d1 execute word-card-selection-db --command="DELETE FROM sqlite_sequence WHERE name=\'words\';" --remote');
    console.log('已重置\n');

    // 3. 获取所有去重后的 SQL 文件
    const sqlDir = path.join(__dirname, 'sql-dedup');
    const sqlFiles = fs.readdirSync(sqlDir).filter(f => f.endsWith('.sql') && f.includes('Vocabulary'));

    // 按顺序处理每个文件（确保 vocabulary_id 正确）
    for (const file of sqlFiles) {
        console.log(`3. 上传 ${file}...`);
        const sql = fs.readFileSync(path.join(sqlDir, file), 'utf8');

        // 分割 SQL 语句并逐条执行
        const statements = sql.split(';').filter(s => s.trim() && !s.trim().startsWith('--'));

        for (const statement of statements) {
            const trimmed = statement.trim();
            if (trimmed) {
                try {
                    await runCommand(`npx wrangler d1 execute word-card-selection-db --command="${trimmed.replace(/"/g, '\\"')}" --remote`);
                } catch (err) {
                    // 忽略错误，继续执行
                }
            }
        }
        console.log(`   完成 ${file}\n`);
    }

    console.log('数据上传完成！');
}

function runCommand(cmd) {
    return new Promise((resolve, reject) => {
        const { exec } = require('child_process');
        exec(cmd, { cwd: __dirname }, (error, stdout, stderr) => {
            if (error) {
                console.error(`命令执行失败: ${cmd}`);
                console.error(error.message);
                reject(error);
            } else {
                resolve({ stdout, stderr });
            }
        });
    });
}

uploadToRemote().catch(console.error);
