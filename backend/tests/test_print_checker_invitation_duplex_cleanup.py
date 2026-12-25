from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
INDEX = ROOT / "print-checker" / "index.html"
CORE = ROOT / "js" / "print-checker" / "print-checker.js"
DUPLEX = ROOT / "js" / "print-checker" / "invitation-duplex-fold.js"


def text(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def test_invitation_notice_supports_front_back_pdf_preview():
    index = text(INDEX)
    core = text(CORE)
    duplex = text(DUPLEX)

    assert "/js/print-checker/invitation-duplex-fold.js?v=20261224-5" in index
    assert index.index("production-guides-v2.js") < index.index("invitation-duplex-fold.js")
    assert 'data-side="front"' in index and "앞면 · PDF 1쪽" in index
    assert 'data-side="back"' in index and "뒷면 · PDF 2쪽" in index
    assert "_pdfDoc.numPages >= 2 && _product !== 'booklet'" in core
    assert "앞면과 뒷면은 2쪽짜리 PDF 하나로 올리는 편이 좋습니다." in duplex
    assert "pdfPageCount" in duplex


def test_run_button_checks_both_sides_of_separate_files():
    upload = text(ROOT / "js" / "print-checker" / "duplex-upload-v1.js")
    defaults = text(ROOT / "js" / "print-checker" / "defaults-live.js")

    # 단추를 누르면 한 곳에서만 받아 양면 확인을 먼저 부른다. 두 곳에서 가로채면 뒷면이 빠진다.
    assert "window.PrintCheckerDuplexUpload?.run?.()" in defaults
    assert "$('runBtn')" not in upload
    assert "await core.inspectFile(files.front)" in upload
    assert "await core.inspectFile(files.back)" in upload


def test_invitation_fold_direction_and_position_are_variable():
    source = text(DUPLEX)

    for marker in (
        'id="invitationFoldType"',
        'id="invitationFoldDirection"',
        'id="invitationFoldPosition"',
        'value="auto"',
        'value="vertical"',
        'value="horizontal"',
        "function resolvedFold(current = specs())",
        "position / axis",
        "비워 두면 한가운데",
        "fold.direction === 'vertical'",
        "v1-duplex-variable-fold",
    ):
        assert marker in source

    # 안전영역 기본값은 현재 정책인 10mm와 일치해야 한다.
    assert "numberValue('safeZone', 10)" in source


def test_invitation_variable_fold_redraws_panel_safe_guides():
    source = text(DUPLEX)

    assert "const split = trim.w * fold.ratio" in source
    assert "const split = trim.h * fold.ratio" in source
    assert "panels.forEach((panel) =>" in source
    assert "panel.w - insetX * 2" in source
    assert "panel.h - insetY * 2" in source
    assert "drawInvitationGuides" in source
    assert "productionGuideLayer" in source


def test_retired_generic_editors_and_stopped_experiment_are_not_in_production_tree():
    retired = (
        "design-editor/index.html",
        "document-editor/index.html",
        "image-editor/index.html",
        "js/design-editor/core-runtime.js",
        "js/document-editor/app.js",
        "js/image-editor/app.js",
        "js/print-checker/simple-editor.js",
        "css/print-checker-simple-editor.css",
    )
    for relative in retired:
        assert not (ROOT / relative).exists(), relative

    index = text(INDEX)
    assert "pcSimpleEditorWorkspace" not in index
    assert "print-checker-simple-editor" not in index
