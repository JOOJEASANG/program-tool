"""저장한 PDF에 적은 글자는 글꼴이 파일 안에 들어 있어야 인쇄소에서도 같은 모양으로 나옵니다."""
import re
from pathlib import Path

import fitz
import pytest

from models.schemas import HeaderFooterSettings, PageNumberSettings, WatermarkSettings
from services import pdf_fonts, pdf_text_renderer
from services.pdf_divider_renderer import render_divider_page

SERVICES = Path(__file__).resolve().parents[1] / "services"


def reopen(doc):
    return fitz.open(stream=doc.tobytes(garbage=4, deflate=True), filetype="pdf")


def assert_embedded(doc):
    fonts = {font for page in doc for font in page.get_fonts()}
    assert fonts
    assert all(font[1] != "n/a" for font in fonts), fonts


def test_page_furniture_is_embedded_and_keeps_natural_spacing():
    doc = fitz.open()
    page = doc.new_page(width=595, height=842)
    header = HeaderFooterSettings(enabled=True, header_center="2026 사업계획서 ABC", font_size=20)
    pdf_text_renderer.apply_watermark(page, WatermarkSettings(enabled=True, text="견본 SAMPLE", opacity=0.2))
    pdf_text_renderer.apply_header_footer(page, header, 595, 842)
    pdf_text_renderer.apply_page_numbers(page, PageNumberSettings(enabled=True), 0, 1, 595, 842)
    saved = reopen(doc)
    assert_embedded(saved)
    assert len(saved.tobytes()) < 60_000
    left, _, right, _ = saved[0].search_for("2026 사업계획서 ABC")[0]
    # 한글 글꼴로 적어도 숫자와 영문이 한 글자 폭으로 벌어지지 않고, 가운데에 놓인다.
    assert right - left == pytest.approx(pdf_fonts.text_width(pdf_fonts.SANS, "2026 사업계획서 ABC", 20), abs=0.5)
    assert (left + right) / 2 == pytest.approx(595 / 2, abs=1)


def test_divider_text_is_embedded():
    doc = fitz.open()
    render_divider_page(doc, '{"title":"제1장 총칙","subtitle":"2026 PLAN","note":"내부용","extraTexts":[{"text":"추가 문구 7","weight":700}]}', "simple", 595, 842)
    saved = reopen(doc)
    assert_embedded(saved)
    for text in ("제1장 총칙", "2026 PLAN", "내부용", "추가 문구 7"):
        assert saved[0].search_for(text), text


def test_serif_font_falls_back_when_a_letter_is_missing():
    doc = fitz.open()
    page = doc.new_page()
    for y, text in ((60, "입장권 001"), (120, "大韓民國 001")):
        page.insert_text((40, y), text, fontname=pdf_fonts.embed(page, pdf_fonts.SERIF, text))
    names = {font[3].split("+")[-1] for font in page.get_fonts()}
    assert any("Myeongjo" in name for name in names) and any("Droid" in name for name in names)
    assert "大韓民國 001" in reopen(doc)[0].get_text()


def test_no_service_writes_text_with_a_font_that_is_left_out_of_the_file():
    for path in SERVICES.glob("*.py"):
        source = path.read_text(encoding="utf-8")
        assert not re.search(r"""fontname=["'](korea|helv|tiro|cour)""", source), path.name
        for call in re.finditer(r"\.insert_text(?:box)?\(", source):
            assert "fontname" in source[call.start():call.start() + 420] or "**insert_kwargs" in source[call.start():call.start() + 420], path.name
