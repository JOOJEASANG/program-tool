"""작업 화면의 공통 틀: 한 가지 색·글꼴, 한 가지 도구 막대, 쉬운 말."""
import re
from html.parser import HTMLParser
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
WORK = {
    "pdf-edit": "pdf-editor-advanced/index.html",
    "smart-print": "smart-print-layout/index.html",
    "bleed": "ai-design-maker/bleed.html",
    "pdf-tools": "pdf-suite/index.html",
    "print-checker": "print-checker/index.html",
    "pdf-layout": "pdf-editor/index.html",
}
SITE = ("index.html", "login.html", "approval-waiting.html", "guide.html", "terms.html", "privacy.html", "admin.html")
RETIRED = (
    "program-suite-ux", "program-shell-unify", "program-sidebar-actions", "ui-runtime.js", "pdf-suite-home-launcher",
    "studio-app-shell", "modular-app-access", "pdf-preflight/",
)


def read(path: str) -> str:
    return (ROOT / path).read_text(encoding="utf-8")


class Text(HTMLParser):
    """화면에 보이는 글자만 모은다."""

    def __init__(self):
        super().__init__()
        self.skip = 0
        self.words = []

    def handle_starttag(self, tag, attrs):
        self.skip += tag in ("script", "style", "title")

    def handle_endtag(self, tag):
        self.skip -= tag in ("script", "style", "title")

    def handle_data(self, data):
        if not self.skip and data.strip():
            self.words.append(data.strip())


def visible(path: str) -> str:
    parser = Text()
    parser.feed(read(path))
    return " / ".join(parser.words)


def test_shared_colours_are_identical_in_every_stylesheet_that_defines_them():
    sheets = ("css/program-studio-ui-v2.css", "css/site-pages.css", "css/studio-workspace.css", "css/studio-shell.css")
    values = [dict(re.findall(r"(--ps-(?!up)[a-z-]+):([^;}]+)", read(sheet))) for sheet in sheets]
    assert len(values[0]) == 16
    for sheet, tokens in zip(sheets, values):
        assert tokens == values[0], sheet


def test_every_work_screen_uses_the_same_shell_and_tool_rail():
    rail = read("js/studio-rail.js")
    for screen, path in WORK.items():
        page = read(path)
        assert f'data-suite-screen="{screen}"' in page, path
        assert "/css/studio-shell.css?v=" in page and "/js/studio-rail.js?v=" in page, path
        assert '<nav class="ps-rail"' in page, path
        # 하단 상태줄이 <footer>면 공통 스크립트가 약관 링크를 끼워 넣는다.
        assert "<footer" not in page, path
        block = rail[rail.index(f"'{screen}': {{" if "-" in screen else f"'{screen}': {{"):]
        tools = re.findall(r"\['([a-z]+)', '[a-z]+', '", block[block.index("tools: ["):block.index("]\n    }")])
        assert len(tools) >= 3, screen
        # PDF 유틸리티는 도구 목록에서, PDF 배치는 일부 칸을 실행 중에 만든다.
        if screen not in ("pdf-tools", "pdf-layout"):
            parts = page + "".join(read(name) for name in re.findall(r'src="/(js/[^"?]+)', page))
            assert set(tools) <= set(re.findall(r"""(?:data-ps-tool=|psTool ?= ?)["']([a-z]+)""", parts)), screen


def test_pages_share_the_font_and_never_load_retired_layers():
    for path in (*WORK.values(), *SITE, "ai-design-maker/index.html"):
        page = read(path)
        assert "pretendard@v1.3.9" in page, path
        # 탭 아이콘은 배포할 때 scripts/inject_boot_guard.py가 한 번만 넣는다.
        assert 'rel="icon"' not in page, path
        assert "STEP " not in visible(path), path
        for retired in RETIRED:
            assert retired not in page, (path, retired)
    for script in ("js/sw-register.js", "js/pdf-editor/route-runtime.js", "js/print-checker/access.js", "js/pdf-editor-advanced/firebase-bootstrap.js"):
        for retired in RETIRED:
            assert retired not in read(script), (script, retired)


def test_work_screens_use_plain_korean_for_print_terms():
    jargon = re.compile(r"N-?up|bleed|DPI|Trim|Preflight|프리플라이트|래스터|임베딩|재단크기 입력/비교|양면 강제", re.I)
    for path in WORK.values():
        text = visible(path).replace("TrimBox", "").replace("BleedBox", "").replace("300dpi", "")
        assert not jargon.search(text), (path, jargon.search(text).group())


def test_shared_ui_does_not_rewrite_text_after_the_page_is_drawn():
    ui = read("js/program-studio-ui-v2.js")
    assert "MutationObserver" not in ui
    assert "characterData" not in ui
