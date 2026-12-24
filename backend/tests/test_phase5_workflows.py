from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]; HOME=ROOT/"index.html"; ADMIN=ROOT/"js"/"admin-workflow-v2.js"
def test_home_workspace_is_static_searchable_and_has_only_live_programs():
 text=HOME.read_text(encoding="utf-8")
 for marker in ('data-home-static-professional="1"',"스마트 인쇄배치","표지 디자인 제작","PDF N-UP 배치","PDF 소책자·중철 배치","PDF편집","PDF 유틸리티","search","prog-card"): assert marker in text
 for retired in ("디자인 편집기","문서 편집기","이미지 편집기"): assert retired not in text
def test_admin_workflow_supports_approval_only_bulk_changes():
 text=ADMIN.read_text(encoding="utf-8")
 for marker in ("admin-member-select","applyBulk","data-bulk-status=\"approved\"","data-bulk-status=\"suspended\"","계정을 이용 중지할까요?","button.disabled=busy||selected.size===0","window.ProgramAccess?.clearCache?.(id)"): assert marker in text
 for retired in ("data-bulk-plan","applyBulk('plan'","FREE","PRO","program_usage_limits"): assert retired not in text
 assert "setInterval(" not in text
def test_admin_bulk_update_reuses_firestore_without_replacing_existing_admin_renderer():
 text=ADMIN.read_text(encoding="utf-8"); assert "window.db.collection('user_permissions').doc(id).set" in text and "$('refreshBtn')?.click()" in text
 for marker in ("function row(","function renderMembers(","function loadMembers("): assert marker not in text
