#!/usr/bin/env python3
# -*- coding: utf-8 -*-

import requests
import json
import sys

def query_youdao_dict(word):
    """
    查询有道词典 API
    :param word: 要查询的单词
    :return: API 返回的 JSON 数据
    """
    url = f"https://dict.youdao.com/jsonapi?q={word}"
    
    headers = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Accept': 'application/json, text/plain, */*',
        'Referer': 'https://dict.youdao.com/',
        'Origin': 'https://dict.youdao.com'
    }
    
    try:
        response = requests.get(url, headers=headers)
        response.raise_for_status()
        return response.json()
    except requests.exceptions.RequestException as e:
        print(f"请求失败: {e}")
        return None

def query_youdao_translate(text):
    """
    查询有道翻译 API
    :param text: 要翻译的文本
    :return: API 返回的 JSON 数据
    """
    url = "https://fanyi.youdao.com/translate"
    
    params = {
        'doctype': 'json',
        'type': 'AUTO',
        'i': text
    }
    
    headers = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Accept': 'application/json, text/plain, */*'
    }
    
    try:
        response = requests.get(url, params=params, headers=headers)
        response.raise_for_status()
        return response.json()
    except requests.exceptions.RequestException as e:
        print(f"请求失败: {e}")
        return None

def query_youdao_suggest(word):
    """
    查询有道搜索建议 API
    :param word: 要查询的单词
    :return: API 返回的 JSON 数据
    """
    url = f"https://suggest.dict.youdao.com/suggest?doctype=json&q={word}"
    
    headers = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
    }
    
    try:
        response = requests.get(url, headers=headers)
        response.raise_for_status()
        return response.json()
    except requests.exceptions.RequestException as e:
        print(f"请求失败: {e}")
        return None

def parse_dict_result(data):
    """
    解析词典查询结果
    :param data: API 返回的 JSON 数据
    """
    if not data:
        print("无数据返回")
        return
    
    print("\n" + "="*60)
    print("词典查询结果")
    print("="*60)
    
    # 基本释义
    if 'ec' in data and 'word' in data['ec']:
        word_data = data['ec']['word']
        
        # 音标
        if 'usphone' in word_data or 'ukphone' in word_data:
            phonetic_text = ""
            if 'usphone' in word_data:
                phonetic_text += f"美: [{word_data['usphone']}] "
            if 'ukphone' in word_data:
                phonetic_text += f"英: [{word_data['ukphone']}]"
            print(f"音标: {phonetic_text}")
        
        # 释义
        if 'trans' in word_data and word_data['trans']:
            print("\n释义:")
            for i, trans in enumerate(word_data['trans'], 1):
                pos = trans.get('pos', '')
                tran = trans.get('tran', str(trans))
                if pos:
                    print(f"  {i}. [{pos}] {tran}")
                else:
                    print(f"  {i}. {tran}")
        
        # 词形变化
        if 'wfs' in word_data and word_data['wfs']:
            print("\n词形变化:")
            for wf in word_data['wfs']:
                if 'wf' in wf:
                    name = wf['wf'].get('name', '')
                    value = wf['wf'].get('value', '')
                    print(f"  {name}: {value}")
    
    # 网络释义
    if 'web_trans' in data and 'web-translation' in data['web_trans']:
        print("\n网络释义:")
        for item in data['web_trans']['web-translation']:
            key = item.get('key', '')
            trans = item.get('trans', [])
            if key and trans:
                values = [t.get('value', '') for t in trans if t.get('value')]
                print(f"  {key}: {', '.join(values)}")
    
    # 双语例句
    if 'blng_sents_part' in data:
        print("\n双语例句:")
        blng_data = data['blng_sents_part']
        if isinstance(blng_data, dict):
            sentences = blng_data.get('sentences', [])
            for i, sent in enumerate(sentences[:5], 1):  # 只显示前5条
                if isinstance(sent, dict):
                    en = sent.get('sent', '')
                    zh = sent.get('trans', '')
                else:
                    en = str(sent)
                    zh = ''
                print(f"  {i}. {en}")
                if zh:
                    print(f"     {zh}")
        elif isinstance(blng_data, list):
            for i, sent in enumerate(blng_data[:5], 1):
                if isinstance(sent, dict):
                    en = sent.get('sent', '')
                    zh = sent.get('trans', '')
                else:
                    en = str(sent)
                    zh = ''
                print(f"  {i}. {en}")
                if zh:
                    print(f"     {zh}")

def parse_translate_result(data):
    """
    解析翻译结果
    :param data: API 返回的 JSON 数据
    """
    if not data:
        print("无数据返回")
        return
    
    print("\n" + "="*60)
    print("翻译结果")
    print("="*60)
    
    if 'translateResult' in data:
        for sentences in data['translateResult']:
            for sentence in sentences:
                src = sentence.get('src', '')
                tgt = sentence.get('tgt', '')
                print(f"原文: {src}")
                print(f"译文: {tgt}")
                print()
    
    if 'type' in data:
        print(f"语言类型: {data['type']}")
    
    if 'errorCode' in data:
        print(f"错误码: {data['errorCode']}")

def parse_suggest_result(data):
    """
    解析搜索建议结果
    :param data: API 返回的 JSON 数据
    """
    if not data:
        print("无数据返回")
        return
    
    print("\n" + "="*60)
    print("搜索建议")
    print("="*60)
    
    if 'data' in data and 'entries' in data['data']:
        for i, entry in enumerate(data['data']['entries'], 1):
            word = entry.get('entry', '')
            explain = entry.get('explain', '')
            print(f"  {i}. {word} - {explain}")

def main():
    """
    主函数
    """
    if len(sys.argv) < 3:
        print("使用方法:")
        print("  python youdao-api-test.py dict <单词>")
        print("  python youdao-api-test.py translate <文本>")
        print("  python youdao-api-test.py suggest <单词>")
        print()
        print("示例:")
        print("  python youdao-api-test.py dict hello")
        print("  python youdao-api-test.py translate Hello World")
        print("  python youdao-api-test.py suggest hel")
        sys.exit(1)
    
    api_type = sys.argv[1]
    query_text = ' '.join(sys.argv[2:])
    
    print(f"\n查询类型: {api_type}")
    print(f"查询文本: {query_text}")
    
    if api_type == 'dict':
        data = query_youdao_dict(query_text)
        if data:
            parse_dict_result(data)
            print("\n" + "="*60)
            print("原始 JSON 数据")
            print("="*60)
            print(json.dumps(data, ensure_ascii=False, indent=2))
    
    elif api_type == 'translate':
        data = query_youdao_translate(query_text)
        if data:
            parse_translate_result(data)
            print("\n" + "="*60)
            print("原始 JSON 数据")
            print("="*60)
            print(json.dumps(data, ensure_ascii=False, indent=2))
    
    elif api_type == 'suggest':
        data = query_youdao_suggest(query_text)
        if data:
            parse_suggest_result(data)
            print("\n" + "="*60)
            print("原始 JSON 数据")
            print("="*60)
            print(json.dumps(data, ensure_ascii=False, indent=2))
    
    else:
        print(f"未知的 API 类型: {api_type}")
        print("可用类型: dict, translate, suggest")

if __name__ == '__main__':
    main()