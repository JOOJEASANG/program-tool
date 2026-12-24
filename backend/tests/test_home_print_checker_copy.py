import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def test_home_offers_cover_design_and_keeps_customer_file_bleed_tool():
    index = (ROOT / "index.html").read_text(encoding="utf-8")
    studio = (ROOT / "ai-design-maker/bleed.html").read_text(encoding="utf-8")
    assert "name:'표지 디자인 제작'" in index
    assert "name:'AI 디자인 제작'" not in index
    assert "url:'ai-design-maker/'" in index
    assert "앞표지·뒷표지·책등을 실제 크기로" in index
    assert "완성된 파일에 도련만 추가하는 도구" in index
    assert "인쇄용 PDF" in index
    assert 'id="fileInput"' in studio
    assert 'id="processBtn"' in studio
    assert 'id="saveBtn"' in studio
    assert 'id="beforeCanvas"' in studio
    assert 'id="afterCanvas"' in studio
    assert 'id="generateBtn"' not in studio
    assert "디자인 검토/제작" not in index


def test_home_lists_the_six_programs_once_in_working_order():
    index = (ROOT / "index.html").read_text(encoding="utf-8")
    programs = re.findall(r"id:'([\w-]+)'.*?name:'([^']+)'.*?url:'([^']+)'", index)
    assert [(name, url) for _, name, url in programs] == [
        ("표지 디자인 제작", "ai-design-maker/"),
        ("스마트 인쇄배치", "smart-print-layout/"),
        ("PDF N-UP 배치", "pdf-editor/?app=layout"),
        ("PDF 소책자·중철 배치", "pdf-editor/?app=booklet"),
        ("PDF편집", "pdf-editor-advanced"),
        ("PDF 유틸리티", "pdf-suite/"),
    ]
    # 카드에는 그림, 이름, 설명만 둔다.
    assert "사용설명서 열기" not in index
