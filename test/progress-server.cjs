/**
 * 简单的本地服务器
 * 用于查看发音获取进度
 */

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = 3000;
const ROOT_DIR = path.join(__dirname, '..');

const MIME_TYPES = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'application/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

const server = http.createServer((req, res) => {
  let filePath = path.join(ROOT_DIR, req.url === '/' ? 'test/pronunciation-progress.html' : req.url);
  
  // 安全检查：防止目录遍历
  if (!filePath.startsWith(ROOT_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';

  fs.readFile(filePath, (err, data) => {
    if (err) {
      if (err.code === 'ENOENT') {
        res.writeHead(404);
        res.end('File not found: ' + req.url);
      } else {
        res.writeHead(500);
        res.end('Server error: ' + err.message);
      }
      return;
    }

    res.writeHead(200, { 'Content-Type': contentType });
    res.end(data);
  });
});

server.listen(PORT, () => {
  console.log('============================================');
  console.log('  发音获取进度监控服务器');
  console.log('============================================');
  console.log(`  服务地址: http://localhost:${PORT}`);
  console.log(`  根目录: ${ROOT_DIR}`);
  console.log('============================================');
  console.log('');
  console.log('使用方法:');
  console.log('  1. 在另一个终端运行: node test/batch-pronunciation.cjs');
  console.log('  2. 打开浏览器访问: http://localhost:' + PORT);
  console.log('  3. 页面会自动刷新显示最新进度');
  console.log('');
  console.log('按 Ctrl+C 停止服务器');
});