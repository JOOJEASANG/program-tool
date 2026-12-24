from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def read(path: str) -> str:
    return (ROOT / path).read_text(encoding="utf-8")


def test_print_checker_exposes_automatic_content_preflight_surface():
    html = read("print-checker/index.html")
    assert 'id="contentPreflightSection"' in html
    assert 'id="contentPreflightSummary"' in html
    assert 'id="contentPreflightGrid"' in html
    assert "/js/print-checker/content-preflight.js?v=20261224-5" in html
    assert "자동 인쇄 확인" in html


def test_pdf_preflight_reads_text_here_and_asks_the_server_for_the_rest():
    js = read("js/print-checker/content-preflight.js")
    html = read("print-checker/index.html")
    assert "getTextContent" in js and "글자 읽기" in js
    assert "MAX_ANALYSIS_PAGES = 24" in js
    assert "MAX_DEEP_PDF_BYTES = 80 * 1024 * 1024" in js

    # pdf.js는 CMYK와 흑백도 RGB로 바꿔 돌려준다. 브라우저에서 색상 연산자를 세면
    # 인쇄용으로 바르게 만든 파일을 RGB라고 잘못 알리므로 ‘PDF 검사’의 결과를 쓴다.
    for retired in ("getOperatorList", "setFillRGBColor", "setFillCMYKColor", "사용 글꼴"):
        assert retired not in js
    assert "window.apiPreflightCheck(file)" in js
    assert "SERVER_CHECK_IDS = ['color_mode', 'font_embed', 'dpi', 'transparency']" in js
    assert "/js/api.js" in html
    assert html.index("/js/firebase-config.js") < html.index("/js/api.js") < html.index("content-preflight.js")


def test_server_checks_tell_print_colours_and_missing_fonts_apart():
    import fitz

    from services.preflight_svc import run_all_checks

    def checks(color, font=None):
        doc = fitz.open()
        page = doc.new_page()
        page.draw_rect(fitz.Rect(50, 50, 200, 200), color=None, fill=color)
        page.insert_text((60, 300), "Print", color=color, **({"fontname": "F0", "fontfile": font} if font else {}))
        found = {item.id: item.severity.value for item in run_all_checks(doc)}
        doc.close()
        return found

    font = str(ROOT / "backend/fonts/NanumMyeongjo-Regular.ttf")
    assert checks((0, 0.8, 0.9, 0), font)["color_mode"] == "pass"
    assert checks((0,), font)["color_mode"] == "pass"
    assert checks((0.9, 0.1, 0.1), font)["color_mode"] == "warning"
    assert checks((0,), font)["font_embed"] == "pass"
    assert checks((0,))["font_embed"] == "fail"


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
        "foldOnSide(side)",
    ):
        assert marker in js
    assert "PDF_MM_TOLERANCE = 0.8" in js
    assert "정한 크기와 PDF 크기가 달라 확인하지 못했습니다." in js


def test_image_preflight_calculates_effective_print_dpi_and_color_family():
    js = read("js/print-checker/content-preflight.js")
    service = read("backend/services/preflight_svc.py")
    assert "result.widthPx / (fileW / 25.4)" in js
    assert "result.heightPx / (fileH / 25.4)" in js
    # 이미지 파일과 PDF 속 그림을 같은 기준으로 본다.
    for limit in ("MIN_DPI_PASS = 300", "MIN_DPI_WARN = 150"):
        assert limit in js and limit in service
    assert "jpegComponentCount" in js
    assert "화면용 색(RGB) PNG" in js
    assert "인쇄용 색(CMYK)으로 보이는 JPEG" in js
    assert "이미지 해상도" in js


def test_content_preflight_does_not_overclaim():
    js = read("js/print-checker/content-preflight.js")
    assert "글자를 윤곽선으로 바꾼 PDF는 글자 위치를 알 수 없으니 눈으로 확인하세요." in js
    assert "20MB가 넘는 파일은 여기서 확인하지 않습니다." in js
    assert "확인하지 못했습니다." in js
    assert "이미지 안의 글자 위치는 알 수 없습니다." in js


def test_content_preflight_renders_file_content_as_text_not_html():
    js = read("js/print-checker/content-preflight.js")
    assert "label.textContent = item.label" in js
    assert "detail.textContent = item.detail" in js
    assert "guide.textContent = item.guide" in js
    assert "window.PrintCheckerContentPreflight = Object.freeze" in js
