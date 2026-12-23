"""The upload-first bleed tool lives beside the cover design studio."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def read(path):
    return (ROOT / path).read_text(encoding='utf-8')


def test_bleed_tool_keeps_its_own_upload_first_screen():
    html=read('ai-design-maker/bleed.html')
    home=read('index.html')
    launcher=read('js/pdf-suite-home-launcher.js')
    manual=read('js/program-manuals/design-bleed.js')
    for marker in ('<title>완성 파일 도련 추가 · Program Studio</title>',
                   'id="fileInput"', 'id="bleedMm"', 'id="processBtn"',
                   'value="leaflet2"', 'value="leaflet3"'):
        assert marker in html
    assert 'id="generateBtn"' not in html
    assert 'src="/js/ai-design-maker.js' not in html
    assert "name:'표지 디자인 제작'" in home
    assert "name:'표지 디자인 제작'" in launcher
    assert '거울 확장' in manual


def test_new_name_and_help_are_consistent_and_original_route_survives():
    index=read('index.html');launcher=read('js/pdf-suite-home-launcher.js')
    page=read('ai-design-maker/bleed.html')
    catalog=read('js/program-manuals/catalog.js')
    manual=read('js/program-manuals/design-bleed.js')
    for content in (index,launcher):
        assert "name:'표지 디자인 제작'" in content
        assert "url:'ai-design-maker/'" in content
    assert '<h1>완성 파일 도련 추가</h1>' in page
    assert '/js/design-bleed-enhancer.js?v=20261223-1' in page
    assert "name:'완성 파일 도련 추가'" in manual
    assert '홈에서는 표지 디자인 제작, 문서 편집, PDF 유틸리티' in catalog
