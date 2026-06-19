"""
重试下载失败的单词发音
从 failed-words.json 读取失败记录并重新下载
"""

import os
import json
import time
import urllib.request
import urllib.error
from pathlib import Path
from typing import Dict, List, Optional

# 配置
OUTPUT_DIR = Path(__file__).parent.parent / 'pronunciation-data'
AUDIO_DIR = OUTPUT_DIR / 'audio'
FAILED_FILE = OUTPUT_DIR / 'failed-words.json'
RETRY_SUCCESS_FILE = OUTPUT_DIR / 'retry-success.json'

# 确保目录存在
AUDIO_DIR.mkdir(exist_ok=True, parents=True)


def download_file(url: str, file_path: Path, max_retries: int = 3) -> bool:
    """下载文件，支持重试"""
    if not url or not url.strip():
        return False
    
    if file_path.exists():
        return True  # 文件已存在
    
    for retry in range(max_retries):
        try:
            req = urllib.request.Request(url)
            req.add_header('User-Agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36')
            
            with urllib.request.urlopen(req, timeout=20) as response:
                content = response.read()
                with open(file_path, 'wb') as f:
                    f.write(content)
                print(f'  ✅ 下载成功: {file_path.name}')
                return True
                
        except Exception as e:
            if file_path.exists():
                file_path.unlink()
            if retry < max_retries - 1:
                print(f'  ⚠️ 重试 {retry + 2}/{max_retries}: {file_path.name}')
                time.sleep(1)
    
    print(f'  ❌ 下载失败: {file_path.name} - {str(e)[:50]}')
    return False


def fetch_pronunciation(word: str) -> Optional[Dict]:
    """获取单词发音信息"""
    import urllib.parse
    
    url = f'https://api.dictionaryapi.dev/api/v2/entries/en/{urllib.parse.quote(word)}'
    
    try:
        req = urllib.request.Request(url)
        req.add_header('User-Agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36')
        
        with urllib.request.urlopen(req, timeout=15) as response:
            data = json.loads(response.read().decode('utf-8'))
            
            if isinstance(data, dict) and data.get('title') == 'No Definitions Found':
                return None
            
            entry = data[0] if isinstance(data, list) else data
            phonetics = entry.get('phonetics', [])
            
            us_audio = None
            uk_audio = None
            
            for p in phonetics:
                audio_url = p.get('audio', '')
                if not audio_url:
                    continue
                
                if 'us' in audio_url.lower() or 'us-' in audio_url.lower():
                    us_audio = audio_url
                elif 'uk' in audio_url.lower() or 'uk-' in audio_url.lower():
                    uk_audio = audio_url
            
            return {
                'usAudio': us_audio,
                'ukAudio': uk_audio
            }
            
    except Exception as e:
        print(f'  ❌ 获取失败: {word} - {str(e)[:50]}')
        return None


def retry_failed():
    """重试所有失败的单词"""
    
    if not FAILED_FILE.exists():
        print('❌ 没有找到失败记录文件')
        return
    
    with open(FAILED_FILE, 'r', encoding='utf-8') as f:
        failed_words = json.load(f)
    
    if not failed_words:
        print('✅ 没有失败的单词需要重试')
        return
    
    print(f'📋 共有 {len(failed_words)} 条失败记录')
    print('=' * 50)
    
    success_records = []
    still_failed = []
    
    # 按词汇表分组
    by_vocab = {}
    for record in failed_words:
        vocab = record.get('vocabulary', 'unknown')
        if vocab not in by_vocab:
            by_vocab[vocab] = []
        by_vocab[vocab].append(record)
    
    # 处理每个词汇表
    for vocab, records in by_vocab.items():
        print(f'\n📚 {vocab}: {len(records)} 个单词')
        
        vocab_audio_dir = AUDIO_DIR / vocab
        vocab_audio_dir.mkdir(exist_ok=True, parents=True)
        
        for i, record in enumerate(records):
            word = record.get('word', '')
            reason = record.get('reason', '')
            audio_url = record.get('audioUrl')
            
            print(f'  [{i + 1}/{len(records)}] {word} - {reason}')
            
            success = False
            
            # 如果有音频URL，直接下载
            if audio_url:
                filename = audio_url.split('/')[-1]
                file_path = vocab_audio_dir / filename
                if download_file(audio_url, file_path):
                    success = True
            
            # 如果没有URL或下载失败，重新获取
            if not success:
                pronunciation = fetch_pronunciation(word)
                if pronunciation:
                    if pronunciation.get('usAudio'):
                        us_filename = pronunciation['usAudio'].split('/')[-1]
                        us_path = vocab_audio_dir / us_filename
                        if download_file(pronunciation['usAudio'], us_path):
                            success = True
                    
                    if pronunciation.get('ukAudio'):
                        uk_filename = pronunciation['ukAudio'].split('/')[-1]
                        uk_path = vocab_audio_dir / uk_filename
                        if download_file(pronunciation['ukAudio'], uk_path):
                            success = True
            
            if success:
                success_records.append({
                    'word': word,
                    'vocabulary': vocab,
                    'original_reason': reason
                })
            else:
                still_failed.append(record)
            
            time.sleep(0.3)
    
    # 保存结果
    print('\n' + '=' * 50)
    print(f'✅ 成功: {len(success_records)}')
    print(f'❌ 仍失败: {len(still_failed)}')
    
    # 保存成功记录
    if success_records:
        with open(RETRY_SUCCESS_FILE, 'w', encoding='utf-8') as f:
            json.dump(success_records, f, ensure_ascii=False, indent=2)
        print(f'📄 成功记录已保存: {RETRY_SUCCESS_FILE}')
    
    # 更新失败记录
    if still_failed:
        with open(FAILED_FILE, 'w', encoding='utf-8') as f:
            json.dump(still_failed, f, ensure_ascii=False, indent=2)
        print(f'📄 失败记录已更新: {FAILED_FILE}')
    else:
        FAILED_FILE.unlink()
        print('✅ 所有单词都已成功下载！')


if __name__ == '__main__':
    retry_failed()