$words = @(
    @{word="abruptly"; translation="突然地"; type="adv"; phrases="[]"},
    @{word="absorb"; translation="吸收"; type="v"; phrases="[]"},
    @{word="abuse"; translation="滥用/虐待"; type="v"; phrases="[]"},
    @{word="academic"; translation="学术的"; type="adj"; phrases="[]"},
    @{word="accept"; translation="接受"; type="v"; phrases="[]"},
    @{word="achieve"; translation="实现"; type="v"; phrases="[]"},
    @{word="adapt"; translation="适应"; type="v"; phrases="[]"},
    @{word="adequate"; translation="足够的"; type="adj"; phrases="[]"},
    @{word="adjust"; translation="调整"; type="v"; phrases="[]"},
    @{word="administration"; translation="管理/行政"; type="n"; phrases="[]"},
    @{word="admit"; translation="承认"; type="v"; phrases="[]"},
    @{word="adopt"; translation="采用/收养"; type="v"; phrases="[]"},
    @{word="adult"; translation="成年人"; type="n"; phrases="[]"},
    @{word="advance"; translation="前进/进步"; type="v"; phrases="[]"},
    @{word="advantage"; translation="优势/优点"; type="n"; phrases="[]"},
    @{word="adventure"; translation="冒险"; type="n"; phrases="[]"},
    @{word="advertising"; translation="广告"; type="n"; phrases="[]"},
    @{word="advice"; translation="建议"; type="n"; phrases="[]"},
    @{word="advise"; translation="建议"; type="v"; phrases="[]"},
    @{word="affair"; translation="事务/事件"; type="n"; phrases="[]"}
)

foreach ($w in $words) {
    $query = "INSERT INTO words (vocabulary_id, word, translation, word_type, phrases) VALUES (1, '$($w.word)', '$($w.translation)', '$($w.type)', '$($w.phrases)')"
    $query = $query -replace "'", "''"
    wrangler d1 execute word-vocabulary-db --local --command=$query
}

# Update word count
wrangler d1 execute word-vocabulary-db --local --command="UPDATE vocabularies SET word_count = 20 WHERE id = 1"

Write-Host "Import completed!" -ForegroundColor Green