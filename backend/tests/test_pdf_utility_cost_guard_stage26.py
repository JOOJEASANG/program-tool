from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]
MAIN=ROOT/"backend"/"main.py"; STORAGE_RULES=ROOT/"storage.rules"; DELIVERY=ROOT/"backend"/"utils"/"storage_delivery.py"; SECURITY=ROOT/"backend"/"routers"/"pdf_large_security.py"; SW_REGISTER=ROOT/"js"/"sw-register.js"; INDEX=ROOT/"index.html"; SERVER_JOBS=ROOT/"js"/"pdf-suite"/"server-jobs.js"
def compact(v:str)->str:return "".join(v.split())
def test_pdf_utility_storage_policy_is_500mb_per_file_and_800mb_per_job_while_editor_stays_bounded():
 main=MAIN.read_text(encoding="utf-8"); rules=STORAGE_RULES.read_text(encoding="utf-8")
 for marker in ("PDF_STORAGE_FILE_BYTES = 500 * MIB","PDF_STORAGE_TOTAL_BYTES = 800 * MIB","PDF_UTILITY_FILE_BYTES = 500 * MIB","PDF_UTILITY_TOTAL_BYTES = 800 * MIB","pdf_router.MAX_PDF_FILE_BYTES = PDF_STORAGE_FILE_BYTES","pdf_router.MAX_TOTAL_PDF_BYTES = PDF_STORAGE_TOTAL_BYTES","preflight_router.MAX_STORAGE_PDF_BYTES = PDF_UTILITY_FILE_BYTES","pdf_utility_router.MAX_FILE_BYTES = PDF_UTILITY_FILE_BYTES","pdf_utility_router.MAX_TOTAL_BYTES = PDF_UTILITY_TOTAL_BYTES"): assert marker in main
 assert "validPdfUpload(524288000)" in rules and "validPdfUpload(524288000)" in rules
def test_high_cost_pdf_work_gets_more_memory_but_stays_instance_and_raster_bounded():
 main=MAIN.read_text(encoding="utf-8")
 for marker in ("memory=options.MemoryOption.GB_4","timeout_sec=600","min_instances=0","max_instances=2","pdf_utility_router.MAX_BACKGROUND_PAGES = 100","pdf_utility_router.MAX_BACKGROUND_PIXELS = 90_000_000","pdf_utility_router.BACKGROUND_DPI = 160",'schedule="every 1 hours"',"timedelta(hours=TEMP_OBJECT_RETENTION_HOURS)",'schedule="every 24 hours"',"MAX_SAVED_PDF_SESSIONS = 10","MAX_SAVED_DESIGN_PROJECTS = 8","ORPHAN_GRACE_HOURS = 24"): assert marker in main
def test_generated_pdf_delivery_is_800mb_bounded_and_one_hour_retention():
 source=DELIVERY.read_text(encoding="utf-8")
 for marker in ("RESULT_TTL_HOURS = 1","MAX_RESULT_BYTES = 800 * 1024 * 1024","size_bytes > MAX_RESULT_BYTES","최대 800MB",'"expiration_mode": "scheduled-delete"','"size_bytes": size_bytes'): assert marker in source
def test_large_encrypt_decrypt_uses_500mb_storage_bridge_and_direct_http_remains_small():
 backend=compact(SECURITY.read_text(encoding="utf-8")); bridge=compact(SERVER_JOBS.read_text(encoding="utf-8"))
 for marker in ("MAX_FILE_BYTES=500*1024*1024","MAX_PAGES=2000",'operationnotin{"encrypt","decrypt"}'): assert marker in backend
 assert "TemporaryDirectory" in SECURITY.read_text(encoding="utf-8") and "download_to_filename" in SECURITY.read_text(encoding="utf-8") and 'route("/security-storage"' in SECURITY.read_text(encoding="utf-8")
 for marker in ("constDIRECT_LIMIT=20*1024*1024","constTIMEOUT=9*60*1000","/api/pdf-utility/security-storage"): assert marker in bridge
def test_home_uses_current_pdf_utility_label_without_legacy_sync_overlay():
 loader=SW_REGISTER.read_text(encoding="utf-8"); index=INDEX.read_text(encoding="utf-8")
 assert "PDF 유틸리티" in index; assert not (ROOT/"js"/"home-pdf-utility-name-sync.js").exists(); assert "homePdfUtilityNameSyncScriptV1" not in loader
def test_result_owner_can_delete_temp_output_immediately():
 rules=STORAGE_RULES.read_text(encoding="utf-8"); start=rules.index("match /pdf_results/{userId}/{resultId}/{fileName}"); end=rules.index("match /design_projects/{userId}/{projectId}/{fileName}"); block=rules[start:end]; assert "allow delete: if isOwner(userId);" in block and "allow create, update: if false;" in block