#!/usr/bin/env python3
"""Verify a deployed Program Studio site from an end user's HTTP path."""
from __future__ import annotations

import argparse
import json
import re
import sys
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Callable
from urllib.error import HTTPError, URLError
from urllib.parse import urljoin, urlparse
from urllib.request import Request, urlopen


ROOT = Path(__file__).resolve().parents[1]
DEFAULT_BASE_URL = "https://program-tool.web.app"
USER_AGENT = "ProgramStudioDeploymentSmoke/1.0"
RUNTIME_ENTRY_PATTERN = re.compile(
    r"\{\s*id\s*:\s*['\"]([^'\"]+)['\"]\s*,\s*src\s*:\s*['\"]([^'\"]+)['\"]"
)


class SmokeFailure(RuntimeError):
    """Raised when a deployed endpoint does not satisfy its contract."""


@dataclass(frozen=True)
class HttpResult:
    url: str
    status: int
    headers: dict[str, str]
    body: bytes

    @property
    def text(self) -> str:
        return self.body.decode("utf-8", errors="replace")


def _normalize_base_url(value: str) -> str:
    base_url = str(value or "").strip()
    if not base_url.startswith(("https://", "http://")):
        raise SmokeFailure("배포 주소는 http:// 또는 https://로 시작해야 합니다.")
    return base_url.rstrip("/") + "/"


def _fetch(base_url: str, path: str, timeout: float) -> HttpResult:
    url = urljoin(base_url, path.lstrip("/"))
    request = Request(
        url,
        headers={
            "User-Agent": USER_AGENT,
            "Cache-Control": "no-cache",
            "Pragma": "no-cache",
        },
    )
    try:
        with urlopen(request, timeout=timeout) as response:
            body = response.read()
            return HttpResult(
                url=response.geturl(),
                status=int(response.status),
                headers={key.lower(): value for key, value in response.headers.items()},
                body=body,
            )
    except HTTPError as error:
        body = error.read() if error.fp else b""
        raise SmokeFailure(f"{url} 요청 실패: HTTP {error.code} {body[:200]!r}") from error
    except URLError as error:
        raise SmokeFailure(f"{url} 연결 실패: {error.reason}") from error


def _require_status_ok(result: HttpResult) -> None:
    if result.status != 200:
        raise SmokeFailure(f"{result.url} 응답 상태가 200이 아닙니다: {result.status}")


def _require_text(result: HttpResult, *needles: str) -> None:
    _require_status_ok(result)
    missing = [needle for needle in needles if needle not in result.text]
    if missing:
        raise SmokeFailure(f"{result.url} 응답에서 필수 문구를 찾지 못했습니다: {missing}")


def _require_absent_text(result: HttpResult, *needles: str) -> None:
    _require_status_ok(result)
    leaked = [needle for needle in needles if needle in result.text]
    if leaked:
        raise SmokeFailure(f"{result.url} 응답에 금지된 일반 배치 편집기 문구가 남아 있습니다: {leaked}")


def _require_path_preserved(result: HttpResult, expected_path: str) -> None:
    _require_status_ok(result)
    actual_path = urlparse(result.url).path.rstrip("/") or "/"
    normalized_expected = expected_path.rstrip("/") or "/"
    if actual_path != normalized_expected:
        raise SmokeFailure(
            f"전용 경로가 다른 주소로 이동했습니다: expected={normalized_expected!r}, actual={actual_path!r}"
        )


def _require_same_origin_frame_headers(result: HttpResult) -> None:
    _require_status_ok(result)
    frame_option = result.headers.get("x-frame-options", "")
    csp = result.headers.get("content-security-policy", "")
    failures: list[str] = []
    if frame_option.upper() != "SAMEORIGIN":
        failures.append(f"x-frame-options={frame_option!r}")
    if "frame-ancestors 'self'" not in csp.lower():
        failures.append(f"content-security-policy={csp!r}")
    if failures:
        raise SmokeFailure(f"{result.url} 동일 출처 iframe 허용 헤더가 올바르지 않습니다: {', '.join(failures)}")


def _require_security_headers(result: HttpResult) -> None:
    _require_status_ok(result)
    required = {
        "strict-transport-security": "max-age=",
        "content-security-policy": "default-src 'self'",
        "x-content-type-options": "nosniff",
        "x-frame-options": "SAMEORIGIN",
    }
    failures: list[str] = []
    for header, expected in required.items():
        actual = result.headers.get(header, "")
        if expected.lower() not in actual.lower():
            failures.append(f"{header}={actual!r}")
    if failures:
        raise SmokeFailure(f"{result.url} 보안 헤더가 올바르지 않습니다: {', '.join(failures)}")
    _require_same_origin_frame_headers(result)


def _require_version(result: HttpResult, expected_version: str) -> None:
    _require_status_ok(result)
    try:
        payload = json.loads(result.text)
    except json.JSONDecodeError as error:
        raise SmokeFailure(f"{result.url} 버전 JSON을 읽을 수 없습니다.") from error
    actual = str(payload.get("version") or "").strip()
    if actual != expected_version:
        raise SmokeFailure(f"배포 버전 불일치: deployed={actual!r}, expected={expected_version!r}")


def _require_health(result: HttpResult) -> None:
    _require_status_ok(result)
    try:
        payload = json.loads(result.text)
    except json.JSONDecodeError as error:
        raise SmokeFailure(f"{result.url} 상태 JSON을 읽을 수 없습니다.") from error
    if payload.get("status") != "ok":
        raise SmokeFailure(f"{result.url} 상태가 ok가 아닙니다: {payload!r}")


def _require_javascript_asset(result: HttpResult) -> None:
    _require_status_ok(result)
    content_type = result.headers.get("content-type", "").lower()
    text = result.text.lstrip()
    if "javascript" not in content_type:
        raise SmokeFailure(f"{result.url} JavaScript MIME이 올바르지 않습니다: {content_type!r}")
    if not text or text.lower().startswith(("<!doctype html", "<html")):
        raise SmokeFailure(f"{result.url} 응답이 JavaScript 본문이 아닙니다.")


def _runtime_assets_from_file(relative_path: str, label: str) -> list[tuple[str, str]]:
    source_path = ROOT / relative_path
    source = source_path.read_text(encoding="utf-8")
    entries = RUNTIME_ENTRY_PATTERN.findall(source)
    if not entries:
        raise SmokeFailure(f"{label} canonical runtime manifest가 비어 있습니다: {relative_path}")
    ids = [entry[0] for entry in entries]
    paths = [entry[1] for entry in entries]
    if len(ids) != len(set(ids)):
        raise SmokeFailure(f"{label} runtime manifest에 중복 script id가 있습니다.")
    if len(paths) != len(set(paths)):
        raise SmokeFailure(f"{label} runtime manifest에 중복 자산 경로가 있습니다.")
    return entries


def pdf_editor_runtime_assets() -> list[tuple[str, str]]:
    return _runtime_assets_from_file(
        "js/pdf-editor/route-runtime.js",
        "PDF 배치 편집기",
    )


def advanced_editor_runtime_assets() -> list[tuple[str, str]]:
    return [
        ("advanced-app", "/js/pdf-editor-advanced/app.js"),
        ("advanced-state", "/js/pdf-editor-advanced/state.js"),
        ("advanced-preview", "/js/pdf-editor-advanced/preview.js"),
        ("advanced-api", "/js/pdf-editor-advanced/api.js"),
    ]


def _require_runtime_assets(
    base_url: str,
    timeout: float,
    *,
    label: str,
    entries: list[tuple[str, str]],
) -> None:
    for script_id, path in entries:
        try:
            _require_javascript_asset(_fetch(base_url, path, timeout))
        except SmokeFailure as error:
            raise SmokeFailure(f"{label} runtime 자산 실패: {script_id} {path}: {error}") from error


def _require_pdf_editor_runtime_assets(base_url: str, timeout: float) -> None:
    _require_runtime_assets(
        base_url,
        timeout,
        label="PDF 배치 편집기",
        entries=pdf_editor_runtime_assets(),
    )


def _require_advanced_editor_runtime_assets(base_url: str, timeout: float) -> None:
    _require_runtime_assets(
        base_url,
        timeout,
        label="PDF편집",
        entries=advanced_editor_runtime_assets(),
    )


def expected_version_from_repository() -> str:
    data = json.loads((ROOT / "version.json").read_text(encoding="utf-8"))
    version = str(data.get("version") or "").strip()
    if not version:
        raise SmokeFailure("version.json에 배포 버전이 없습니다.")
    return version


def _retry(label: str, operation: Callable[[], None], *, attempts: int, delay_seconds: float) -> None:
    last_error: Exception | None = None
    for attempt in range(1, attempts + 1):
        try:
            operation()
            print(f"PASS {label}")
            return
        except Exception as error:  # noqa: BLE001 - report the final deployment failure
            last_error = error
            print(f"RETRY {label} ({attempt}/{attempts}): {error}", file=sys.stderr)
            if attempt < attempts:
                time.sleep(delay_seconds)
    raise SmokeFailure(f"{label} 최종 실패: {last_error}") from last_error


def run_smoke_checks(
    base_url: str,
    *,
    expected_version: str,
    include_api: bool = True,
    attempts: int = 8,
    delay_seconds: float = 5.0,
    timeout: float = 20.0,
) -> None:
    base_url = _normalize_base_url(base_url)

    checks: list[tuple[str, Callable[[], None]]] = [
        (
            "홈 화면 및 보안 헤더",
            lambda: (lambda result: (_require_text(result, "Program Studio"), _require_security_headers(result)))(_fetch(base_url, "/", timeout)),
        ),
        (
            "로그인 화면",
            lambda: _require_text(_fetch(base_url, "/login.html", timeout), "Google로 계속하기", "js/firebase-config.js"),
        ),
        (
            "인쇄물 검토",
            lambda: (
                lambda result: (
                    _require_text(result, "인쇄물 검토", 'data-suite-screen="print-checker"', "/js/print-checker/print-checker.js"),
                    _require_same_origin_frame_headers(result),
                )
            )(_fetch(base_url, "/print-checker", timeout)),
        ),
        (
            "표지 디자인 제작 독립 경로",
            lambda: (
                lambda result: (
                    _require_text(result, "표지 디자인 제작", 'data-program="cover-studio"', "/js/cover-studio/app.js", 'id="viewTabs"', 'id="aiGenerate"', 'id="exportPdf"'),
                    _require_path_preserved(result, "/ai-design-maker"),
                    _require_same_origin_frame_headers(result),
                )
            )(_fetch(base_url, "/ai-design-maker", timeout)),
        ),
        (
            "완성 파일 도련 추가 독립 경로",
            lambda: (
                lambda result: (
                    _require_text(result, "완성 파일 도련 추가", 'data-program="design-bleed-enhancer"', "/js/design-bleed-enhancer.js", 'id="fileInput"', 'id="bleedMm"', 'id="saveBtn"'),
                    _require_path_preserved(result, "/ai-design-maker/bleed"),
                    _require_same_origin_frame_headers(result),
                )
            )(_fetch(base_url, "/ai-design-maker/bleed", timeout)),
        ),
        (
            "PDF편집 독립 경로",
            lambda: (
                lambda result: (
                    _require_text(result, "PDF편집", "data-pdf-advanced-standalone=\"1\"", "/js/pdf-editor-advanced/app.js", "js/app-boot-guard.js"),
                    _require_absent_text(result, "/js/pdf-editor/core-runtime.js", "/js/pdf-editor/advanced-runtime.js", "N-up 배치", "소책자 배치"),
                    _require_path_preserved(result, "/pdf-editor-advanced"),
                    _require_same_origin_frame_headers(result),
                )
            )(_fetch(base_url, "/pdf-editor-advanced", timeout)),
        ),
        (
            "PDF 유틸리티",
            lambda: _require_text(_fetch(base_url, "/pdf-suite/", timeout), "PDF 유틸리티", 'data-suite-screen="pdf-tools"', "/js/pdf-suite/workspace.js"),
        ),
        (
            "PDF 배치·소책자",
            lambda: _require_text(_fetch(base_url, "/pdf-editor/", timeout), "PDF 배치", 'data-suite-screen="pdf-layout"', 'id="pdfBookletModeBtn"'),
        ),
        (
            "스마트 인쇄배치",
            lambda: _require_text(_fetch(base_url, "/smart-print-layout", timeout), "스마트 인쇄배치", 'data-suite-screen="smart-print"'),
        ),
        (
            "이전 검사 주소 이동",
            lambda: (
                lambda result: (
                    _require_text(result, 'data-suite-screen="pdf-tools"'),
                    _require_path_preserved(result, "/pdf-suite"),
                )
            )(_fetch(base_url, "/pdf-preflight/", timeout)),
        ),
        ("PDF 배치 편집기 canonical 런타임 자산", lambda: _require_pdf_editor_runtime_assets(base_url, timeout)),
        ("PDF편집 독립 런타임 자산", lambda: _require_advanced_editor_runtime_assets(base_url, timeout)),
        (
            "레거시 표지 호환 경로",
            lambda: (
                lambda result: (
                    _require_text(result, "책표지", "Program Studio"),
                    _require_same_origin_frame_headers(result),
                )
            )(_fetch(base_url, "/perfect-binding-cover/", timeout)),
        ),
        ("배포 버전", lambda: _require_version(_fetch(base_url, "/version.json", timeout), expected_version)),
    ]
    if include_api:
        checks.append(("Functions 상태", lambda: _require_health(_fetch(base_url, "/api/health", timeout))))

    for label, operation in checks:
        _retry(label, operation, attempts=max(1, attempts), delay_seconds=max(0.0, delay_seconds))


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-url", default=DEFAULT_BASE_URL)
    parser.add_argument("--expected-version", default=None)
    parser.add_argument("--skip-api", action="store_true")
    parser.add_argument("--attempts", type=int, default=8)
    parser.add_argument("--delay-seconds", type=float, default=5.0)
    parser.add_argument("--timeout", type=float, default=20.0)
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    expected_version = args.expected_version or expected_version_from_repository()
    try:
        run_smoke_checks(
            args.base_url,
            expected_version=expected_version,
            include_api=not args.skip_api,
            attempts=args.attempts,
            delay_seconds=args.delay_seconds,
            timeout=args.timeout,
        )
    except SmokeFailure as error:
        print(f"DEPLOYMENT SMOKE FAILED: {error}", file=sys.stderr)
        return 1
    print("DEPLOYMENT SMOKE PASSED")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
