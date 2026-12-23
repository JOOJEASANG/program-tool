from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]
def text(path:str)->str:return (ROOT/path).read_text(encoding="utf-8")
def test_home_exposes_current_review_and_ai_design_programs():
 source=text("index.html")
 for marker in ("스마트 인쇄배치","표지 디자인 제작","PDF N-UP 배치","PDF 소책자·중철 배치","PDF편집","PDF 유틸리티"): assert marker in source
 for retired in ("디자인 편집기","문서 편집기","이미지 편집기"): assert retired not in source
def test_pdf_sidebar_ui_does_not_replace_core_page_or_download_state():
 source=text("js/pdf-editor/simple-sidebar-ui.js")
 for forbidden in ("parsedPages =","uploadedFiles =","downloadBtn.addEventListener","previewBtn.addEventListener","eval(","setInterval("): assert forbidden not in source
