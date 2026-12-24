from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
LOADER = ROOT / "js" / "pdf-editor" / "loader.js"
NUP_HELPER = ROOT / "js" / "pdf-editor" / "nup-helper.js"
PREVIEW_ROW = ROOT / "js" / "pdf-editor" / "preview-row-default.js"
EDITOR = ROOT / "pdf-editor" / "index.html"
SETTINGS = ROOT / "js" / "pdf-editor" / "booklet-settings.js"
LEGACY = ROOT / "tools" / "pdf-editor.html"


def source() -> str:
    return NUP_HELPER.read_text(encoding="utf-8")


def test_booklet_guide_is_integrated_without_adding_runtime_modules():
    loader = LOADER.read_text(encoding="utf-8")
    text = source()
    legacy = LEGACY.read_text(encoding="utf-8")
    assert "__pdfEditorNupHelperV8" in text
    assert "/js/pdf-editor/nup-helper.js" in loader
    assert "/js/pdf-editor/booklet-print-guide.js" not in loader
    assert loader.count("'/js/pdf-editor/") == 8
    assert EDITOR.read_text(encoding="utf-8") != legacy
    assert "/pdf-editor/" in legacy
    assert "location.replace" in legacy
    assert "location.search+location.hash" in legacy


def test_duplex_flip_guide_is_visible_and_follows_the_sheet_direction():
    html = EDITOR.read_text(encoding="utf-8")
    guide = html.split('id="bookletPrintGuide"')[1].split("</section>")[0]
    assert "양면 인쇄 방법" in guide
    assert "실제 크기(100%)" in guide
    assert "한 장만 먼저 찍어" in guide
    assert 'id="bookletFlipName"' in guide
    assert "paper.width >= paper.height ? '짧은 쪽 넘김' : '긴 쪽 넘김'" in SETTINGS.read_text(encoding="utf-8")


def test_preview_labels_include_sheet_side_and_source_pages():
    text = source()
    assert "pdf-output-source-label" in text
    assert "Math.floor((index + first) / 2) + 1" in text
    assert "index % 2 === 1" in text
    assert "원본 ${sourceText}" in text
    assert "pageDetail" in text
    assert "파일 내 ${Number(page.page_index || 0) + 1}페이지" in text


def test_print_guide_counts_output_faces_and_physical_sheets():
    text = source()
    assert "function outputPageGroups()" in text
    assert "const pages = bookletReorderPreview(active);" in text
    assert "groupByNup(active)" in text
    assert "`용지 ${faces.length / 2}장 · 출력면 ${faces.length}면`" in SETTINGS.read_text(encoding="utf-8")


def test_flip_direction_is_calculated_instead_of_remembered():
    """넘기는 방향은 용지 방향으로 정해지므로 따로 고르거나 저장하지 않는다."""
    text = source() + PREVIEW_ROW.read_text(encoding="utf-8")
    for removed in ("bookletFlip", "collectWithBookletGuide", "loadWithBookletGuide", "installBookletSessionResultGuard"):
        assert removed not in text


def test_preview_annotation_uses_observer_without_render_function_wrapping():
    text = source()
    assert "new MutationObserver" in text
    assert "requestAnimationFrame(annotatePreview)" in text
    assert "previewObserver.disconnect()" in text
    assert "patchDisplayPreview" not in text
    assert "displayPreview =" not in text
    assert "renderThumbs =" not in text


def test_booklet_guide_has_no_eval_or_unbounded_polling():
    text = source()
    guard = PREVIEW_ROW.read_text(encoding="utf-8")
    assert "eval(" not in text
    assert "setInterval(" not in text
    assert "eval(" not in guard
    assert "setInterval(" not in guard
