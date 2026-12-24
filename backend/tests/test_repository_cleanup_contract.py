from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]


def read(relative: str) -> str:
    return (ROOT / relative).read_text(encoding="utf-8")


def test_retired_runtime_surfaces_stay_removed():
    retired = (
        "design-editor/index.html",
        "design-editor/general.html",
        "document-editor/index.html",
        "image-editor/index.html",
        "js/design-editor/core-runtime.js",
        "js/design-editor/shell-runtime.js",
        "js/design-editor/app.js",
        "js/design-editor/output.js",
        "js/print-checker/simple-editor.js",
        "css/print-checker-simple-editor.css",
        "js/program-registry.js",
        "js/cover-jspdf-loader.js",
        "reset-cache.html",
        "booklet/index.html",
    )
    for relative in retired:
        assert not (ROOT / relative).exists(), relative



def test_retired_usage_quota_runtime_stays_removed():
    retired = (
        "js/pdf-daily-free.js",
        "js/admin-pdf-usage-settings.js",
        "js/admin-program-usage-settings.js",
        "js/program-usage-catalog.js",
        "js/program-usage-output-guard.js",
        "tests/browser/pdf-daily-free-smoke.html",
        "tests/browser/pdf-daily-free-config-smoke.html",
        "tests/browser/pdf-daily-free-admin-smoke.html",
        "tests/browser/admin-pdf-usage-settings-smoke.html",
        "tests/browser/program-usage-output-guard-smoke.html",
        "tests/browser/print-checker-defaults-daily-free-smoke.html",
        "scripts/run_workspace_smoke.mjs",
    )
    for relative in retired:
        assert not (ROOT / relative).exists(), relative

def test_app_addresses_only_redirect():
    apps_html = read("apps/index.html")
    assert "/print-checker?product=" in apps_html
    assert "/pdf-editor/?app=layout" in apps_html
    assert "design-editor/general" not in apps_html
    for retired_shell in ("css/studio-app-shell.css", "js/studio-app-shell.js", "js/modular-app-access.js"):
        assert not (ROOT / retired_shell).exists(), retired_shell


def test_retired_cover_entrypoint_redirects_without_old_pdf_runtime():
    html = read("perfect-binding-cover/index.html")

    assert "location.replace('/print-checker?product=cover')" in html
    assert 'http-equiv="refresh"' in html
    assert not (ROOT / "js" / "cover-jspdf-loader.js").exists()
    assert not (ROOT / "js" / "design-editor" / "output.js").exists()


def test_current_docs_describe_removed_design_runtime_as_retired():
    readme = read("README.md")
    structure = read("PROGRAM_STRUCTURE.md")

    assert "과거 `design-editor`, `document-editor`, `image-editor`, `simple-editor` 런타임은 운영 트리에서 제거" in readme
    assert "`design-editor`, `document-editor`, `image-editor`, `simple-editor` 런타임은 운영 트리에 존재하지 않습니다." in structure
    assert "Node.js 24" in readme
    assert "firebase-tools@15.28.1" in readme
