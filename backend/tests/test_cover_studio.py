"""표지 디자인 제작: 화면 연결, 독립성, 계산 규칙."""
from pathlib import Path
import re
import subprocess

ROOT = Path(__file__).resolve().parents[2]
MODULES = ("model", "text", "assets", "stage", "ai", "export", "store", "prompt-catalog", "prompts", "design-kit", "design-work", "design-study", "design-calm", "design-list", "designs", "app")


def read(path):
    return (ROOT / path).read_text(encoding="utf-8")


def sources():
    return {name: read(f"js/cover-studio/{name}.js") for name in MODULES}


def test_geometry_checks_ai_request_and_old_gallery_behavior():
    result = subprocess.run(["node", "backend/tests/cover_studio_behavior.cjs"], cwd=ROOT,
                            capture_output=True, text=True, check=False)
    assert result.returncode == 0, result.stdout + result.stderr
    assert "cover studio behavior passed" in result.stdout


def test_every_control_used_by_the_app_exists_once():
    page, app = read("ai-design-maker/index.html"), "".join(
        read(f"js/cover-studio/{name}.js") for name in ("app", "prompts", "designs"))
    ids = re.findall(r'\bid="([^"]+)"', page)
    assert len(ids) == len(set(ids))
    used = set(re.findall(r"\$\('([A-Za-z]+)'\)", app))
    assert used and not used - set(ids), used - set(ids)
    tools = set(re.findall(r'data-tool="(\w+)"', page))
    assert tools == set(re.findall(r'data-panel="(\w+)"', page)) == {
        "size", "ai", "bg", "text", "image", "shape", "layers", "work"}
    for name in MODULES:
        assert f'src="/js/cover-studio/{name}.js?v=' in page
    assert "<title>표지 디자인 제작 · Program Studio</title>" in page


def test_cover_program_is_the_only_cover_engine_on_the_page():
    page = read("ai-design-maker/index.html")
    for old in ("/js/ai-design-maker.js", "design-workspace-layers.js", "ai-design-print-export.js",
                "design-workshop-modes.js", "design-bleed-enhancer.js"):
        assert old not in page
    for old in ("js/ai-design-maker.js", "js/ai-design-print-export.js", "js/design-workspace-layers.js",
                "js/design-workshop-modes.js", "js/design-duplex-output.js",
                "js/print-checker/design-cover-maker.js", "css/ai-design-maker.css"):
        assert not (ROOT / old).exists(), old
    assert 'href="/ai-design-maker/bleed"' in page
    assert 'href="/ai-design-maker"' in read("ai-design-maker/bleed.html")


def test_runtime_respects_content_security_policy_and_escapes_user_text():
    for name, source in sources().items():
        # connect-src에 blob:이 없어 blob 주소는 fetch로 읽을 수 없습니다.
        assert not re.search(r"fetch\([^)]*(asset\.url|createObjectURL)", source), name
        assert "innerHTML" not in source and "insertAdjacentHTML" not in source, name
        assert "eval(" not in source and "new Function" not in source, name


def test_saved_projects_match_storage_and_firestore_rules():
    store = read("js/cover-studio/store.js")
    assert "design_projects" in store
    assert "program-studio-design-project" in store
    rules = read("firestore.rules")
    assert "design_projects" in rules
    limit = int(re.search(r"CLOUD_COUNT = (\d+)", store).group(1))
    assert limit == 8


def test_saved_prompts_match_firestore_rules():
    store, rules = read("js/cover-studio/store.js"), read("firestore.rules")
    assert int(re.search(r"PROMPT_COUNT = (\d+)", store).group(1)) == 30
    assert "match /users/{uid}/cover_prompts/{promptId}" in rules
    block = rules[rules.index("function validCoverPrompt"):rules.index("function validAiDesignGalleryMetadata")]
    # p00~p29만 허용하므로 화면을 거치지 않아도 한 사람이 30개를 넘지 못합니다.
    assert "matches('^p[0-2][0-9]$')" in block
    thumb_limit = int(re.search(r"THUMB_LIMIT = (\d+)", read("js/cover-studio/assets.js")).group(1))
    assert f"thumb.size() <= {thumb_limit}" in block
    fields = re.search(r"hasOnly\(\[([^\]]*)\]\)", block).group(1)
    assert set(re.findall(r"'(\w+)'", fields)) == {
        "id", "name", "preset", "request", "title", "quality", "thumb", "updatedAt", "createdAt"}


def test_ai_goes_to_the_long_running_address_and_warns_about_cost():
    ai, app = read("js/cover-studio/ai.js"), read("js/cover-studio/app.js")
    assert "/api/preflight/ai-design-maker/cover-background" in ai
    assert re.search(r"DIRECT_ORIGIN = '([^']*)'", ai).group(1) == "https://api-7a5qpwzezq-uc.a.run.app"
    assert "AI 사용 1회가 차감됩니다" in app
    assert "외부 AI 이미지 서비스로 전송됩니다" in app
    router = read("backend/routers/preflight_ai_design.py")
    assert '"/ai-design-maker/cover-background"' in router


def test_paper_thickness_matches_the_spine_calculator():
    papers = dict(re.findall(r"(\w+): \['[^']+', (\.\d+)\]", read("js/cover-studio/model.js")))
    calculator = dict(re.findall(r"(\w+):\s+\{ label: '[^']+', family: '[^']+', gsm: \d+,\s+caliper: ([\d.]+)",
                                 read("js/print-checker/spine-calculator-v2.js")))
    assert len(papers) == 9
    for key, thickness in papers.items():
        assert float(thickness) == float(calculator[key]), key


def test_bleed_tool_is_protected_like_the_cover_program():
    for path in ("js/app-boot-guard.js", "js/firebase-config.js", "js/sw-register.js"):
        assert "/ai-design-maker/bleed.html" in read(path), path
    assert '"ai-design-maker/bleed.html"' in read("scripts/inject_boot_guard.py")
    assert "'design-bleed'" in read("js/program-manuals/home-modal.js")


def test_manual_describes_the_new_program():
    manual = read("js/program-manuals/ai-design-maker.js")
    for marker in ("name:'표지 디자인 제작'", "앞표지와 뒷표지를 따로 작업하기", "책등", "색이 전송됩니다",
                   "이미 완성된 파일에 도련만 추가하기", "RGB로 저장합니다", "label:'내 프롬프트'", "title:'표지 디자인 고르기'", "단색으로 정확히", "30개까지 보관"):
        assert marker in manual
