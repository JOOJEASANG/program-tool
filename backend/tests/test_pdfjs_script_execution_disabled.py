"""pdf.js 3.11.174는 조작된 글꼴로 스크립트가 실행될 수 있어(CVE-2024-4367) 모든 열기에서 막습니다."""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def test_every_pdfjs_open_disables_generated_code():
    pages = [p for p in ROOT.rglob("*.html") if not {"node_modules", ".firebase-hosting", "browser-smoke-artifacts", "tests"} & set(p.parts)]
    checked = 0
    for path in [*(ROOT / "js").rglob("*.js"), *pages]:
        source = path.read_text(encoding="utf-8")
        for call in re.finditer(r"getDocument\(([^;\n]{0,240})", source):
            checked += 1
            argument = call.group(1)
            if argument.startswith("options)") or "...options" in argument:
                assert "isEvalSupported: false" in source, path
            else:
                assert re.search(r"isEvalSupported:\s*false", argument), f"{path}: {argument[:80]}"
    assert checked >= 15


def test_every_pdfjs_open_can_read_korean_text_without_embedded_fonts():
    """글꼴이 들어 있지 않은 한글 PDF는 글자표(cMap) 설정이 없으면 글자가 빠진 채 보이고 저장됩니다."""
    options = (ROOT / "js" / "pdf-read-options.js").read_text(encoding="utf-8")
    assert "cMapUrl" in options and "cMapPacked: true" in options and "standardFontDataUrl" in options
    pages = [p for p in ROOT.rglob("*.html") if not {"node_modules", ".firebase-hosting", "browser-smoke-artifacts", "tests"} & set(p.parts)]
    for path in [*(ROOT / "js").rglob("*.js"), *pages]:
        source = path.read_text(encoding="utf-8")
        for call in re.finditer(r"getDocument\(([^;\n]{0,240})", source):
            argument = call.group(1)
            shared = argument.startswith("options)") or "...options" in argument
            assert "...window.PdfReadOptions" in (source if shared else argument), f"{path}: {argument[:80]}"
        # getDocument는 읽기 전용이라 덮어써도 조용히 무시된다.
        assert not re.search(r"pdfjsLib\.getDocument\s*=[^=]", source), path
    for name in ("smart-print-layout", "print-checker", "pdf-suite", "ai-design-maker", "pdf-editor", "pdf-editor-advanced"):
        assert "/js/pdf-read-options.js" in (ROOT / name / "index.html").read_text(encoding="utf-8"), name
    assert "/js/pdf-read-options.js" in (ROOT / "ai-design-maker" / "bleed.html").read_text(encoding="utf-8")
