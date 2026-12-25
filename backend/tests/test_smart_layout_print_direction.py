"""양면으로 찍어 잘라 냈을 때 앞뒤의 위아래, 번호의 방향, 도련이 든 파일의 크기를 실제 그림으로 확인합니다."""
import json
import subprocess
from pathlib import Path

import fitz
import pytest

from services.smart_print_layout import SourceItem, mirror_back_placement, render_layout_pdf
from services.smart_print_layout_auto import build_auto_fill_layout_plan
from services.smart_print_numbering import apply_layout_numbering

ROOT = Path(__file__).resolve().parents[2]
MM = 72 / 25.4
PAPERS = [(210.0, 297.0), (297.0, 210.0)]
FLIPS = ["long", "short"]


@pytest.fixture
def card():
    """앞면은 위쪽에 빨간 띠, 뒷면은 위쪽에 파란 띠가 있는 90×50mm 명함."""
    doc = fitz.open()
    for color in ((1, 0, 0), (0, 0, 1)):
        page = doc.new_page(width=90 * MM, height=50 * MM)
        page.draw_rect(fitz.Rect(0, 0, 90 * MM, 10 * MM), color=color, fill=color)
    yield doc
    doc.close()


def plan_for(paper, flip, size=(90, 50), rotate=True):
    return build_auto_fill_layout_plan([SourceItem(0, "명함.pdf", *size, 2, 1)], *paper, 5, 3, rotate, True, flip)


def band_side(page, placement, channel):
    clip = fitz.Rect(placement.x_mm, placement.y_mm, placement.x_mm + placement.width_mm, placement.y_mm + placement.height_mm) * MM
    pix = page.get_pixmap(dpi=72, clip=clip)
    w, h = pix.width, pix.height
    points = {"위": (w // 2, 4), "아래": (w // 2, h - 5), "왼쪽": (4, h // 2), "오른쪽": (w - 5, h // 2)}
    found = [name for name, at in points.items() if pix.pixel(*at)[channel] > 200 and pix.pixel(*at)[2 - channel] < 80]
    assert len(found) == 1, found
    return found[0]


def turned_over(side, paper, flip):
    """종이를 넘긴 뒤에 본 방향을 넘기기 전 종이의 방향으로 되돌린다."""
    sideways = (flip == "long") == (paper[1] >= paper[0])
    swap = {"왼쪽": "오른쪽", "오른쪽": "왼쪽"} if sideways else {"위": "아래", "아래": "위"}
    return swap.get(side, side)


@pytest.mark.parametrize("paper", PAPERS)
@pytest.mark.parametrize("flip", FLIPS)
@pytest.mark.parametrize("upside_down", [False, True])
def test_back_side_top_matches_the_front_after_cutting(card, paper, flip, upside_down):
    plan = plan_for(paper, flip)
    plan.back_upside_down = upside_down
    assert {item.rotated for item in plan.sheets[0]} == {True, False}
    output = fitz.open(stream=render_layout_pdf([card], plan, gap_mm=3, crop_marks=False), filetype="pdf")
    opposite = {"위": "아래", "아래": "위", "왼쪽": "오른쪽", "오른쪽": "왼쪽"}
    for front in plan.sheets[0]:
        front_top = band_side(output[0], front, 0)
        back_top = turned_over(band_side(output[1], plan.back_placement(front), 2), paper, flip)
        assert back_top == (opposite[front_top] if upside_down else front_top)


@pytest.mark.parametrize("flip", FLIPS)
def test_numbers_turn_together_with_the_artwork(card, flip):
    plan = plan_for((210.0, 297.0), flip)
    base = render_layout_pdf([card], plan, gap_mm=3, crop_marks=False)
    output = fitz.open(stream=apply_layout_numbering(base, plan, {"enabled": True, "position": "bottom-right"}), filetype="pdf")
    for page, places in ((output[0], plan.sheets[0]), (output[1], [plan.back_placement(p) for p in plan.sheets[0]])):
        lines = {line["spans"][0]["text"]: line for block in page.get_text("dict")["blocks"] for line in block.get("lines", [])}
        for index, place in enumerate(places, 1):
            line = lines[f"{index:03d}"]
            reading = {0: (1, 0), 90: (0, -1), 180: (-1, 0), 270: (0, 1)}[place.angle]
            assert line["dir"] == pytest.approx(reading, abs=0.01)
            x, y = (line["bbox"][0] + line["bbox"][2]) / 2 / MM, (line["bbox"][1] + line["bbox"][3]) / 2 / MM
            # 바로 세웠을 때의 오른쪽 아래 귀퉁이가 용지 위에서는 어디인지
            corner = {0: (1, 1), 90: (1, 0), 180: (0, 0), 270: (0, 1)}[place.angle]
            assert abs(x - (place.x_mm + corner[0] * place.width_mm)) < 9
            assert abs(y - (place.y_mm + corner[1] * place.height_mm)) < 9


def test_number_stays_inside_the_trim_line_of_a_file_with_bleed():
    plan = plan_for((210.0, 297.0), "long", size=(96, 56), rotate=False)
    doc = fitz.open()
    for _ in range(2):
        doc.new_page(width=96 * MM, height=56 * MM)
    base = render_layout_pdf([doc], plan, gap_mm=3, crop_marks=False)
    output = fitz.open(stream=apply_layout_numbering(base, plan, {"enabled": True, "position": "bottom-right"}, (90, 50)), filetype="pdf")
    first, place = output[0].search_for("001")[0], plan.sheets[0][0]
    assert first.x1 / MM <= place.x_mm + 93 and first.y1 / MM <= place.y_mm + 53


def test_preview_uses_the_same_places_and_angles_as_the_saved_pdf():
    """미리보기(app.js)의 자리 계산과 서버의 자리 계산을 모든 경우에 맞대어 봅니다."""
    source = (ROOT / "js/smart-print-layout/app.js").read_text(encoding="utf-8")
    body = source[source.index("  function placementOnSide("):source.index("  // 완성 크기와 다른 파일을")]
    cases, expected = [], []
    for paper in PAPERS:
        for flip in FLIPS:
            for upside_down in (False, True):
                for front in plan_for(paper, flip).sheets[0]:
                    back = mirror_back_placement(front, *paper, flip, upside_down)
                    cases.append([{"x": front.x_mm, "y": front.y_mm, "width": front.width_mm, "height": front.height_mm, "rotated": front.rotated},
                                  {"paperW": paper[0], "paperH": paper[1], "flipEdge": flip, "backUpsideDown": upside_down}])
                    expected.append([front.angle, back.x_mm, back.y_mm, back.angle])
    script = f"const state={{side:'front'}};{body}\nconst out={json.dumps(cases)}.map(([p,c])=>{{const f=placementOnSide(p,c),b=placementOnSide(p,c,'back');return [f.angle,b.x,b.y,b.angle]}});console.log(JSON.stringify(out));"
    result = json.loads(subprocess.run(["node", "-e", script], capture_output=True, text=True, check=True).stdout)
    assert len(result) == len(expected) > 40
    for got, want in zip(result, expected):
        assert got == pytest.approx(want, abs=1e-6)


@pytest.mark.parametrize("size, bleed", [((96, 56), 3), ((92, 52), 1), ((94, 54.2), 2.05), ((90, 50), 0), ((105, 65), 0), ((96, 50), 0), ((180, 100), 0)])
def test_files_with_bleed_are_recognised_by_their_even_margin(size, bleed):
    source = (ROOT / "js/smart-print-layout/app.js").read_text(encoding="utf-8")
    body = source[source.index("  function bleedOf("):source.index("  function resolvedDuplex(")]
    script = f"{body}\nconsole.log(bleedOf({{widthMm:{size[0]},heightMm:{size[1]}}},{{autoFitTrim:true,keepBleed:true,trimW:90,trimH:50}}))"
    assert float(subprocess.run(["node", "-e", script], capture_output=True, text=True, check=True).stdout) == pytest.approx(bleed, abs=0.01)
