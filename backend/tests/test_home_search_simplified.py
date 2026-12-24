from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
HOME = ROOT / "index.html"
CSS = ROOT / "css" / "studio-workspace.css"


def test_home_search_is_visually_simple_and_does_not_gain_focus_border():
    home = HOME.read_text(encoding="utf-8")

    css = CSS.read_text(encoding="utf-8")

    assert "border:1px solid transparent" in css
    assert ".search-wrap:focus-within{border-color:transparent;background:#e3ebf1;box-shadow:none}" in css
    assert ".search:focus{outline:0!important;box-shadow:none!important}" in css
    assert 'id="search"' in home
    assert 'aria-label="프로그램 검색"' in home
