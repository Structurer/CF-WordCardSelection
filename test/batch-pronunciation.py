"""
批量获取并下载单词发音脚本 (Python版)
- 支持英音和美音
- 失败自动重试
- 动态调整间隔
- 实时进度显示
"""

import os
import json
import time
import random
import urllib.request
import urllib.error
import urllib.parse
from pathlib import Path
from typing import Optional, Dict, List, Tuple

# 配置
VOCABULARY_DIR = Path(__file__).parent.parent / 'vocabulary-data'
OUTPUT_DIR = Path(__file__).parent.parent / 'pronunciation-data'
AUDIO_DIR = OUTPUT_DIR / 'audio'
API_BASE = 'api.dictionaryapi.dev'
API_PATH = '/api/v2/entries/en/'

# 进度文件
PROGRESS_FILE = OUTPUT_DIR / 'progress.json'
FAILED_FILE = OUTPUT_DIR / 'failed-words.json'  # 失败记录文件

# 初始间隔（毫秒）
INITIAL_DELAY = 200
MIN_DELAY = 100
MAX_DELAY = 1000

# 确保目录存在
OUTPUT_DIR.mkdir(exist_ok=True)
AUDIO_DIR.mkdir(exist_ok=True)

class ProgressTracker:
    def __init__(self):
        self.start_time = time.time()
        self.current_vocabulary = ''
        self.current_word = ''
        self.current_index = 0
        self.total_words = 0
        self.found = 0
        self.not_found = 0
        self.failed = 0
        self.downloaded = 0
        self.vocabularies = []
        self.save()
    
    def save(self):
        data = {
            'startTime': int(self.start_time * 1000),
            'currentVocabulary': self.current_vocabulary,
            'currentWord': self.current_word,
            'currentIndex': self.current_index,
            'totalWords': self.total_words,
            'found': self.found,
            'notFound': self.not_found,
            'failed': self.failed,
            'downloaded': self.downloaded,
            'vocabularies': self.vocabularies
        }
        with open(PROGRESS_FILE, 'w', encoding='utf-8') as f:
            json.dump(data, f, ensure_ascii=False, indent=2)


class Downloader:
    def __init__(self, progress: ProgressTracker):
        self.progress = progress
        self.current_delay = INITIAL_DELAY
        self.request_count = 0
        self.error_count = 0
        self.failed_words = []  # 失败的单词列表
        self.load_failed_words()
    
    def load_failed_words(self):
        """加载之前失败的单词"""
        if FAILED_FILE.exists():
            try:
                with open(FAILED_FILE, 'r', encoding='utf-8') as f:
                    self.failed_words = json.load(f)
            except:
                self.failed_words = []
    
    def save_failed_words(self):
        """保存失败单词列表"""
        with open(FAILED_FILE, 'w', encoding='utf-8') as f:
            json.dump(self.failed_words, f, ensure_ascii=False, indent=2)
    
    def add_failed_word(self, word: str, vocab: str, reason: str, audio_url: str = None):
        """记录失败的单词"""
        record = {
            'word': word,
            'vocabulary': vocab,
            'reason': reason,
            'audioUrl': audio_url,
            'timestamp': int(time.time() * 1000)
        }
        self.failed_words.append(record)
        self.save_failed_words()
    
    def fetch_pronunciation(self, word: str) -> Tuple[Optional[Dict], Optional[str]]:
        """获取单词发音信息，支持重试"""
        max_retries = 3
        retry_count = 0
        
        while retry_count < max_retries:
            try:
                url = f'https://{API_BASE}{API_PATH}{urllib.parse.quote(word)}'
                req = urllib.request.Request(url)
                req.add_header('User-Agent', 'WordCardSelection/1.0 (Educational Purpose)')
                
                with urllib.request.urlopen(req, timeout=10) as response:
                    data = json.loads(response.read().decode('utf-8'))
                    
                    if isinstance(data, dict) and data.get('title') == 'No Definitions Found':
                        return None, None
                    
                    entry = data[0] if isinstance(data, list) else data
                    phonetics = entry.get('phonetics', [])
                    
                    us_audio = None
                    uk_audio = None
                    default_audio = None
                    
                    for p in phonetics:
                        audio_url = p.get('audio', '')
                        if not audio_url:
                            continue
                        
                        if not default_audio:
                            default_audio = audio_url
                        
                        if 'us' in audio_url.lower() or 'us-' in audio_url.lower():
                            us_audio = audio_url
                        elif 'uk' in audio_url.lower() or 'uk-' in audio_url.lower():
                            uk_audio = audio_url
                    
                    result = {
                        'word': word,
                        'found': True,
                        'phonetic': entry.get('phonetic') or (phonetics[0].get('text') if phonetics else None),
                        'usAudio': us_audio,
                        'ukAudio': uk_audio,
                        'audio': us_audio or uk_audio or default_audio
                    }
                    
                    # 成功，减少延迟
                    self.adjust_delay(reduce=True)
                    return result, None
                    
            except urllib.error.HTTPError as e:
                retry_count += 1
                if e.code == 404:
                    return None, None  # 单词不存在
                self.error_count += 1
                self.adjust_delay(increase=True)
                
            except (urllib.error.URLError, TimeoutError, Exception) as e:
                retry_count += 1
                self.error_count += 1
                self.adjust_delay(increase=True)
            
            if retry_count < max_retries:
                wait_time = self.current_delay / 1000 * retry_count
                time.sleep(wait_time / 1000)
        
        return None, f'重试{retry_count}次后失败'
    
    def download_file(self, url: str, file_path: Path) -> bool:
        """下载文件，支持重试"""
        if not url or not url.strip():
            return False
        
        if file_path.exists():
            return True  # 文件已存在
        
        max_retries = 2
        for retry in range(max_retries):
            try:
                req = urllib.request.Request(url)
                with urllib.request.urlopen(req, timeout=15) as response:
                    content = response.read()
                    with open(file_path, 'wb') as f:
                        f.write(content)
                    return True
            except Exception as e:
                if file_path.exists():
                    file_path.unlink()  # 删除损坏的文件
                if retry < max_retries - 1:
                    time.sleep(0.5)
        
        return False
    
    def adjust_delay(self, reduce: bool = False, increase: bool = False):
        """动态调整请求间隔"""
        if reduce and self.error_count < 5:
            self.current_delay = max(MIN_DELAY, self.current_delay - 20)
        elif increase:
            self.current_delay = min(MAX_DELAY, self.current_delay + 50)
    
    def process_word(self, word: str, vocab_audio_dir: Path, vocab_name: str) -> Dict:
        """处理单个单词"""
        self.progress.current_word = word
        
        result = {
            'word': word,
            'found': False,
            'phonetic': None,
            'usAudio': None,
            'ukAudio': None,
            'audio': None,
            'usDownloaded': False,
            'ukDownloaded': False,
            'usLocalPath': None,
            'ukLocalPath': None
        }
        
        # 获取发音信息
        pronunciation, error = self.fetch_pronunciation(word)
        
        if error:
            result['error'] = error
            self.progress.failed += 1
            # 记录失败
            self.add_failed_word(word, vocab_name, f'获取发音失败: {error}')
            return result
        
        if not pronunciation:
            self.progress.not_found += 1
            # 记录未找到
            self.add_failed_word(word, vocab_name, '词典中未找到该单词')
            return result
        
        result.update(pronunciation)
        self.progress.found += 1
        
        # 下载美音
        if pronunciation.get('usAudio'):
            us_filename = pronunciation['usAudio'].split('/')[-1]
            us_path = vocab_audio_dir / us_filename
            if self.download_file(pronunciation['usAudio'], us_path):
                result['usDownloaded'] = True
                result['usLocalPath'] = f'audio/{vocab_name}/{us_filename}'
                self.progress.downloaded += 1
            else:
                # 记录下载失败
                self.add_failed_word(word, vocab_name, '美音下载失败', pronunciation['usAudio'])
        
        # 下载英音
        if pronunciation.get('ukAudio'):
            uk_filename = pronunciation['ukAudio'].split('/')[-1]
            uk_path = vocab_audio_dir / uk_filename
            if self.download_file(pronunciation['ukAudio'], uk_path):
                result['ukDownloaded'] = True
                result['ukLocalPath'] = f'audio/{vocab_name}/{uk_filename}'
                self.progress.downloaded += 1
            else:
                # 记录下载失败
                self.add_failed_word(word, vocab_name, '英音下载失败', pronunciation['ukAudio'])
        
        # 间隔
        time.sleep(self.current_delay / 1000)
        
        return result


def get_vocabularies() -> List[str]:
    """获取所有词汇表目录"""
    if not VOCABULARY_DIR.exists():
        return []
    return [d.name for d in VOCABULARY_DIR.iterdir() if d.is_dir()]


def process_vocabulary(vocab_name: str, downloader: Downloader) -> Dict:
    """处理单个词汇表"""
    vocab_path = VOCABULARY_DIR / vocab_name / 'Vocabulary.json'
    
    if not vocab_path.exists():
        print(f'  ⚠️ 跳过 {vocab_name}: 找不到 Vocabulary.json')
        return None
    
    print(f'\n📚 处理词汇表: {vocab_name}')
    
    # 读取词汇表
    with open(vocab_path, 'r', encoding='utf-8') as f:
        data = json.load(f)
    
    if isinstance(data, list):
        words = data
    elif isinstance(data, dict):
        words = data.get('words', [])
    else:
        words = []
    
    print(f'  共 {len(words)} 个单词')
    
    # 创建音频目录
    vocab_audio_dir = AUDIO_DIR / vocab_name
    vocab_audio_dir.mkdir(exist_ok=True)
    
    # 初始化进度
    vocab_progress = {
        'name': vocab_name,
        'total': len(words),
        'processed': 0,
        'found': 0,
        'notFound': 0,
        'failed': 0,
        'downloaded': 0,
        'status': 'processing'
    }
    
    downloader.progress.vocabularies.append(vocab_progress)
    downloader.progress.current_vocabulary = vocab_name
    downloader.progress.total_words = len(words)
    
    results = {
        'vocabulary': vocab_name,
        'total': len(words),
        'processed': 0,
        'found': 0,
        'notFound': 0,
        'failed': 0,
        'downloaded': 0,
        'words': []
    }
    
    # 处理每个单词
    for i, word_obj in enumerate(words):
        if isinstance(word_obj, str):
            word = word_obj
        elif isinstance(word_obj, dict):
            word = word_obj.get('word') or word_obj.get('en') or word_obj.get('english')
        else:
            continue
        
        if not word:
            continue
        
        downloader.progress.current_index = i + 1
        
        result = downloader.process_word(word, vocab_audio_dir, vocab_name)
        results['words'].append(result)
        results['processed'] += 1
        
        if result['found']:
            results['found'] += 1
        elif result.get('error'):
            results['failed'] += 1
        else:
            results['notFound'] += 1
        
        if result.get('usDownloaded') or result.get('ukDownloaded'):
            results['downloaded'] += 1
        
        # 更新进度
        vocab_progress['processed'] = results['processed']
        vocab_progress['found'] = results['found']
        vocab_progress['notFound'] = results['notFound']
        vocab_progress['failed'] = results['failed']
        vocab_progress['downloaded'] = results['downloaded']
        
        # 保存结果（每50个词保存一次）
        if (i + 1) % 50 == 0 or i == len(words) - 1:
            output_file = OUTPUT_DIR / f'{vocab_name}.json'
            with open(output_file, 'w', encoding='utf-8') as f:
                json.dump(results, f, ensure_ascii=False, indent=2)
            
            downloader.progress.save()
            
            pct = (i + 1) / len(words) * 100
            print(f'  [{i + 1}/{len(words)}] {pct:.1f}% | ✅ {results["found"]} | 🔊 {results["downloaded"]} | ⏱️ {downloader.current_delay:.0f}ms')
    
    # 标记完成
    vocab_progress['status'] = 'completed'
    downloader.progress.save()
    
    # 最终保存
    output_file = OUTPUT_DIR / f'{vocab_name}.json'
    with open(output_file, 'w', encoding='utf-8') as f:
        json.dump(results, f, ensure_ascii=False, indent=2)
    
    print(f'\n  ✅ 已保存: {output_file}')
    print(f'  📊 统计: 总计 {results["total"]} | 找到发音 {results["found"]} | 下载音频 {results["downloaded"]}')
    
    return results


def main():
    print('=' * 50)
    print('  批量获取并下载单词发音 (Python版)')
    print('  API: dictionaryapi.dev')
    print(f'  输出目录: {OUTPUT_DIR}')
    print(f'  音频目录: {AUDIO_DIR}')
    print('=' * 50)
    print()
    
    vocabularies = get_vocabularies()
    print(f'发现 {len(vocabularies)} 个词汇表: {vocabularies}')
    print()
    
    progress = ProgressTracker()
    downloader = Downloader(progress)
    
    for vocab_name in vocabularies:
        process_vocabulary(vocab_name, downloader)
    
    progress.current_vocabulary = '全部完成'
    progress.save()
    
    duration = (time.time() - progress.start_time) / 60
    print()
    print('=' * 50)
    print(f'  全部完成! 耗时: {duration:.1f} 分钟')
    print(f'  音频保存在: {AUDIO_DIR}')
    print('=' * 50)


if __name__ == '__main__':
    main()