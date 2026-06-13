// 简单直接的上传方式
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const SQL_DIR = path.join(__dirname, 'sql-dedup');

console.log('开始上传去重数据到远程 D1...\n');

// 读取并合并所有 SQL
const vocabularies = [
    { name: 'CET4_Vocabulary', display: 'CET4', id: 1 },
    { name: 'CET6_Vocabulary', display: 'CET6', id: 2 },
    { name: 'SAT_Vocabulary', display: 'SAT', id: 3 },
    { name: 'TOEFL_Vocabulary', display: 'TOEFL', id: 4 },
    { name: '初中_Vocabulary', display: '初中', id: 5 },
    { name: '高中_Vocabulary', display: '高中', id: 6 },
    { name: '考研_Vocabulary', display: '考研', id: 7 }
];

// 清空表
console.log('1. 清空 words 表...');
execSync('npx wrangler d1 execute word-card-selection-db --command="DELETE FROM words;" --remote', { stdio: 'inherit' });
execSync('npx wrangler d1 execute word-card-selection-db --command="DELETE FROM sqlite_sequence WHERE name=\'words\';" --remote', { stdio: 'inherit' });
console.log('已清空\n');

// 处理每个词汇表
vocabularies.forEach((vocab) => {
    const sqlFile = path.join(SQL_DIR, `insert-${vocab.name}.sql`);
    if (!fs.existsSync(sqlFile)) {
        console.log(`${vocab.display}: 文件不存在，跳过`);
        return;
    }

    const content = fs.readFileSync(sqlFile, 'utf8');
    const lines = content.split('\n');
    let insertCount = 0;
    let totalCount = 0;

    console.log(`2. 上传 ${vocab.display}...`);

    lines.forEach(line => {
        const trimmed = line.trim();
        // 只处理 INSERT 语句
        if (trimmed.startsWith('INSERT INTO words')) {
            totalCount++;
            try {
                execSync(`npx wrangler d1 execute word-card-selection-db --command="${trimmed}" --remote`, {
                    stdio: 'pipe',
                    timeout: 10000
                });
                insertCount++;
                if (insertCount % 1000 === 0) {
                    process.stdout.write(`   ${insertCount}...`);
                }
            } catch (err) {
                // 单条失败继续
            }
        }
    });
    console.log(`   完成: ${insertCount}/${totalCount}\n`);
});

// 更新词汇表计数
console.log('3. 更新词汇表计数...');
vocabularies.forEach((vocab) => {
    const sqlFile = path.join(SQL_DIR, `insert-${vocab.name}.sql`);
    if (fs.existsSync(sqlFile)) {
        const content = fs.readFileSync(sqlFile, 'utf8');
        const match = content.match(/UPDATE vocabularies SET word_count = (\d+)/);
        if (match) {
            const count = match[1];
            console.log(`   ${vocab.display}: word_count = ${count}`);
            try {
                execSync(`npx wrangler d1 execute word-card-selection-db --command="UPDATE vocabularies SET word_count = ${count} WHERE id = ${vocab.id};" --remote`, { stdio: 'pipe' });
            } catch (err) {}
        }
    }
});

console.log('\n上传完成！');

// 验证
console.log('\n验证数据...');
try {
    const output = execSync('npx wrangler d1 execute word-card-selection-db --command="SELECT COUNT(*) as count FROM words;" --remote', { encoding: 'utf8' });
    console.log(output);
} catch (err) {
    console.log('验证查询失败');
}
