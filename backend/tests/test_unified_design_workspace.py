"""Unified Design Studio: AI generation, local PDF/image placement and print check."""

from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PAGE = ROOT / 'ai-design-maker' / 'bleed.html'
HOME = ROOT / 'index.html'


def test_single_design_workspace_home_keeps_ai_and_integrates_file_inspection():
    home = HOME.read_text(encoding='utf-8')
    page = PAGE.read_text(encoding='utf-8')
    assert "name:'표지 디자인 제작'" in home
    assert "{id:'print-checker'" not in home
    assert 'data-program="design-bleed-enhancer"' in page
    for control in ('fileInput','trimWidth','trimHeight','bleedMm','processBtn','saveBtn',
                    'beforeCanvas','afterCanvas','pageSelect'):
        assert f'id="{control}"' in page
    assert 'design-bleed-enhancer.js' in page
    assert 'design-workspace-layers.js' not in page
    assert 'generateBtn' not in page
    manual = (ROOT / 'js/program-manuals/design-bleed.js').read_text(encoding='utf-8')
    assert "updated: '2026-12-23'" in manual
    assert '완성 크기' in manual
