"""Regression checks for all eight canonical Program Studio UI entrypoints."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def read(path):
    return (ROOT / path).read_text(encoding="utf-8")


def test_home_mobile_navigation_has_escape_and_focus_recovery():
    html = read("index.html")
    assert "function setSidebarOpen(open,restoreFocus=false)" in html
    assert "if(event.key==='Escape'&&sidebar.classList.contains('open'))" in html
    assert "menuToggle.focus()" in html


def test_every_program_screen_is_opened_in_required_ci():
    gate = read(".github/workflows/quality-gate.yml")
    smoke = read("scripts/run_studio_workspace_smoke.mjs")
    build = gate.index("python scripts/prepare_hosting_dist.py")
    assert build < gate.index("node scripts/run_studio_workspace_smoke.mjs")
    for route in (
        "/print-checker/", "/smart-print-layout/", "/ai-design-maker/bleed", "/pdf-editor/",
        "/pdf-editor/?app=booklet", "/pdf-editor-advanced/", "/pdf-suite/",
    ):
        assert f"'{route}'" in smoke
    # 넓은 화면과 휴대전화 폭을 모두 본다.
    assert "[1440, 390]" in smoke
