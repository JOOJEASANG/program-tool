"""User-uploaded print artwork bleed extension (PDF / JPG / PNG / WEBP)."""
from __future__ import annotations

import json
import logging
import re
import tempfile
from pathlib import Path

from flask import Blueprint, Response, request

from routers.preflight import _deliver_pdf_response, _error, _request_id, _safe_pdf_name
from services.design_bleed_extension import ALLOWED_EXTENSIONS, ai_page_count, extend_print_bleed
from services.ai_bleed_outpainting import outpaint_bleed
from services.ai_cover_image import AiCoverImageError
from services.ai_usage_guard import AiUsageGuardError, guard_ai_usage
from services.ai_usage_metrics import record_image_generation
from utils.auth import require_auth
from utils.storage import get_bucket

design_bleed_bp = Blueprint("design_bleed", __name__)
logger = logging.getLogger(__name__)
MAX_DIRECT = 20 * 1024 * 1024
MAX_STAGED = 100 * 1024 * 1024
SESSION = re.compile(r"^[A-Za-z0-9_-]{8,40}$")
SOURCE_NAME = re.compile(r"^source[.](pdf|jpg|jpeg|png|webp)$")
# Whitelist maps external object names onto internal literal filenames.
SAFE_SOURCE_NAMES = {
    "source.pdf": "source.pdf",
    "source.jpg": "source.jpg",
    "source.jpeg": "source.jpeg",
    "source.png": "source.png",
    "source.webp": "source.webp",
}


def _params() -> dict:
    try:
        data = request.get_json(silent=True) if request.is_json else json.loads(request.form.get("params") or "{}")
    except (ValueError, TypeError):
        data = {}
    if request.is_json:
        data = (data or {}).get("params") or {}
    return data if isinstance(data, dict) else {}


def _optional_mm(value):
    if value is None or str(value).strip() == "":
        return None
    try:
        return float(value)
    except (TypeError, ValueError) as exc:
        raise ValueError("완성 크기와 도련을 숫자로 입력해 주세요.") from exc


def _run(uid: str, filename: str, source, *, storage_result: bool = False):
    try:
        params = _params()
        edge_mode = str(params.get("edge_mode") or "mirror")
        quality = str(params.get("ai_quality") or "low")
        side = str(params.get("ai_side") or "all")
        direction = str(params.get("ai_direction") or "").strip()
        if edge_mode == "ai":
            if quality not in {"low", "medium", "high"}:
                raise ValueError("AI 품질을 다시 선택해 주세요.")
            if side not in {"all", "top", "bottom", "left", "right"}:
                raise ValueError("AI 확장할 가장자리를 다시 선택해 주세요.")
            if len(direction) > 200:
                raise ValueError("AI 배경 설명은 최대 200자까지 입력해 주세요.")

        def run_extension():
            ai_processor = None
            if edge_mode == "ai":
                # The callable runs once per PDF page. Only generated pixels in
                # the outside BleedBox are composited over the original vector page.
                def ai_processor(image, bleed, width, height):
                    generated = outpaint_bleed(
                        image, bleed, width, height,
                        uid=uid, quality=quality, direction=direction,
                    )
                    # Each page is one paid call; record it even if a later page fails.
                    record_image_generation({
                        "model": "gpt-image-2",
                        "geometry": {"quality_mode": "high" if quality == "high" else "standard"},
                    })
                    return generated
            return extend_print_bleed(
                source,
                filename=filename,
                trim_width_mm=_optional_mm(params.get("trim_width_mm")),
                trim_height_mm=_optional_mm(params.get("trim_height_mm")),
                bleed_mm=_optional_mm(params.get("bleed_mm", 3)),
                edge_mode=edge_mode,
                fit_mode=str(params.get("fit_mode") or "contain"),
                ai_processor=ai_processor,
                ai_side=side,
            )
        if edge_mode == "ai":
            # Rejects unreadable or oversized files before any usage is reserved.
            pages = ai_page_count(source, filename)
            with guard_ai_usage(uid, "image", units=pages):
                result = run_extension()
        else:
            result = run_extension()
    except AiUsageGuardError as exc:
        public = {
            "AI_REQUEST_IN_PROGRESS": "이미 진행 중인 AI 작업이 있습니다.",
            "AI_REQUEST_RATE_LIMITED": "AI 요청이 많습니다. 잠시 후 다시 시도해 주세요.",
            "AI_SERVICE_BUDGET_EXHAUSTED": "AI 사용 예산 한도에 도달했습니다.",
            "AI_GUARD_UNAVAILABLE": "AI 사용 권한을 확인하지 못했습니다.",
        }
        response = _error(public.get(exc.code, "AI 이용 제한으로 처리하지 못했습니다."),
                          exc.status_code, exc.code)
        if exc.retry_after:
            response.headers["Retry-After"] = str(exc.retry_after)
        return response
    except AiCoverImageError as exc:
        public = {
            "OPENAI_API_KEY_MISSING": "관리자가 AI 이미지 API 키를 설정해야 사용할 수 있습니다.",
            "OPENAI_AUTH_FAILED": "AI 이미지 API 설정과 접근 권한을 확인해 주세요.",
            "OPENAI_RATE_LIMIT": "AI 이미지 사용량 한도에 도달했습니다.",
            "OPENAI_IMAGE_REQUEST_INVALID": "AI 도련 입력을 확인해 주세요.",
            "OPENAI_IMAGE_TIMEOUT": "AI 이미지 응답이 지연되었습니다. 다시 시도해 주세요.",
            "OPENAI_IMAGE_UNAVAILABLE": "AI 이미지 결과를 받아오지 못했습니다.",
            "OPENAI_IMAGE_MODEL_UNAVAILABLE": "현재 프로젝트에서 AI 이미지 모델을 사용할 수 없습니다.",
        }
        return _error(public.get(exc.code, "AI 도련 생성 요청에 실패했습니다."),
                      exc.status_code, exc.code)
    except ValueError as exc:
        return _error(str(exc), 400, "DESIGN_BLEED_INVALID")
    except Exception:
        logger.exception("Design bleed generation failed request_id=%s", _request_id())
        return _error("도련을 생성하는 중 오류가 발생했습니다.", 500, "DESIGN_BLEED_INTERNAL")

    outfile = _safe_pdf_name(filename, "bleed")
    response = Response(
        result.pdf, mimetype="application/pdf", headers={
            "Content-Disposition": f'attachment; filename="{outfile}"',
            "X-Design-Bleed-Pages": str(result.page_count),
            "X-Design-Bleed-Trim": f"{result.trim_width_mm}x{result.trim_height_mm}mm",
            "X-Design-Bleed-MM": str(result.bleed_mm),
            "Access-Control-Expose-Headers": (
                "X-Design-Bleed-Pages, X-Design-Bleed-Trim, X-Design-Bleed-MM, Content-Disposition"
            ),
            "X-Request-ID": _request_id(),
        },
    )
    return _deliver_pdf_response(
        uid, response, filename=outfile, source="design-bleed-enhancer",
        force_storage=storage_result,
    )


@design_bleed_bp.route("/extend", methods=["POST"])
@require_auth
def extend_direct(uid):
    uploaded = request.files.get("file")
    if uploaded is None:
        return _error("원본 파일을 업로드해 주세요.", 400, "DESIGN_BLEED_FILE_REQUIRED")
    filename = uploaded.filename or "design.pdf"
    if Path(filename).suffix.lower() not in ALLOWED_EXTENSIONS:
        return _error("PDF, JPG, PNG, WEBP만 지원합니다.", 400, "DESIGN_BLEED_FORMAT")
    data = uploaded.read(MAX_DIRECT + 1)
    if len(data) > MAX_DIRECT:
        return _error("20MB보다 큰 파일은 대용량 업로드로 처리해 주세요.", 413, "DESIGN_BLEED_TOO_LARGE")
    if not data:
        return _error("비어 있는 파일입니다.", 400, "DESIGN_BLEED_EMPTY")
    return _run(uid, filename, data)


@design_bleed_bp.route("/extend-storage", methods=["POST"])
@require_auth
def extend_storage(uid):
    data = request.get_json(silent=True) or {}
    storage_path = str(data.get("storage_path") or "")
    prefix = f"preflight_temp/{uid}/"
    parts = storage_path.split("/")
    if (not storage_path.startswith(prefix) or len(parts) != 4 or
            not SESSION.fullmatch(parts[2]) or not SOURCE_NAME.fullmatch(parts[3])):
        return _error("업로드 파일에 접근할 권한이 없습니다.", 403, "DESIGN_BLEED_STORAGE_FORBIDDEN")

    safe_filename = SAFE_SOURCE_NAMES.get(parts[3])
    if safe_filename is None:
        return _error("지원하지 않는 원본 파일입니다.", 400, "DESIGN_BLEED_STORAGE_NAME")
    with tempfile.TemporaryDirectory(prefix="design-bleed-") as root:
        # Use a fixed server-side path; the uploaded name is never a filesystem path.
        source = Path(root) / "source.bin"
        try:
            blob = get_bucket().blob(storage_path)
            blob.reload()
            if not 0 < int(blob.size or 0) <= MAX_STAGED:
                return _error("파일은 100MB 이하만 지원합니다.", 413, "DESIGN_BLEED_TOO_LARGE")
            blob.download_to_filename(str(source))
            if not 0 < source.stat().st_size <= MAX_STAGED:
                return _error("파일은 100MB 이하만 지원합니다.", 413, "DESIGN_BLEED_TOO_LARGE")
            return _run(uid, safe_filename, source.read_bytes(), storage_result=True)
        except Exception:
            logger.exception("Design bleed staged upload failed request_id=%s", _request_id())
            return _error("임시 업로드 파일을 처리하지 못했습니다.", 500, "DESIGN_BLEED_STORAGE_ERROR")
        finally:
            try:
                get_bucket().blob(storage_path).delete()
            except Exception:
                logger.warning("Design bleed temp cleanup failed path=%s", storage_path, exc_info=True)
