from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def read(path: str) -> str:
    return (ROOT / path).read_text(encoding="utf-8")


def test_admin_member_workflow_is_status_only():
    html = read("admin.html")
    js = read("js/admin-workflow-v2.js")

    for marker in ("회원 관리", "승인된 회원", "이용 중지"):
        assert marker in html or marker in js

    for retired in ("planFilter", "mPro", "data-plan", "FREE", "PRO 구독"):
        assert retired not in html


def test_admin_page_is_centred_under_a_top_menu():
    html, css = read("admin.html"), read("css/site-pages.css")
    assert '<aside class="side"' not in html
    assert html.count('class="navbtn') == 4 and '<nav class="admin-nav"' in html
    assert ".admin-in{width:100%;max-width:1400px;margin:0 auto" in css
    for marker in ('id="pendingMembers"', 'id="dashCostBars"', 'id="dashMeters"', 'id="memberFilter" role="group"'):
        assert marker in html, marker


def test_admin_bulk_actions_only_change_approval_status():
    js = read("js/admin-workflow-v2.js")
    assert 'data-bulk-status="approved"' in js
    assert 'data-bulk-status="suspended"' in js
    assert "data-bulk-plan" not in js
    assert "applyBulk('plan'" not in js
    assert "user_permissions" in js


def test_admin_usage_limit_modules_stay_removed():
    html = read("admin.html")
    for path in (
        "js/admin-pdf-usage-settings.js",
        "js/admin-program-usage-settings.js",
    ):
        assert not (ROOT / path).exists(), path

    assert "adminProgramUsageNav" not in html
    assert "programusage" not in html
    assert "program_usage_limits" not in html
