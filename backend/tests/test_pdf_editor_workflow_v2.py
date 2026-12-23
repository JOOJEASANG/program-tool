from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
GLOBAL_UI = ROOT / "js" / "program-studio-ui-v2.js"


def test_pdf_editor_does_not_reload_retired_guided_workflow_or_tool_rail():
    text = GLOBAL_UI.read_text(encoding="utf-8")
    assert "loadEnhancement('pdfEditorWorkflowV2Script'" not in text
    assert "/js/pdf-editor/workflow-v2.js?v=20260828-1" not in text
    assert "editor-tool-rail-v1.js" not in text
    assert "surface==='pdf-editor'||surface==='pdf-preflight'||surface==='print-checker'||surface==='home'" in text


def test_global_ui_no_longer_owns_retired_editor_sidebar_toggle():
    text = GLOBAL_UI.read_text(encoding="utf-8")
    assert "mountSidebarToggle" not in text
    assert "sidebarTarget" not in text
    assert "sidebarHost" not in text
    assert "setInterval(" not in text
