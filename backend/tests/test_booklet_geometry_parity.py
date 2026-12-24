"""소책자 자리 계산은 서버(pdf_booklet.py)와 미리보기(booklet-geometry.js)가 같아야 한다."""
import json
import random
import subprocess
from dataclasses import asdict
from pathlib import Path

import pytest

from services import pdf_booklet

ROOT = Path(__file__).resolve().parents[2]
SCRIPT = ROOT / "js/pdf-editor/booklet-geometry.js"
RUNNER = """
const fs=require('node:fs'),vm=require('node:vm');
vm.runInThisContext(fs.readFileSync(process.argv[1],'utf8'));
const G=globalThis.PdfBookletGeometry;
const out=JSON.parse(fs.readFileSync(0,'utf8')).map(([name,args])=>{
  try{return {value:G[name](...args)}}catch(error){return {error:error.message}}
});
process.stdout.write(JSON.stringify(out));
"""


def run_js(cases):
    result = subprocess.run(
        ["node", "-e", RUNNER, str(SCRIPT)], input=json.dumps(cases),
        capture_output=True, text=True, check=True, timeout=30,
    )
    return json.loads(result.stdout)


def compare(cases):
    """cases: (JS 함수 이름, JS 인자, 파이썬에서 같은 값을 구하는 함수)"""
    answers = run_js([[name, args] for name, args, _ in cases])
    failures = 0
    for (name, args, python), answer in zip(cases, answers):
        try:
            expected = python()
        except ValueError as error:
            failures += 1
            assert answer.get("error") == str(error), (name, args)
            continue
        assert "error" not in answer, (name, args, answer)
        same(answer["value"], json.loads(json.dumps(expected)), (name, args))
    return failures


def same(actual, expected, where):
    if isinstance(expected, dict):
        assert set(expected) <= set(actual), where
        for key, value in expected.items():
            same(actual[key], value, where)
    elif isinstance(expected, list):
        assert len(actual) == len(expected), where
        for left, right in zip(actual, expected):
            same(left, right, where)
    elif isinstance(expected, float) and not isinstance(actual, (str, bool)) and actual is not None:
        assert actual == pytest.approx(expected, abs=1e-6), where
    else:
        assert actual == expected, where


def test_page_order_and_faces_match():
    cases = []
    for count in range(1, 42):
        cases.append(("paddedCount", [count], lambda n=count: pdf_booklet.padded_count(n)))
        for blank in ("end", "before_last", "inside_covers"):
            cases.append(("bookOrder", [count, blank], lambda n=count, b=blank: pdf_booklet.book_order(n, b)))
        for part in ("all", "cover", "inner"):
            total = pdf_booklet.padded_count(count)
            cases.append(("outputFaces", [total, part], lambda t=total, p=part: [
                {**asdict(face), "sheet": face.sheet} for face in pdf_booklet.output_faces(t, p)
            ]))
        for pages in ("all", "no_covers", "no_cover_sheet"):
            for slot in range(0, total, 3):
                cases.append(("printedPageNumber", [slot, total, pages, 5], lambda s=slot, t=total, p=pages:
                              pdf_booklet.printed_page_number(s, t, p, 5)))
    assert compare(cases) == 4  # 4쪽 책에는 내지가 없다


def test_placement_and_marks_match_for_many_sizes():
    pick = random.Random(20261224)
    cases = []
    for _ in range(600):
        side = pick.choice(["left", "right"])
        fold = pick.choice([148.5, 210, 228.5, 240.25])
        margin = pick.choice([0, 0, 5, 12.5])
        height = pick.choice([210, 297, 305, 330.2])
        values = dict(
            side=side, fold=fold, cell_top=margin, cell_width=fold - margin, cell_height=height - margin * 2,
            page_w=pick.choice([100, 148, 154, 182, 210, 216, 257.4]), page_h=pick.choice([150, 210, 216, 257, 297, 303]),
            trim=[pick.choice([0, 0, 1.5, 3, 20, 80]) for _ in range(4)],
            book=pick.choice([None, None, [148, 210], [182, 257], [100.5, 140]]),
            fit=pick.choice(["fit", "fill"]), shift=pick.choice([0, 0, 0.3, 2.4, 90]), bleed=pick.choice([0, 3, 5]),
        )
        words = {"cell_top": "cellTop", "cell_width": "cellWidth", "cell_height": "cellHeight", "page_w": "pageW", "page_h": "pageH"}
        script = {words.get(key, key): value for key, value in values.items()}
        cases.append(("placePage", [script], lambda v=values: asdict(pdf_booklet.place_page(
            **{**v, "trim": tuple(v["trim"]), "book": tuple(v["book"]) if v["book"] else None}))))

        width, tall = pick.choice([(148, 210), (182, 257), (200, 250)]), pick.choice([(297, 210), (420, 297), (457, 305)])
        boxes = [pdf_booklet.leaf_box(name, tall[0] / 2, 0, tall[1], *width) for name in ("left", "right")]
        options = dict(bleed=pick.choice([0, 3]), offset=pick.choice([0, 2, 4]), length=pick.choice([3, 5, 12]),
                       crop=pick.random() < .8, fold=pick.random() < .8)
        cases.append(("printMarks", [*tall, *map(asdict, boxes), options],
                      lambda t=tall, b=boxes, o=options: asdict(pdf_booklet.print_marks(*t, *b, **o))))
    refused = compare(cases)
    assert 50 < refused < 550  # 들어가지 않는 경우와 들어가는 경우를 모두 견준다


def test_recommended_sheet_is_smallest_that_fits_the_spread():
    cases = [([148, 210, False], "A4"), ([148, 210, True], "B4"), ([182, 257, False], "B4"), ([182, 257, True], "A3"),
             ([210, 297, False], "A3"), ([210, 297, True], "457×305mm"), ([216, 303, False], "457×305mm"), ([250, 353, False], "500×353mm")]
    answers = run_js([["recommendSheet", args] for args, _ in cases])
    assert [answer["value"]["name"] for answer in answers] == [name for _, name in cases]


def test_bleed_is_recognised_only_on_standard_sizes():
    answers = run_js([["detectBleed", size] for size in ([154, 216], [186, 261], [216, 303], [148, 210], [160, 216])])
    assert [answer["value"] for answer in answers] == [
        {"name": "A5", "bleed": 3}, {"name": "B5", "bleed": 2}, {"name": "A4", "bleed": 3}, None, None,
    ]
