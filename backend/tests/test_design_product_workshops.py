"""The upload-first bleed tool lives beside the cover design studio."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def read(path):
    return (ROOT / path).read_text(encoding='utf-8')


def test_bleed_tool_keeps_its_own_upload_first_screen():
    html=read('ai-design-maker/bleed.html')
    home=read('index.html')
    manual=read('js/program-manuals/design-bleed.js')
    for marker in ('<title>완성 파일 도련 추가 · Program Studio</title>',
                   'id="fileInput"', 'id="bleedMm"', 'id="processBtn"',
                   'value="leaflet2"', 'value="leaflet3"'):
        assert marker in html
    assert 'id="generateBtn"' not in html
    assert 'src="/js/ai-design-maker.js' not in html
    assert "name:'표지 디자인 제작'" in home
    assert '거울처럼 비추기' in manual


def test_new_name_and_help_are_consistent_and_original_route_survives():
    index=read('index.html')
    page=read('ai-design-maker/bleed.html')
    manual=read('js/program-manuals/design-bleed.js')
    assert "name:'표지 디자인 제작'" in index
    assert "url:'ai-design-maker/'" in index
    assert '완성 파일 도련 추가</h1>' in page
    assert '/js/design-bleed-enhancer.js?v=20261224-5' in page
    assert "name: '완성 파일 도련 추가'" in manual
