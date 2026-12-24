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
