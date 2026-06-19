#!/usr/bin/env python3
# -*- coding: utf-8 -*-

import json
import os

def generate_html(json_file, output_file):
    """生成包含 JSON 数据的 HTML 文件"""

    # 读取 JSON 数据
    with open(json_file, 'r', encoding='utf-8') as f:
        data = json.load(f)

    # JSON 数据转字符串
    json_str = json.dumps(data, ensure_ascii=False)

    html_content = f'''<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>有道 API 返回数据展示</title>
    <style>
        * {{ margin: 0; padding: 0; box-sizing: border-box; }}
        body {{
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            background: #1e1e1e;
            color: #d4d4d4;
            padding: 20px;
        }}
        h1 {{
            text-align: center;
            color: #fff;
            margin-bottom: 20px;
            font-size: 24px;
        }}
        .section {{
            margin-bottom: 20px;
            background: #2d2d2d;
            border-radius: 12px;
            overflow: hidden;
        }}
        .section-header {{
            padding: 16px 20px;
            background: #3e3e3e;
            cursor: pointer;
            display: flex;
            justify-content: space-between;
            align-items: center;
            user-select: none;
        }}
        .section-header:hover {{
            background: #4e4e4e;
        }}
        .section-title {{
            font-weight: 600;
            font-size: 16px;
        }}
        .section-content {{
            padding: 16px 20px;
            display: none;
            max-height: 400px;
            overflow-y: auto;
        }}
        .section-content.expanded {{
            display: block;
        }}
        .toggle-icon {{
            transition: transform 0.3s;
            font-size: 12px;
            color: #888;
        }}
        .toggle-icon.expanded {{
            transform: rotate(90deg);
        }}
        .data-item {{
            margin-bottom: 12px;
            padding: 12px;
            background: #363636;
            border-radius: 8px;
            border-left: 3px solid #4a90d9;
        }}
        .data-key {{
            color: #9cdcfe;
            font-weight: 600;
            margin-bottom: 6px;
            font-size: 14px;
        }}
        .data-value {{
            color: #ce9178;
            font-size: 14px;
            line-height: 1.6;
            word-break: break-all;
        }}
        .data-object {{
            color: #888;
            font-size: 13px;
        }}
        .note {{
            background: #264f78;
            padding: 12px 16px;
            border-radius: 8px;
            margin-bottom: 16px;
            font-size: 13px;
            line-height: 1.6;
        }}
        .note strong {{
            color: #fff;
        }}
        .recommend {{
            background: #2d4a2d;
            border-left: 3px solid #4ade80 !important;
        }}
        .recommend .data-key {{
            color: #4ade80;
        }}
        .recommend-label {{
            display: inline-block;
            background: #4ade80;
            color: #000;
            padding: 2px 8px;
            border-radius: 4px;
            font-size: 11px;
            margin-left: 8px;
        }}
        .json-raw {{
            background: #1e1e1e;
            padding: 20px;
            border-radius: 12px;
            font-family: 'Monaco', 'Consolas', monospace;
            font-size: 13px;
            line-height: 1.6;
            overflow: auto;
            max-height: 600px;
            white-space: pre-wrap;
            word-break: break-all;
        }}
        .raw-section {{
            margin-top: 30px;
        }}
        .raw-header {{
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 16px;
        }}
        .raw-title {{
            color: #fff;
            font-size: 18px;
            font-weight: 600;
        }}
        .copy-btn {{
            padding: 8px 16px;
            background: #4a90d9;
            color: white;
            border: none;
            border-radius: 6px;
            cursor: pointer;
            font-size: 13px;
        }}
        .copy-btn:hover {{
            background: #3a7bc8;
        }}
        .copy-btn.copied {{
            background: #4ade80;
        }}
    </style>
</head>
<body>
    <h1>有道词典 API 返回数据展示</h1>

    <div class="note">
        <strong>说明：</strong>以下展示了有道 API 返回的主要数据结构，<strong style="color:#4ade80">绿色边框</strong>标注的是在你的背单词应用中可能需要用到的字段。
    </div>

    <div id="sections"></div>

    <div class="raw-section">
        <div class="raw-header">
            <span class="raw-title">原始 JSON 数据</span>
            <button class="copy-btn" onclick="copyJson()">复制 JSON</button>
        </div>
        <div class="json-raw" id="raw-json"></div>
    </div>

    <script>
        // JSON 数据
        const data = {json_str};

        // 推荐使用的字段
        const recommendedFields = ['ec', 'web_trans', 'collins', 'oxford', 'ee', 'meta',
            'blng_sents_part', 'phrs', 'syno', 'etym'];

        function getSize(value) {{
            const json = JSON.stringify(value);
            if (json.length < 1024) return json.length + ' 字符';
            return (json.length / 1024).toFixed(1) + ' KB';
        }}

        function getPreview(value) {{
            if (value === null) return '<span style="color:#888">null</span>';
            if (typeof value === 'boolean') return '<span style="color:#569cd6">' + value + '</span>';
            if (typeof value === 'number') return '<span style="color:#b5cea8">' + value + '</span>';
            if (typeof value === 'string') {{
                const str = value.length > 80 ? value.substring(0, 80) + '...' : value;
                return '<span style="color:#ce9178">"' + str.replace(/</g, '&lt;').replace(/>/g, '&gt;') + '"</span>';
            }}
            if (Array.isArray(value)) {{
                if (value.length === 0) return '<span style="color:#888">[]</span>';
                if (value.length <= 5 && value.every(v => typeof v !== 'object')) {{
                    return '[<span style="color:#d7ba7d">' + value.slice(0, 5).join(', ') + (value.length > 5 ? ', ...' : '') + '</span>]';
                }}
                return '<span style="color:#888">[ ' + value.length + ' 项 ]</span>';
            }}
            if (typeof value === 'object') {{
                const keys = Object.keys(value);
                if (keys.length <= 8) {{
                    return '<span style="color:#888">{{' + keys.slice(0, 8).join(', ') + (keys.length > 8 ? ', ...' : '') + '}}</span>';
                }}
                return '<span style="color:#888">{{ ' + keys.length + ' 个字段 }}</span>';
            }}
            return String(value);
        }}

        function renderItem(key, value) {{
            const isRecommended = recommendedFields.includes(key);
            const cls = isRecommended ? 'recommend' : '';
            const label = isRecommended ? '<span class="recommend-label">推荐</span>' : '';
            const preview = getPreview(value);
            const size = getSize(value);

            return '<div class="data-item ' + cls + '">' +
                '<div class="data-key">' + key + ' ' + label + ' <span style="color:#888;font-weight:normal;font-size:12px;">(' + size + ')</span></div>' +
                '<div class="data-value">' + preview + '</div>' +
            '</div>';
        }}

        function renderSections() {{
            const container = document.getElementById('sections');
            const importantKeys = ['ec', 'web_trans', 'collins', 'oxford', 'ee', 'blng_sents_part'];
            const mediumKeys = ['phrs', 'syno', 'etym', 'pic_dict', 'wiki', 'wikipedia_digest'];
            const otherKeys = Object.keys(data).filter(k => !importantKeys.includes(k) && !mediumKeys.includes(k));

            let html = '';

            // 重要字段
            const importantHtml = importantKeys.filter(k => data[k] !== undefined).map(k => renderItem(k, data[k])).join('');
            if (importantHtml) {{
                html += '<div class="section"><div class="section-header" onclick="toggleSection(this)"><span class="section-title">重要字段（推荐使用）</span><span class="toggle-icon">▶</span></div><div class="section-content expanded">' + importantHtml + '</div></div>';
            }}

            // 中等字段
            const mediumHtml = mediumKeys.filter(k => data[k] !== undefined).map(k => renderItem(k, data[k])).join('');
            if (mediumHtml) {{
                html += '<div class="section"><div class="section-header" onclick="toggleSection(this)"><span class="section-title">中等重要字段</span><span class="toggle-icon">▶</span></div><div class="section-content">' + mediumHtml + '</div></div>';
            }}

            // 其他字段
            const otherHtml = otherKeys.map(k => renderItem(k, data[k])).join('');
            if (otherHtml) {{
                html += '<div class="section"><div class="section-header" onclick="toggleSection(this)"><span class="section-title">其他字段</span><span class="toggle-icon">▶</span></div><div class="section-content">' + otherHtml + '</div></div>';
            }}

            container.innerHTML = html;
            document.getElementById('raw-json').textContent = JSON.stringify(data, null, 2);
        }}

        function toggleSection(header) {{
            const content = header.nextElementSibling;
            const icon = header.querySelector('.toggle-icon');
            content.classList.toggle('expanded');
            icon.classList.toggle('expanded');
        }}

        function copyJson() {{
            const json = document.getElementById('raw-json').textContent;
            navigator.clipboard.writeText(json).then(() => {{
                const btn = document.querySelector('.copy-btn');
                btn.textContent = '已复制!';
                btn.classList.add('copied');
                setTimeout(() => {{
                    btn.textContent = '复制 JSON';
                    btn.classList.remove('copied');
                }}, 2000);
            }});
        }}

        // 初始化
        renderSections();
    </script>
</body>
</html>'''

    with open(output_file, 'w', encoding='utf-8') as f:
        f.write(html_content)

    print(f"HTML 文件已生成: {output_file}")
    print(f"文件大小: {os.path.getsize(output_file) / 1024:.1f} KB")

if __name__ == '__main__':
    generate_html('youdao-result.json', 'youdao-result.html')
