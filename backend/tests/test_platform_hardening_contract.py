import re
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]


def text(relative: str) -> str:
    return (ROOT / relative).read_text(encoding="utf-8")


def executable_js(relative: str) -> str:
    source = text(relative)
    source = re.sub(r"/\*.*?\*/", "", source, flags=re.S)
    source = re.sub(r"//[^\n]*", "", source)
    return source


def test_functions_and_storage_transfer_limits_stay_cost_bounded():
    main = text("backend/main.py")
    rules = text("storage.rules")
    session = text("js/pdf-editor/session-save-safety.js")
    transfer = text("js/pdf-editor/transfer-limit-guard.js")

    assert "PDF_STORAGE_FILE_BYTES = 500 * MIB" in main
    assert "PDF_STORAGE_TOTAL_BYTES = 800 * MIB" in main
    assert "PDF_UTILITY_FILE_BYTES = 500 * MIB" in main
    assert "PDF_UTILITY_TOTAL_BYTES = 800 * MIB" in main
    assert 'schedule="every 1 hours"' in main
    assert "TEMP_OBJECT_RETENTION_HOURS = 24" in main
    assert "timedelta(hours=TEMP_OBJECT_RETENTION_HOURS)" in main
    assert 'TEMP_OBJECT_PREFIXES = ("pdf_temp/", "preflight_temp/", "pdf_results/")' in main
    assert 'schedule="every 24 hours"' in main
    assert "MAX_SAVED_AI_DESIGNS = 100" in main
    assert "ORPHAN_GRACE_HOURS = 24" in main
    assert '_delete_old_orphans(bucket, "ai_design_gallery/", gallery_paths, cutoff)' in main
    assert "validPdfUpload(524288000)" in rules
    assert "validPdfUpload(524288000)" in rules
    assert "MAX_FILE_BYTES = 500 * 1024 * 1024" in session
    assert "MAX_SESSION_BYTES = 800 * 1024 * 1024" in session
    assert "MAX_FILE_BYTES = 500 * 1024 * 1024" in transfer
    assert "MAX_SESSION_FILE_BYTES = 500 * 1024 * 1024" in transfer
    assert "MAX_WORKSPACE_TOTAL_BYTES = 800 * 1024 * 1024" in transfer
    assert "MAX_SESSION_TOTAL_BYTES = 800 * 1024 * 1024" in transfer


def test_version_observer_does_not_own_pdf_runtime_modules():
    observer = executable_js("js/app-version.js")
    route = text("js/pdf-editor/route-runtime.js")

    route_owned_ids = (
        "pdfEditorTransferLimitGuardScriptV1",
        "pdfDividerLocalImageUploadScriptV1",
        "pdfEditorFinalCheckScriptV1",
        "pdfEditorSpreadSplitScriptV1",
        "pdfBookletSheetPreviewScriptV1",
    )
    for script_id in route_owned_ids:
        assert script_id in route
        assert script_id not in observer

    assert "aiDesignFeatureGateScriptV1" not in observer
    assert "ai-design-feature-gate.js" not in observer


def test_deployment_smoke_reads_canonical_manifests_not_legacy_comments():
    smoke = text("scripts/smoke_deployment.py")
    assert '"js/pdf-editor/route-runtime.js"' in smoke
    assert "DESIGN_EDITOR_RUNTIME_SCRIPTS" not in smoke
    assert "pdf_editor_runtime_assets" in smoke


def test_protected_pages_are_revealed_only_after_access_is_confirmed():
    boot = text("js/app-boot-guard.js")
    assert "if(!access){retryApprovalWait();return;}" in boot
    assert "clearTimeout(failClosedTimer)" in boot
    assert "waitForDesignFunctionalReady" not in boot
    assert "DesignEditorApp" not in boot
    assert "root.dataset.bootGate='access-only'" not in boot


def test_design_metadata_is_bound_to_owner_and_project_path():
    rules = text("firestore.rules")
    assert "validDesignProjectMetadata(uid, projectId)" in rules
    assert "'^design_projects/' + uid + '/' + projectId + '/" in rules


def test_saved_session_storage_requires_owner_metadata():
    rules = text("storage.rules")
    session = text("js/pdf-editor/session-save-safety.js")
    for marker in (
        "request.resource.metadata.ownerUid == userId",
        "request.resource.metadata.purpose == 'pdf-session-source'",
        "request.resource.metadata.sessionId == sessionId",
    ):
        assert marker in rules
    for marker in (
        "ownerUid: user.uid",
        "purpose: 'pdf-session-source'",
        "sessionId,",
    ):
        assert marker in session


def test_quota_cleanup_drops_firestore_reference_before_blob_deletion():
    main = text("backend/main.py")
    delete_document = main.index("snapshot.reference.delete()")
    delete_blobs = main.index("_delete_blob_paths(bucket, paths)", delete_document)
    assert delete_document < delete_blobs
    assert "referenced.update(paths)" in main[delete_document:delete_blobs]
