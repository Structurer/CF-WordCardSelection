/**
 * 有道 API 代理服务器
 * 解决浏览器 CORS 跨域限制问题
 * 支持 gzip/deflate 压缩数据解压缩
 */

const http = require('http');
const https = require('https');
const url = require('url');
const zlib = require('zlib');

const PORT = 3000;

function parseUrl(targetUrl) {
    const parsed = new URL(targetUrl);
    return {
        hostname: parsed.hostname,
        port: parsed.port || (parsed.protocol === 'https:' ? 443 : 80),
        path: parsed.pathname + parsed.search,
        method: 'GET',
        headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
            'Accept': 'application/json, text/plain, */*',
            'Accept-Encoding': 'gzip, deflate',
            'Referer': 'https://dict.youdao.com/',
            'Origin': 'https://dict.youdao.com'
        }
    };
}

function handleRequest(req, res) {
    const query = url.parse(req.url, true).query;
    const targetUrl = query.url;

    if (!targetUrl) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Missing url parameter' }));
        return;
    }

    console.log(`[${new Date().toISOString()}] Proxying: ${targetUrl}`);

    const origin = req.headers.origin || '*';
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') {
        res.writeHead(200);
        res.end();
        return;
    }

    const protocol = targetUrl.startsWith('https') ? https : http;
    const options = parseUrl(targetUrl);

    const proxyReq = protocol.request(options, (proxyRes) => {
        if (proxyRes.statusCode >= 300 && proxyRes.statusCode < 400) {
            const redirectUrl = proxyRes.headers.location;
            console.log(`Redirect to: ${redirectUrl}`);
            res.writeHead(proxyRes.statusCode, {
                'Location': redirectUrl,
                'Access-Control-Allow-Origin': '*'
            });
            res.end();
            return;
        }

        const encoding = proxyRes.headers['content-encoding'];
        let decompressor;

        if (encoding === 'gzip') {
            decompressor = zlib.createGunzip();
        } else if (encoding === 'deflate') {
            decompressor = zlib.createInflate();
        }

        res.writeHead(proxyRes.statusCode, {
            'Content-Type': 'application/json; charset=utf-8',
            'Access-Control-Allow-Origin': '*'
        });

        if (decompressor) {
            proxyRes.pipe(decompressor).pipe(res);
        } else {
            proxyRes.pipe(res);
        }
    });

    proxyReq.on('error', (err) => {
        console.error('Proxy error:', err.message);
        res.writeHead(502, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
    });

    proxyReq.end();
}

const server = http.createServer(handleRequest);

server.listen(PORT, () => {
    console.log('');
    console.log('╔═══════════════════════════════════════════════════════════╗');
    console.log('║            有道 API 代理服务器已启动                       ║');
    console.log('╠═══════════════════════════════════════════════════════════╣');
    console.log(`║  访问地址: http://localhost:${PORT}                        ║`);
    console.log('║                                                           ║');
    console.log('║  使用方法:                                                ║');
    console.log('║  http://localhost:${PORT}?url=https://dict.youdao.com/jsonapi?q=hello  ║');
    console.log('╚═══════════════════════════════════════════════════════════╝');
    console.log('');
});

process.on('SIGINT', () => {
    console.log('\n正在关闭服务器...');
    server.close(() => {
        console.log('服务器已关闭');
        process.exit(0);
    });
});