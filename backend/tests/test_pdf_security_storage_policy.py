from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
API = (ROOT / "js/api.js").read_text(encoding="utf-8")
ROUTER = (ROOT / "backend/routers/pdf_large_security.py").read_text(encoding="utf-8")
STORAGE_RULES = (ROOT / "storage.rules").read_text(encoding="utf-8")


def compact(value: str) -> str:
    return "".join(value.split())


def test_generic_pdf_tool_direct_limit_remains_unchanged():
    assert "20 * 1024 * 1024" in API
    assert "PDF 도구는 20MB 이하 파일만 지원합니다." in API


def test_backend_and_transient_storage_rules_are_aligned_to_500mb():
    router = compact(ROUTER)
    rules = compact(STORAGE_RULES)
    assert "MAX_FILE_BYTES=500*1024*1024" in router
    assert '@pdf_large_security_bp.route("/security-storage",methods=["POST"])' in router
    assert 'operationnotin{"encrypt","decrypt"}' in router
    assert "validPdfUpload(524288000)" in rules
    assert "validPdfUpload(524288000)" in rules
