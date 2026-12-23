from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def test_design_studio_keeps_detailed_review_route_and_ai_generator():
    review_html = (ROOT / "print-checker" / "index.html").read_text(encoding="utf-8")
    bleed_html = (ROOT / "ai-design-maker" / "bleed.html").read_text(encoding="utf-8")
    ai_js = (ROOT / "js" / "cover-studio" / "ai.js").read_text(encoding="utf-8")

    assert "<title>인쇄파일 검토 · Program Studio</title>" in review_html
    assert "design-cover-maker.js" not in review_html
    assert "design-cover-maker.css" not in review_html
    assert "<title>완성 파일 도련 추가 · Program Studio</title>" in bleed_html
    assert "/api/preflight/ai-design-maker/cover-background" in ai_js
    assert "/js/design-bleed-enhancer.js?v=20261223-1" in bleed_html
    assert "/api/preflight/ai-design/cover-image" not in ai_js


def test_standalone_cover_endpoint_is_registered():
    router = (ROOT / "backend" / "routers" / "preflight_ai_design.py").read_text(encoding="utf-8")
    assert '@blueprint.route("/ai-design-maker/cover-background", methods=["POST"])' in router
    assert "Standalone AI design maker cover generation failed" in router


def test_home_launches_integrated_design_studio_as_one_program():
    launcher = (ROOT / "js" / "pdf-suite-home-launcher.js").read_text(encoding="utf-8")
    assert "name:'표지 디자인 제작'" in launcher
    assert "name:'인쇄파일 검토'" not in launcher
    assert "url:'ai-design-maker/'" in launcher
    assert (ROOT / "print-checker" / "index.html").exists()


def test_ai_design_maker_bypasses_hosting_timeout_and_uses_shared_sidebar_actions():
    ai_js = (ROOT / "js" / "cover-studio" / "ai.js").read_text(encoding="utf-8")
    sidebar_js = (ROOT / "js" / "program-sidebar-actions.js").read_text(encoding="utf-8")
    firebase = (ROOT / "firebase.json").read_text(encoding="utf-8")
    main_py = (ROOT / "backend" / "main.py").read_text(encoding="utf-8")

    assert "fetch((deployed(location.hostname) ? DIRECT_ORIGIN : '') + PATH" in ai_js
    assert "AI 디자인을 만들지 못했습니다. 잠시 후 다시 시도해 주세요. (${response.status})" in ai_js
    assert "AI 서버에 연결하지 못했습니다" in ai_js
    assert "return 'ai-design-maker'" in sidebar_js
    assert "function mountAiDesignMaker()" in sidebar_js
    assert "aiDesignSessionSaveBtn" in sidebar_js
    assert "aiDesignSessionLoadBtn" in sidebar_js
    assert "https://*.a.run.app" in firebase
    assert "timeout_sec=600" in main_py


def test_ai_design_maker_common_sidebar_no_longer_depends_on_header():
    sidebar_js = (ROOT / "js" / "program-sidebar-actions.js").read_text(encoding="utf-8")

    assert "document.getElementById('aiDesignHomeBtn')" in sidebar_js
    assert "document.createElement('a')" in sidebar_js
    assert "document.createElement('button')" in sidebar_js
    assert ".maker-header .home-link" not in sidebar_js
    assert "unified-sidebar-actions-v3" in sidebar_js


def test_ai_design_maker_exposes_custom_other_purpose_preset():
    ai_js = (ROOT / "js" / "cover-studio" / "ai.js").read_text(encoding="utf-8")

    assert "other: ['자유', '특정 문서 유형에 제한되지 않는 표지입니다. 사용자 요청을 가장 우선해서" in ai_js


def test_ai_design_maker_guardrails_preserve_professional_style_diversity():
    ai_js = (ROOT / "js" / "cover-studio" / "ai.js").read_text(encoding="utf-8")
    backend = (ROOT / "backend/services/ai_cover_image.py").read_text(encoding="utf-8")
    assert "Do not force pale colors, blue waves, photography or a geometric template" in backend
    assert "additional_prompt: ai.request" in ai_js
    assert "visual_direction: direction.join" in ai_js
