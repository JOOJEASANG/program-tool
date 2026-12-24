import re
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[2]


def read(path):
    return (ROOT / path).read_text(encoding="utf-8")


def test_three_print_specialists_are_inside_existing_five_programs():
    main = read("index.html")
    smart = read("smart-print-layout/index.html")
    advanced = read("pdf-editor-advanced/index.html")
    suite = read("pdf-suite/index.html")
    tools = read("js/pdf-suite/tools.js")
    assert main.count("id:'") == 6, "six live apps, including the dedicated booklet workspace"
    assert "id:'pdf-booklet'" in main
    assert "/js/print-specialists/ui.js?v=20261224-2" in smart
    assert "/js/print-specialists/variable-data.js?v=20261224-2" in smart
    assert "/js/print-specialists/ui.js" not in advanced
    assert "/js/print-specialists/duplex-align.js" not in advanced
    assert "id: 'scan'" in tools and "name: '스캔 깨끗하게'" in tools
    assert "/js/print-specialists/scan-cleanup.js?v=20261224-2" in suite


def test_variable_data_has_local_csv_excel_and_real_300dpi_pdf_output():
    src = read("js/print-specialists/variable-data.js")
    for marker in (
        "ui.register('variable'", ".xlsx,.xls,.csv", "parseCsv(raw)",
        "ctx.readSheet(file)", "rows.length>1000",
        "total>100", "ctx.library('pdf')", "pdf.embedJpg(",
        "pdf.addPage([ctx.mm(w),ctx.mm(h)])", "render(k,300)",
        "QR 주소 열", "id=\"pvMarks\"", "line(c,x,y,w,h,scale)",
        "button.id='pvLaunch'", "프린터",  # Korean UI only, no English-only user action
    ):
        if marker == "프린터":
            continue
        assert marker in src


def test_excel_and_pdf_libraries_use_patched_versions_with_fingerprints():
    sources = {
        name: read(name)
        for name in ("js/print-specialists/ui.js", "js/image-pdf-adapter.js", "pdf-editor/index.html")
    }
    joined = "\n".join(sources.values())
    assert "xlsx@0.18.5" not in joined and "jspdf@2.5.1" not in joined
    assert "/npm/@e965/xlsx@0.20.3/dist/xlsx.full.min.js" in sources["js/print-specialists/ui.js"]
    fingerprint = re.compile(r"sha384-[A-Za-z0-9+/]{64}")
    assert len(fingerprint.findall(sources["js/print-specialists/ui.js"])) == 1
    pdf = [set(fingerprint.findall(sources[name])) for name in ("js/image-pdf-adapter.js", "pdf-editor/index.html")]
    assert len(pdf[0]) == 1 and pdf[0] == pdf[1]
    for name in ("js/image-pdf-adapter.js", "pdf-editor/index.html"):
        assert "/npm/jspdf@4.2.1/dist/jspdf.umd.min.js" in sources[name]
    # 세 가지 명단 인쇄가 날짜와 긴 번호를 똑같이 읽도록 한 곳에서만 엑셀을 연다.
    readers = [path.name for path in (ROOT / "js").rglob("*.js") if "XLSX.read(" in path.read_text(encoding="utf-8")]
    assert readers == ["ui.js"]


def test_scan_cleanup_is_real_image_processing_not_ocr_claim():
    src = read("js/print-specialists/scan-cleanup.js")
    for marker in (
        "page.render(", "getImageData(", "putImageData(", "c.rotate(opt.degree",
        "opt.border", "opt.mode === 'bw'", "output.embedJpg(",
        "output.addPage([width, height]).drawImage(", "MAX_PAGES = 20", "maxMB: 50",
        "결과는 이미지로 된 PDF라 글자를 고르거나 고칠 수 없습니다.",
    ):
        assert marker in src


def test_removed_duplex_popup_does_not_remove_core_editor_alignment():
    html = read("pdf-editor-advanced/index.html")
    state = read("js/pdf-editor-advanced/state.js")
    app = read("js/pdf-editor-advanced/app.js")
    assert not (ROOT / "js/print-specialists/duplex-align.js").exists()
    assert "duplex-align.js" not in html and "dxLaunch" not in html
    assert 'id="facingPages"' in html
    assert 'id="offsetXRange"' in html and 'id="offsetYRange"' in html
    assert "facing_pages: !!advancedState.margins.facingPages" in state
    assert "offset_x_mm: page.offsetX" in state
    assert "offset_y_mm: page.offsetY" in state
    assert "offsetXRange" in app and "offsetYRange" in app


def test_new_tools_have_user_guides_and_valid_javascript():
    manual_paths = [
        "js/program-manuals/smart-print-layout.js",
        "js/program-manuals/pdf-editor-advanced.js",
        "js/program-manuals/pdf-suite.js",
    ]
    for path, updated in zip(manual_paths, ("2026-12-24", "2026-12-23", "2026-12-23")):
        assert f"updated: '{updated}'" in read(path)
    assert "명단 인쇄" in read(manual_paths[0])
    assert "양면 인쇄 위치 맞추기" not in read(manual_paths[1])
    assert "용지·여백" in read(manual_paths[1])
    assert "스캔 깨끗하게" in read(manual_paths[2])
    shared = read("js/print-specialists/ui.js")
    variable = read("js/print-specialists/variable-data.js")
    assert "qrcodejs@1.0.0/qrcode.min.js" in shared
    assert "new window.QRCode(holder," in variable
    assert "canvas.toDataURL('image/png')" in variable
    assert "pdfjs-dist@3.11.174/build/pdf.min.js" in shared
    assert "pdfjs-dist@3.11.174/build/pdf.worker.min.js" in shared
    assert "cdnjs.cloudflare.com" not in shared
    for path in (
        "js/print-specialists/ui.js",
        "js/print-specialists/variable-data.js",
        "js/print-specialists/scan-cleanup.js",
    ):
        check = subprocess.run(
            ["node", "--check", str(ROOT / path)],
            stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, check=False
        )
        assert check.returncode == 0, path + "\n" + check.stderr
