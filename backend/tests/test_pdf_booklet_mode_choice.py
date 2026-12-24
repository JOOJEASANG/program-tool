"""Separate general N-up and saddle-stitch UX without changing fold geometry.

The center join in PDF output is already implemented in the PDF engine. These
regressions check the public UI can select it and that ordinary N-up spacing
remains independent of booklet imposition and the zero-gutter fold.
"""
from pathlib import Path

import fitz
import pytest

from models.schemas import NupValue, PageInfo, PaperSize, PdfProcessRequest
from services.pdf_engine import build_pdf_document
from services.pdf_ops import MM_TO_PT

ROOT=Path(__file__).resolve().parents[2]


def read(path: str) -> str:
    return (ROOT/path).read_text(encoding="utf-8")


def test_explicit_mode_switch_wired_to_original_booklet_state():
    html=read("pdf-editor/index.html")
    controller=read("js/pdf-editor/booklet-mode-tabs.js")
    css=read("css/pdf-layout-booklet-mode.css")
    assert html.count('id="pdfLayoutModeTabs"') == 1
    assert html.index('id="sb-nup"') < html.index('id="pdfLayoutModeTabs"')
    assert html.index('id="sb-nup"') < html.index('id="sb-paper"')
    # 작업 방식을 고르는 단추는 하나뿐이다. 예전의 겹치는 단추 파일은 없앴다.
    assert not (ROOT/"js/pdf-editor/print-workflow-focus.js").exists()
    for element in ("pdfNormalModeBtn", "pdfBookletModeBtn", "bookletCheck", "pdfBookletCenterLock", "pdfBookletFoldGuide",
                    "pdfBookletLandscapeBtn", "pdfNormalPageOrderField", "pdfNormalGapField"):
        assert html.count(f'id="{element}"') == 1, element
    # 소책자 앞·뒷면을 여는 단추는 위쪽 막대에만 있다.
    assert "pdfBookletSheetPreviewOpenBtn" not in html + controller
    assert "check.dispatchEvent(new Event('change',{bubbles:true}))" in controller
    assert "check.checked=booklet;" in controller
    assert "savedGeneralNup=Number(selected?.dataset?.nup)||2" in controller
    assert 'document.querySelector(\'.nup-btn[data-nup="2"]\')?.click()' in controller
    assert "savedGeneralNup=null;" in controller
    assert "pdf-booklet-workflow-active" in controller
    assert "pdf-booklet-guide-on" in controller
    assert "#pdfNormalPageOrderField" in css
    assert "#pdfNormalGapField" in css
    assert "display:none!important" in css
    assert ".pdf-booklet-fold-guide-overlay::after" in css
    assert "function ensureFoldOverlays()" in controller
    assert "#previewScroll .page-preview::before{" not in css
    assert "#previewScroll .page-preview::after{" not in css
    guides=read("css/pdf-layout-editor.css")
    assert ".page-preview.pdf-paper-guides::before" in guides and ".page-preview.pdf-paper-guides::after" in guides
    assert 'overlay.className=\'pdf-booklet-fold-guide-overlay\'' in controller
    assert "pointer-events:none" in css
    assert "저장하는 PDF에는 들어가지 않습니다." in html


def test_booklet_tools_show_only_booklet_settings():
    """소책자 도구 막대: 책 크기, 용지·여백, 재단선, 쪽번호, 제본. 배치에서만 쓰는 칸은 숨긴다."""
    html=read("pdf-editor/index.html")
    css=read("css/pdf-layout-booklet-mode.css")
    rail=read("js/studio-rail.js")
    for tool in ("book", "folio", "bind"):
        assert f'data-ps-tool="{tool}" data-booklet-setting' in html
        assert f'[data-ps-open="{tool}"]' in css
        assert f"'{tool}'" in rail
    for hidden in ("#pdfFileMarginsDetails", ".prev-ins-zone", ".prev-ins-zone-v", ".only-layout"):
        assert hidden in css
    # 빈 페이지와 간지는 책 순서대로 보이는 페이지 목록에서 넣는다.
    listing=html.split('id="sb-pages"')[1]
    assert 'id="bookletInsertBlankBtn"' in listing and 'id="bookletInsertDividerBtn"' in listing


def test_booklet_manual_explains_center_join_and_duplex_print():
    manual=read("js/program-manuals/pdf-booklet.js")
    for text in ("두 쪽을 접는 선에 붙여 놓습니다", "저장한 PDF에는 들어가지 않습니다", "짧은 쪽 넘김", "긴 쪽 넘김"):
        assert text in manual
    # 설명서가 말하는 이름은 화면에 그대로 있어야 한다.
    screen=read("pdf-editor/index.html")+read("js/pdf-editor/crop-marks.js")+read("js/pdf-editor/booklet-sheet-preview.js")
    for name in ("책 한 쪽 크기", "원본 크기 그대로", "용지 반쪽에 맞춤", "비율이 다를 때", "원본 가장자리", "네 가장자리 모두 잘라내기",
                 "접는 선 쪽만 잘라내기", "재단선과 도련 넣기", "접는 선 표시 인쇄", "책 쪽마다 번호 넣기", "빈 쪽을 넣을 자리",
                 "마지막 쪽 앞", "표지 안쪽 앞뒤로 나눠서", "저장할 부분", "밀림 보정", "소책자 앞·뒷면", "추천 용지로 바꾸기"):
        assert name in manual, name
        assert name in screen, name
    assert "쪽 사이 간격" in read("js/program-manuals/pdf-editor.js")


def _placements(face, side_width_mm=110, side_height_mm=160):
    matches=[]
    for item in face.get_drawings():
        rect=item.get("rect")
        if item.get("type")!="s" or not isinstance(rect,fitz.Rect):
            continue
        if abs(rect.width - side_width_mm*MM_TO_PT)>0.9:
            continue
        if abs(rect.height - side_height_mm*MM_TO_PT)>0.9:
            continue
        matches.append(rect)
    return sorted(matches,key=lambda rect:rect.x0)


@pytest.mark.parametrize("paper_mm",[(420,297),(360,250)])
def test_normal_gap_does_not_leak_into_saddle_stitch_fold(paper_mm):
    src=fitz.open()
    for index in range(8):
        page=src.new_page(width=140*MM_TO_PT,height=195*MM_TO_PT)
        page.insert_text((36,80),f"LEAF-{index+1}",fontsize=15)
    pages=[PageInfo(file_index=0,page_index=i,
                    content_margin_left_mm=12,content_margin_right_mm=12)
           for i in range(8)]
    def output(booklet):
        return build_pdf_document([src],PdfProcessRequest(
            pages=pages,paper=PaperSize(width_mm=paper_mm[0],height_mm=paper_mm[1]),
            nup_default=NupValue(2),booklet=booklet,
            booklet_spine_align=booklet,
            placement_width_mm=110,placement_height_mm=160,
            margin_h_mm=12,margin_v_mm=8,gap_mm=20,add_border=True,
        ))
    normal=output(False)
    stitched=output(True)
    try:
        assert normal.page_count==4
        assert stitched.page_count==4
        fold=paper_mm[0]*MM_TO_PT/2
        for face in stitched:
            left,right=_placements(face)
            assert left.x1==pytest.approx(fold,abs=.5)
            assert right.x0==pytest.approx(fold,abs=.5)
            assert right.x0-left.x1==pytest.approx(0,abs=.5)
            assert left.x0>0 and right.x1<face.rect.width
        first_normal=_placements(normal[0])
        assert len(first_normal)==2
        assert first_normal[0].x1<fold-2*MM_TO_PT
        assert first_normal[1].x0>fold+2*MM_TO_PT
        assert "LEAF-8" in stitched[0].get_text()
        assert "LEAF-1" in stitched[0].get_text()
        assert "LEAF-1" in normal[0].get_text()
        assert "LEAF-2" in normal[0].get_text()
    finally:
        normal.close()
        stitched.close()
        src.close()


def test_classic_booklet_single_mode_owner_and_global_lazy_face_mapping():
    html=read("pdf-editor/index.html")
    tabs=read("js/pdf-editor/booklet-mode-tabs.js")
    sheet=read("js/pdf-editor/booklet-sheet-preview.js")
    lazy=read("js/pdf-editor/viewport-lazy-preview.js")
    settings=read("js/pdf-editor/booklet-settings.js")
    assert "if(savedGeneralNup!==2)" in tabs
    assert "normalNupBeforeBooklet:" in html
    assert "nup = state.booklet ? 2" in html
    assert "booklet: true, nup_default: 2" in settings
    assert "restore&&!canonicalTabs" in sheet
    assert "canvas?.dataset?.lazyOutputIndex===String(side.index)" in sheet
    assert "canvas.dataset.lazyOutputIndex=String(descriptor.outputIndex)" in lazy
    assert "const hydrated = new Map()" in lazy
