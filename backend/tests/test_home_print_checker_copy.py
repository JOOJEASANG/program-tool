from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def test_home_offers_cover_design_and_keeps_customer_file_bleed_tool():
    index = (ROOT / "index.html").read_text(encoding="utf-8")
    launcher = (ROOT / "js/pdf-suite-home-launcher.js").read_text(encoding="utf-8")
    studio = (ROOT / "ai-design-maker/bleed.html").read_text(encoding="utf-8")
    for home in (index, launcher):
        assert "name:'표지 디자인 제작'" in home
        assert "name:'AI 디자인 제작'" not in home
        assert "url:'ai-design-maker/'" in home
        assert "앞표지·뒷표지·책등을 실제 크기로" in home
        assert "완성된 파일에 도련만 추가하는 도구" in home
        assert "인쇄용 PDF" in home
    assert 'id="fileInput"' in studio
    assert 'id="processBtn"' in studio
    assert 'id="saveBtn"' in studio
    assert 'id="beforeCanvas"' in studio
    assert 'id="afterCanvas"' in studio
    assert 'id="generateBtn"' not in studio
    assert "디자인 검토/제작" not in launcher
    assert "pdf-home-unified-design-five-programs-v11" in launcher
