"""PDF 유틸리티: 도구 20개가 한 화면에 있고, 화면의 한도와 서버의 한도가 맞는다."""
import json
import re
import subprocess
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
TOOLS = {
    "merge", "extract", "organize", "remove-blank", "rotate", "reverse",
    "image-to-pdf", "pdf-to-image", "ocr", "text",
    "background-crop", "scan", "auto-fix", "tile", "color-pages",
    "preflight", "compress", "repair", "encrypt", "decrypt",
}


def read(path: str) -> str:
    return (ROOT / path).read_text(encoding="utf-8")


def tool_list() -> str:
    source = read("js/pdf-suite/tools.js")
    return source[source.index("const TOOLS = ["):]


def test_all_twenty_tools_are_listed_once_and_open_by_address():
    ids = re.findall(r"\bid: '([\w-]+)'", tool_list())
    assert len(ids) == len(set(ids)) == 20
    assert set(ids) == TOOLS
    assert "URLSearchParams" in read("js/pdf-suite/workspace.js")


def test_page_loads_every_engine_before_the_workspace():
    page = read("pdf-suite/index.html")
    scripts = re.findall(r'<script defer src="/(js/[^"?]+)', page)
    order = [scripts.index(name) for name in (
        "js/api.js", "js/pdf-suite/tool-panel.js", "js/pdf-suite/server-jobs.js", "js/pdf-suite/tools.js", "js/pdf-suite/workspace.js",
    )]
    assert order == sorted(order)
    for engine in ("js/pdf-suite/ocr-tools.js", "js/pdf-suite/color-pages.js", "js/print-specialists/scan-cleanup.js", "js/pdf-print-auto-fix.js", "js/pdf-large-output-tiling.js"):
        assert order[1] < scripts.index(engine) < order[-1], engine
    for name in scripts:
        assert (ROOT / name).is_file(), name


def test_server_jobs_use_real_routes_and_clean_up():
    result = subprocess.run(["node", "backend/tests/pdf_suite_server_jobs_behavior.cjs"], cwd=ROOT, capture_output=True, text=True, timeout=30)
    assert result.returncode == 0, result.stdout + result.stderr
    routers = "\n".join(path.read_text(encoding="utf-8") for path in (ROOT / "backend/routers").glob("*.py"))
    for route in re.findall(r"stored: '(?:/api/pdf-utility|/api/preflight)(/[\w-]+)'", read("js/pdf-suite/server-jobs.js")):
        assert f'"{route}"' in routers, route


def test_color_pages_are_judged_and_split_in_the_browser():
    result = subprocess.run(["node", "backend/tests/pdf_color_pages_behavior.cjs"], cwd=ROOT, capture_output=True, text=True, timeout=30)
    assert result.returncode == 0, result.stdout + result.stderr
    source = read("js/pdf-suite/color-pages.js")
    # 살펴보기는 서버 하루 처리 횟수를 쓰지 않는다. 저장도 120MB까지는 브라우저에서 끝난다.
    assert "PdfServerJobs" not in source and "/api/" not in source
    assert "PdfSuiteTools.takePages" in source
    # 화면용으로 그리면 다른 창을 보는 동안 멈춘다.
    assert "intent: 'print'" in source
    # 서버의 쪽 고르기도 같은 쪽수까지 받는다.
    assert "MAX_PAGES = 1000" in source
    assert "MAX_TOTAL_PAGES = 1000" in read("backend/routers/pdf_utility.py")


def test_screen_limits_never_exceed_the_server_limits():
    main = read("backend/main.py")
    assert "PDF_UTILITY_FILE_BYTES = 500 * MIB" in main
    assert "PDF_UTILITY_TOTAL_BYTES = 800 * MIB" in main
    sources = "\n".join(read(path) for path in ("js/pdf-suite/tools.js", "js/pdf-suite/ocr-tools.js", "js/pdf-suite/color-pages.js", "js/print-specialists/scan-cleanup.js", "js/pdf-print-auto-fix.js", "js/pdf-large-output-tiling.js"))
    assert "(options.maxMB || 500) * MB" in read("js/pdf-suite/tool-panel.js")
    assert max(int(value) for value in re.findall(r"maxMB: (\d+)", sources)) <= 500
    assert set(re.findall(r"totalMB: (\d+)", sources)) == {"800"}
    assert "validPdfUpload(524288000)" in read("storage.rules")


def test_libraries_are_pinned_and_allowed_by_the_security_header():
    panel = read("js/pdf-suite/tool-panel.js")
    for library in ("pdf-lib@1.17.1", "pdfjs-dist@3.11.174", "jszip@3.10.1", "tesseract.js@7.0.0"):
        assert f"https://cdn.jsdelivr.net/npm/{library}/" in panel
    hosting = json.loads(read("firebase.json"))["hosting"]
    csp = next(h["value"] for entry in hosting["headers"] for h in entry["headers"] if h["key"] == "Content-Security-Policy")
    rules = {part.split()[0]: part.split()[1:] for part in csp.split(";") if part.strip()}
    # 글자 읽기 엔진은 WebAssembly라서 이 값이 없으면 실제 사이트에서 돌지 않는다.
    assert "'wasm-unsafe-eval'" in rules["script-src"]
    assert "'unsafe-eval'" not in rules["script-src"]
    for name in ("script-src", "worker-src", "connect-src"):
        assert {"https://cdn.jsdelivr.net"} <= set(rules[name])


def test_old_preflight_addresses_open_the_check_tool():
    hosting = json.loads(read("firebase.json"))["hosting"]
    moved = {rule["source"]: rule["destination"] for rule in hosting["redirects"]}
    for source in ("/pdf-preflight{,/**}", "/tools/preflight", "/tools/preflight.html", "/tools/pdf-Checker", "/tools/pdf-Checker.html"):
        assert moved[source] == "/pdf-suite?tool=preflight", source
    assert not (ROOT / "pdf-preflight").exists()


def test_results_are_honest_about_what_changes():
    tools = read("js/pdf-suite/tools.js")
    # 커진 결과는 저장하지 않고, 이미지로 바뀌는 작업은 미리 알려 준다.
    assert "if (after >= panel.file.size)" in tools and "저장하지 않았습니다." in tools
    assert "이미지로" in tools
    fix = read("js/pdf-print-auto-fix.js")
    assert "/api/preflight/auto-fix" not in fix  # 서버 전송은 server-jobs.js 한곳에서만 한다.
    assert "PdfServerJobs" in fix
