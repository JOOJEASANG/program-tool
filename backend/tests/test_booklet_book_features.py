"""소책자의 책 크기, 재단선·접는 선, 빈 쪽 자리, 밀림 보정, 쪽번호, 표지·내지 나누기."""
import json

import fitz
import pytest

from models.schemas import PdfProcessRequest
from services import pdf_booklet
from services.pdf_engine import build_pdf_document
from services.pdf_ops import MM_TO_PT as M

COLORS = [(1, 0, 0), (0, .6, 0), (0, 0, 1), (.8, .6, 0), (.6, 0, .8), (0, .6, .7), (.5, .3, .1), (.3, .3, .3)]


def source(count, width=148, height=210):
    document = fitz.open()
    for index in range(count):
        page = document.new_page(width=width * M, height=height * M)
        page.draw_rect(page.rect, fill=COLORS[index % len(COLORS)], color=None)
        page.insert_text((30 * M, 60 * M), f"P{index + 1}", fontsize=18, color=(1, 1, 1))
    return document


def job(count, paper=(457, 305), **more):
    return PdfProcessRequest.model_validate({
        "pages": [{"file_index": 0, "page_index": index} for index in range(count)],
        "paper": {"width_mm": paper[0], "height_mm": paper[1]}, "nup_default": 2, "booklet": True,
        "booklet_spine_align": True, "booklet_source_size": True, "gap_mm": 0,
        "margin_h_mm": 0, "margin_v_mm": 0, "add_border": False, **more,
    })


def run(count, size=(148, 210), **more):
    with source(count, *size) as original:
        return build_pdf_document([original], job(count, **more))


def painted(page, y_mm):
    """가로줄 하나에서 색이 칠해진 처음과 끝(mm)."""
    pixmap = page.get_pixmap(dpi=254, alpha=False)
    y = int(y_mm * 10)
    found = [x for x in range(pixmap.width) if min(pixmap.pixel(x, y)) < 240]
    return (round(found[0] / 10, 1), round((found[-1] + 1) / 10, 1)) if found else None


def words(page):
    return page.get_text().split()


def lines(page):
    """재단선과 접는 선의 양 끝(mm)."""
    return [
        [round(value / M, 2) for value in (*item[1], *item[2])]
        for drawing in page.get_drawings() for item in drawing["items"] if item[0] == "l"
    ]


@pytest.mark.parametrize("book, paper", [((148, 210), (297, 210)), ((182, 257), (364, 257)), ((120, 170), (297, 210))])
def test_book_size_scales_a4_originals_and_keeps_them_on_the_fold(book, paper):
    with run(4, (210, 297), paper=paper, booklet_page_width_mm=book[0], booklet_page_height_mm=book[1]) as result:
        assert [round(value / M, 1) for value in result[0].rect[2:]] == list(paper)
        width = min(book[0], book[1] * 210 / 297)
        start, end = painted(result[0], paper[1] / 2)
        assert start == pytest.approx(paper[0] / 2 - width, abs=.3)
        assert end == pytest.approx(paper[0] / 2 + width, abs=.3)


def test_fill_covers_the_whole_book_page():
    with run(4, (200, 200), booklet_page_width_mm=148, booklet_page_height_mm=210, booklet_page_fit="fill") as result:
        assert painted(result[0], 152.5) == pytest.approx((80.5, 376.5), abs=.2)
        assert painted(result[0], 48.5) == pytest.approx((80.5, 376.5), abs=.2)
        assert painted(result[0], 46.5) is None


def test_too_large_book_tells_what_to_change():
    with pytest.raises(ValueError, match="책 한 쪽 210×297mm가 용지 반쪽 148.5×210mm에 들어가지 않습니다. 더 큰 용지를 고르거나 책 크기를 줄여 주세요."):
        run(4, (210, 297), paper=(297, 210))


def test_marks_follow_the_finished_spread_without_growing_the_sheet():
    marks = {"enabled": True, "fold_line": True, "bleed_mm": 3, "mark_length_mm": 5, "mark_offset_mm": 2}
    with run(4, (154, 216), print_marks=marks, booklet_source_trim_mm=dict(left=3, right=3, top=3, bottom=3)) as result:
        assert len(result) == 2
        for page in result:
            assert [round(value / M, 1) for value in page.rect[2:]] == [457, 305]
            # 완성 크기 바깥 도련 3mm는 남아 있다.
            assert painted(page, 152.5) == pytest.approx((77.5, 379.5), abs=.2)
            drawn = lines(page)
            assert len(drawn) == 10
            assert sorted({line[0] for line in drawn if line[0] == line[2]}) == pytest.approx([80.5, 228.5, 376.5], abs=.02)
            assert sorted({line[1] for line in drawn if line[1] == line[3]}) == pytest.approx([47.5, 257.5], abs=.02)
            assert all(0 <= x <= 457 and 0 <= y <= 305 for line in drawn for x, y in (line[:2], line[2:]))
            assert [round(value / M, 1) for value in page.trimbox] == [80.5, 47.5, 376.5, 257.5]


def test_fold_line_can_be_printed_alone():
    with run(4, print_marks={"enabled": False, "fold_line": True}) as result:
        assert [line[0] for line in lines(result[0])] == pytest.approx([228.5, 228.5], abs=.02)
        assert [round(value / M, 1) for value in result[0].rect[2:]] == [457, 305]


@pytest.mark.parametrize("blank, faces", [
    ("end", [["P1"], ["P2"], ["P3"], ["P4", "P5"]]),
    ("before_last", [["P5", "P1"], ["P2"], ["P3"], ["P4"]]),
    ("inside_covers", [["P5", "P1"], [], ["P2"], ["P3", "P4"]]),
])
def test_blank_pages_go_where_the_reader_expects(blank, faces):
    with run(5, booklet_blank_position=blank) as result:
        assert [words(page) for page in result] == faces


def test_creep_moves_inner_sheets_towards_the_fold():
    with run(16, booklet_creep_mm_per_sheet=.5) as result:
        for index, page in enumerate(result):
            shift = index // 2 * .5
            start, end = painted(page, 152.5)
            assert start == pytest.approx(80.5 + shift, abs=.15)
            assert end == pytest.approx(376.5 - shift, abs=.15)


def test_book_page_numbers_sit_on_the_outer_edge_and_skip_covers():
    numbers = {"enabled": True, "pages": "no_covers", "start": 2, "position": "outer", "font_size": 10, "margin_mm": 12}
    with run(8, booklet_page_numbers=numbers) as result:
        assert set(words(result[0])) == {"P8", "P1"}
        assert [set(words(result[index])) for index in (1, 2, 3)] == [{"P2", "P7", "2", "7"}, {"P6", "P3", "6", "3"}, {"P4", "P5", "4", "5"}]
        spots = {text: (x0 / M, x1 / M) for x0, _, x1, _, text, *_ in result[1].get_text("words")}
        assert spots["2"][0] == pytest.approx(80.5 + 12, abs=.3)
        assert spots["7"][1] == pytest.approx(376.5 - 12, abs=.3)


def test_automatic_blank_pages_have_no_number():
    with run(5, booklet_page_numbers={"enabled": True, "pages": "all", "start": 1}) as result:
        printed = [word for page in result for word in words(page) if word.isdigit()]
        assert sorted(printed) == ["1", "2", "3", "4", "5"]


def test_cover_and_inner_parts_make_up_the_whole_book():
    options = dict(booklet_creep_mm_per_sheet=.2)
    with run(12, **options) as whole, run(12, booklet_output_part="cover", **options) as cover, \
            run(12, booklet_output_part="inner", **options) as inner:
        assert (len(whole), len(cover), len(inner)) == (6, 2, 4)
        assert [words(page) for page in (*cover, *inner)] == [words(page) for page in whole]
        assert painted(inner[0], 152.5) == painted(whole[2], 152.5)


def test_four_page_book_has_no_inner_part():
    with pytest.raises(ValueError, match="내지가 없습니다"):
        run(4, booklet_output_part="inner")


@pytest.mark.parametrize("book", [None, (105, 148)])
def test_divider_text_is_centred_on_the_book_page(book):
    request = job(3).model_dump()
    divider = {"file_index": 0, "page_index": 0, "page_type": "divider",
               "divider_content": json.dumps({"title": "START", "noBg": False, "bg": "#1a365d", "fg": "#ffffff"}), "divider_style": "simple"}
    request["pages"].insert(0, divider)
    if book:
        request.update(booklet_page_width_mm=book[0], booklet_page_height_mm=book[1])
    with source(3) as original, build_pdf_document([original], PdfProcessRequest.model_validate(request)) as result:
        width, height = book or (148, 210)
        x0, y0, x1, y1 = next(word[:4] for word in result[0].get_text("words") if word[4] == "START")
        assert (x0 + x1) / 2 / M == pytest.approx(228.5 + width / 2, abs=.6)
        top = 152.5 - height / 2
        assert top + height * .38 < (y0 + y1) / 2 / M < top + height * .5
        assert (y1 - y0) / M == pytest.approx(width * .09, abs=width * .02)  # 글자도 책 크기에 비례한다
        assert painted(result[0], 100)[1] == pytest.approx(228.5 + width, abs=.2)


def test_rotated_original_keeps_its_displayed_size():
    with source(4, 210, 148) as original:
        request = job(4)
        for page in request.pages:
            page.rotation = 90
        with build_pdf_document([original], request) as result:
            assert painted(result[0], 152.5) == pytest.approx((80.5, 376.5), abs=.2)


@pytest.mark.parametrize("more, message", [
    (dict(booklet_page_width_mm=148), "가로와 세로를 함께"),
    (dict(booklet_creep_mm_per_sheet=1.5), "booklet_creep_mm_per_sheet"),
    (dict(booklet_source_size=False, booklet_blank_position="before_last"), "중철 소책자에서만"),
    (dict(booklet_source_size=False, booklet_output_part="cover"), "중철 소책자에서만"),
    (dict(booklet_page_numbers={"enabled": True, "font_size": 60}), "font_size"),
])
def test_wrong_settings_are_refused(more, message):
    with pytest.raises(ValueError, match=message):
        job(4, **more)


def test_preview_uses_the_same_settings():
    import subprocess
    from pathlib import Path
    root = Path(__file__).resolve().parents[2]
    done = subprocess.run(["node", "backend/tests/pdf_booklet_settings_behavior.cjs"], cwd=root,
                          capture_output=True, text=True, check=False, timeout=30)
    assert done.returncode == 0, done.stderr or done.stdout


def test_large_page_count_keeps_reading_order():
    order = pdf_booklet.book_order(90, "before_last")
    faces = pdf_booklet.output_faces(len(order))
    assert len(faces) == 46
    for sheet in range(23):
        front, back = faces[sheet * 2:sheet * 2 + 2]
        assert back.left == front.right + 1 and front.left == back.right + 1


def test_every_divider_style_on_screen_can_be_saved():
    import re
    from pathlib import Path
    root = Path(__file__).resolve().parents[2]
    html = (root / "pdf-editor/index.html").read_text(encoding="utf-8")
    studio = (root / "js/pdf-editor/divider-studio.js").read_text(encoding="utf-8")
    offered = re.findall(r'class="style-btn[^"]*" data-style="(\w+)"', html)
    offered += re.findall(r"\['(\w+)','[^']+'\]", studio.split("dividerStyleRow")[1].split("forEach")[0])
    assert offered == ["simple", "lines", "band", "frame", "corner", "modern"]
    for style in offered:
        request = job(3).model_dump()
        request["pages"].append({"file_index": 0, "page_index": 0, "page_type": "divider", "divider_style": style,
                                 "divider_content": json.dumps({"title": "START", "style": style})})
        with source(3) as original, build_pdf_document([original], PdfProcessRequest.model_validate(request)) as result:
            assert "START" in result[0].get_text()
