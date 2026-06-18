# WordCardSelection 数据库初始化脚本
# 使用wrangler本地D1模式

Write-Host "开始初始化数据库..." -ForegroundColor Green

# 1. 创建表结构
Write-Host "`n[1/3] 创建数据库表..." -ForegroundColor Yellow
wrangler d1 execute word-vocabulary-db --local --file=schema.sql

# 2. 初始化词汇表
Write-Host "`n[2/3] 初始化词汇表..." -ForegroundColor Yellow
$vocabs = @(
    @{name="CET4"; display_name="大学英语四级"},
    @{name="CET6"; display_name="大学英语六级"},
    @{name="SAT"; display_name="SAT"},
    @{name="TOEFL"; display_name="托福"},
    @{name="初中"; display_name="初中词汇"},
    @{name="高中"; display_name="高中词汇"},
    @{name="考研"; display_name="考研词汇"}
)

foreach ($vocab in $vocabs) {
    $query = "INSERT OR IGNORE INTO vocabularies (name, display_name) VALUES ('$($vocab.name)', '$($vocab.display_name)')"
    wrangler d1 execute word-vocabulary-db --local --command=$query
}

# 3. 导入示例单词数据（使用CET4前20个单词）
Write-Host "`n[3/3] 导入示例单词数据..." -ForegroundColor Yellow

# 从JSON文件读取并导入
$jsonPath = "vocabulary-data\CET4_Vocabulary\Vocabulary.json"
if (Test-Path $jsonPath) {
    $words = Get-Content $jsonPath -Raw | ConvertFrom-Json
    
    # 只导入前20个单词作为示例
    $sampleWords = $words | Select-Object -First 20
    
    foreach ($word in $sampleWords) {
        $wordText = $word.word
        $translation = $word.translations[0].translation
        $wordType = $word.translations[0].type
        $phrases = if ($word.phrases) { ($word.phrases | ConvertTo-Json -Compress) } else { "[]" }
        
        $query = "INSERT INTO words (vocabulary_id, word, translation, word_type, phrases) VALUES (1, '$wordText', '$translation', '$wordType', '$phrases')"
        $query = $query -replace "'", "''"  # Escape single quotes
        wrangler d1 execute word-vocabulary-db --local --command=$query
    }
    
    # 更新词汇表单词数量
    wrangler d1 execute word-vocabulary-db --local --command="UPDATE vocabularies SET word_count = 20 WHERE id = 1"
}

Write-Host "`n数据库初始化完成！" -ForegroundColor Green
Write-Host "`n启动开发服务器..." -ForegroundColor Cyan
npm.cmd run dev