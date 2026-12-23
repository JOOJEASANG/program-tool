from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def read(path: str) -> str:
    return (ROOT / path).read_text(encoding="utf-8")


def test_print_checker_exposes_automatic_content_preflight_surface():
    html = read("print-checker/index.html")
    assert 'id="contentPreflightSection"' in html
    assert 'id="contentPreflightSummary"' in html
    assert 'id="contentPreflightGrid"' in html
    assert "/js/print-checker/content-preflight.js?v=20261223-1" in html
    assert "자동 인쇄 확인" in html


def test_pdf_preflight_reads_native_text_fonts_and_color_operators():
    js = read("js/print-checker/content-preflight.js")
    for marker in (
        "getTextContent",
        "getOperatorList",
        "setFillRGBColor",
        "setStrokeRGBColor",
        "setFillCMYKColor",
        "setStrokeCMYKColor",
        "글자 읽기",
        "사용 글꼴",
        "RGB 색상 ${rgb}곳",
    ):
        assert marker in js
    assert "MAX_ANALYSIS_PAGES = 24" in js
    assert "MAX_DEEP_PDF_BYTES = 80 * 1024 * 1024" in js


def test_pdf_preflight_checks_text_against_safe_and_fold_guides():
    js = read("js/print-checker/content-preflight.js")
    for marker in (
        "checkSafeText",
        "foldLines",
        "countFoldTextOverlaps",
        "FOLD_TEXT_TOLERANCE_MM = 1.5",
        "앞·뒤 표지 안쪽 여백",
        "안쪽 여백의 글자",
        "접는 선의 글자",
        "invitationFoldType",
    ):
        assert marker in js
    assert "PDF_MM_TOLERANCE = 0.8" in js
    assert "정한 크기와 PDF 크기가 달라 확인하지 못했습니다." in js


def test_image_preflight_calculates_effective_print_dpi_and_color_family():
    js = read("js/print-checker/content-preflight.js")
    assert "result.widthPx / (cfg.fileW / 25.4)" in js
    assert "result.heightPx / (cfg.fileH / 25.4)" in js
    assert "effective >= 300" in js
    assert "effective >= 200" in js
    assert "jpegComponentCount" in js
    assert "RGB 계열 PNG" in js
    assert "CMYK/YCCK 가능" in js
    assert "이미지 선명도" in js


def test_content_preflight_does_not_overclaim_ocr_or_font_embedding():
    js = read("js/print-checker/content-preflight.js")
    assert "글자를 윤곽선으로 바꾼 PDF는 글자 위치를 알 수 없으니 눈으로 확인하세요." in js
    assert "글꼴이 파일 안에 들어 있는지는 여기서 확인하지 못합니다." in js
    assert "사진 속 색상은 빠져 있을 수 있습니다." in js


def test_content_preflight_renders_file_content_as_text_not_html():
    js = read("js/print-checker/content-preflight.js")
    assert "label.textContent = item.label" in js
    assert "detail.textContent = item.detail" in js
    assert "guide.textContent = item.guide" in js
    assert "window.PrintCheckerContentPreflight = Object.freeze" in js
