// 调试版本
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const SQL_DIR = path.join(__dirname, 'sql-dedup');

// Windows 兼容的 execSync
function runWrangler(args) {
    try {
        const cmd = 'npx wrangler ' + args.join(' ');
        console.log(`执行: ${cmd.substring(0, 100)}...`);
        execSync(cmd, { stdio: 'pipe', shell: true, timeout: 60000 });
        return true;
    } catch (err) {
        console.log(`错误: ${err.message.substring(0, 200)}`);
        return false;
    }
}

// 读取第一批
const sqlFile = path.join(SQL_DIR, 'insert-CET4_Vocabulary.sql');
const content = fs.readFileSync(sqlFile, 'utf8');
const lines = content.split('\n');

let inserts = [];
lines.forEach(line => {
    const trimmed = line.trim();
    if (trimmed.startsWith('INSERT INTO words')) {
        inserts.push(trimmed);
    }
});

// 只测试第一批
console.log(`测试上传 ${Math.min(5, inserts.length)} 条...`);
const batch = inserts.slice(0, 5);
const sql = batch.join('; ');

console.log('SQL:', sql.substring(0, 200));

runWrangler([
    'd1', 'execute', 'word-card-selection-db',
    `--command=${sql}`,
    '--remote'
]);
