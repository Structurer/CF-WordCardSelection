#!/usr/bin/env python3
# -*- coding: utf-8 -*-

import requests
import json

def query_youdao_dict(word):
    """查询有道词典 API"""
    url = f"https://dict.youdao.com/jsonapi?q={word}"
    headers = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Accept': 'application/json, text/plain, */*',
    }
    response = requests.get(url, headers=headers)
    return response.json()

if __name__ == '__main__':
    word = "hello"
    print(f"查询单词: {word}")
    data = query_youdao_dict(word)

    # 输出到文件
    with open('youdao-result.json', 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)

    print(f"数据已保存到 youdao-result.json")
    print(f"文件大小: {len(json.dumps(data, ensure_ascii=False))} 字符")
