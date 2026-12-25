from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
LOADER = ROOT / "js" / "pdf-editor" / "loader.js"


def test_stable_pdf_module_count_is_unchanged():
    source = LOADER.read_text(encoding="utf-8")
    assert source.count("'/js/pdf-editor/") == 7
    assert "preview-controller.js" not in source
    assert "runtime-integrity.js" not in source
