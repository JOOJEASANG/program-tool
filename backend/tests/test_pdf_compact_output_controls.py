import json
"""Compact PDF left-sidebar output actions keep the existing PDF engines."""
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[2]


def read(path):
    return (ROOT / path).read_text(encoding="utf-8")


def test_main_handlers_keep_existing_behavior_and_browser_regression_is_required():
    html = read("pdf-editor/index.html")
    final = read("js/pdf-editor-final-check.js")
    runner = read("scripts/run_pdf_program_shell_smoke.sh")
    browser = read("tests/browser/pdf-compact-output-controls-smoke.html")
    for marker in ("$('previewBtn').addEventListener('click', () => triggerPreview())",
                   "$('downloadBtn').addEventListener('click'",
                   "$('resetBtn').addEventListener('click'"):
        assert marker in html
    assert "download.insertAdjacentElement('beforebegin',wrap);" in final
    assert "addEventListener('click',runFinalCheck)" in final
    assert "pdf-compact-output-controls-smoke.html" in runner
    assert "contrast(node)<4.5" in browser
    assert "check.closest('.ps-topbar')" in browser
    assert "$('pdfEditorFinalCheckModal')?.classList.contains('open')" in browser
    for path in ("js/pdf-editor/simple-sidebar-ui.js", "js/pdf-editor-final-check.js"):
        proc = subprocess.run(["node", "--check", str(ROOT/path)], cwd=ROOT, capture_output=True, text=True)
        assert proc.returncode == 0, proc.stdout+proc.stderr
