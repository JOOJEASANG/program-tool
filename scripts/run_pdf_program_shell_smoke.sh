#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PORT="${PDF_PROGRAM_SHELL_SMOKE_PORT:-4196}"
OUT_DIR="${PDF_PROGRAM_SHELL_SMOKE_OUT:-$ROOT_DIR/browser-smoke-artifacts}"
SERVER_LOG="$OUT_DIR/pdf-program-shell-smoke-server.log"
PROFILE_DIR="$(mktemp -d)"
BROWSER_TIMEOUT_SECONDS="${PDF_PROGRAM_SHELL_BROWSER_TIMEOUT:-30}"
mkdir -p "$OUT_DIR"

find_browser(){ for candidate in google-chrome google-chrome-stable chromium chromium-browser; do if command -v "$candidate" >/dev/null 2>&1; then command -v "$candidate"; return 0; fi; done; return 1; }
BROWSER="$(find_browser || true)"
if [[ -z "$BROWSER" ]]; then echo "Headless Chrome/Chromium executable not found for PDF program shell smoke." >&2; rm -rf "$PROFILE_DIR"; exit 1; fi

python3 -m http.server "$PORT" --bind 127.0.0.1 --directory "$ROOT_DIR" >"$SERVER_LOG" 2>&1 &
SERVER_PID=$!
cleanup(){ kill "$SERVER_PID" >/dev/null 2>&1 || true; wait "$SERVER_PID" >/dev/null 2>&1 || true; rm -rf "$PROFILE_DIR"; }
trap cleanup EXIT

reset_profile(){ rm -rf "$PROFILE_DIR"; PROFILE_DIR="$(mktemp -d)"; }

wait_for_url(){
  local url="$1"
  for _ in $(seq 1 50); do
    if python3 - "$url" <<'PY' >/dev/null 2>&1
import sys, urllib.request
with urllib.request.urlopen(sys.argv[1], timeout=1) as response:
    raise SystemExit(0 if response.status == 200 else 1)
PY
    then return 0; fi
    sleep 0.1
  done
  return 1
}

browser_dump_once(){
  local url="$1" out="$2" virtual_budget="$3"
  timeout --signal=TERM --kill-after=3s "${BROWSER_TIMEOUT_SECONDS}s" \
    "$BROWSER" \
    --headless=new \
    --disable-gpu \
    --no-sandbox \
    --disable-dev-shm-usage \
    --disable-background-networking \
    --disable-component-update \
    --disable-default-apps \
    --disable-sync \
    --no-first-run \
    --user-data-dir="$PROFILE_DIR" \
    --window-size="${SMOKE_WINDOW:-1440,900}" \
    --virtual-time-budget="$virtual_budget" \
    --dump-dom "$url" >"$out"
}

browser_dump(){
  local page="$1" url="$2" out="$3" virtual_budget="$4" rc=0
  echo "PDF browser smoke: $page"
  if browser_dump_once "$url" "$out" "$virtual_budget"; then
    return 0
  else
    rc=$?
  fi
  echo "WARN: Chrome did not finish $page (exit=$rc); retrying once with a fresh profile." >&2
  reset_profile
  if browser_dump_once "$url" "$out" "$virtual_budget"; then
    return 0
  else
    rc=$?
  fi
  echo "ERROR: Chrome could not finish $page after retry (exit=$rc)." >&2
  return "$rc"
}

run_product_case(){
  local page="$1" out="$2" attr="$3" marker="$4"
  local url="http://127.0.0.1:$PORT/tests/browser/$page"
  wait_for_url "$url"
  browser_dump "$page" "$url" "$out" "${5:-12000}"
  grep -q "$attr" "$out" || { cat "$out" >&2; exit 1; }
  grep -q "$marker" "$out" || { cat "$out" >&2; exit 1; }
}

run_product_case "pdf-advanced-manual-trim-only-smoke.html" "$OUT_DIR/pdf-advanced-manual-trim-only-dom.html" 'data-advanced-trim-only-smoke="pass"' 'PASS: advanced crop marks require explicitly entered trim dimensions independent of original and sheet'
reset_profile
run_product_case "home-quick-launch-header-smoke.html" "$OUT_DIR/home-quick-launch-header-dom.html" 'data-home-quick-launch-smoke="pass"' 'PASS: home header shows only a refined quick launch, preserves Ctrl+K and sidebar account access'
reset_profile
run_product_case "program-direct-print-retired-smoke.html" "$OUT_DIR/program-direct-print-retired-dom.html" 'data-print-retired-smoke="pass"' 'PASS: printer output actions removed; PDF downloads and exports remain'
reset_profile
run_product_case "pdf-two-sidebars-workflow-smoke.html" "$OUT_DIR/pdf-two-sidebars-workflow-dom.html" 'data-pdf-two-sidebars-smoke="pass"' 'PASS: one tool at a time on the left'
run_product_case "pdf-editor-right-sidebar-smoke.html" "$OUT_DIR/pdf-editor-right-sidebar-smoke-dom.html" 'data-pdf-right-sidebar-smoke="pass"' 'PASS: uploaded PDF thumbnails live in right sidebar with auto-open, manual collapse, resize, compact drawer and reset'
# 좁은 화면에서는 페이지 목록이 덮는 서랍으로 열린다.
SMOKE_WINDOW=900,800 run_product_case "pdf-editor-right-sidebar-smoke.html" "$OUT_DIR/pdf-editor-right-sidebar-compact-smoke-dom.html" 'data-pdf-right-sidebar-smoke="pass"' 'PASS: uploaded PDF thumbnails live in right sidebar with auto-open, manual collapse, resize, compact drawer and reset'
run_product_case "pdf-selected-page-margins-smoke.html" "$OUT_DIR/pdf-selected-page-margins-smoke-dom.html" 'data-pdf-selected-page-margins-smoke="pass"' 'PASS: right sidebar selected-page margins apply, mixed values, zero overrides, save, export and reset without changing other pages'
run_product_case "pdf-page-select-icons-smoke.html" "$OUT_DIR/pdf-page-select-icons-smoke-dom.html" 'data-pdf-page-select-icons-smoke="pass"' 'PASS: direct independent thumbnail/checkbox/Shift/file selection, compact in-list select all, preserved batch actions and Korean SVG icons'
reset_profile
run_product_case "certificate-variable-print-smoke.html" "$OUT_DIR/certificate-variable-print-smoke-dom.html" 'data-certificate-vdp-smoke="pass"' 'PASS: unified variable print opens single and multi modes, maps Excel fields, previews 21-up A3 and saves layout'
reset_profile
run_product_case "print-specialists-launch-smoke.html" "$OUT_DIR/print-specialists-launch-smoke-dom.html" 'data-print-specialists-smoke="pass"' 'PASS: variable data opens the Korean print specialist workspace'
reset_profile
run_product_case "pdf-divider-modal-layout-smoke.html" "$OUT_DIR/pdf-divider-modal-layout-smoke-dom.html" 'data-divider-modal-smoke="pass"' 'PASS: divider modal survives delayed studio load, opens on click and keeps actions in the narrow left panel'
reset_profile
run_product_case "pdf-fast-insert-actions-smoke.html" "$OUT_DIR/pdf-fast-insert-smoke-dom.html" 'data-pdf-fast-insert-smoke="pass"' 'PASS: large PDF optimized preview keeps blank-page and divider insertion actions'
reset_profile
run_product_case "pdf-preview-insert-persistence-smoke.html" "$OUT_DIR/pdf-preview-insert-persistence-smoke-dom.html" 'data-pdf-preview-insert-persistence-smoke="pass"' 'PASS: blank-page and divider controls remain visible and mutate the real page model after preview rerenders'
reset_profile
run_product_case "pdf-nup-interaction-stability-smoke.html" "$OUT_DIR/pdf-nup-stability-smoke-dom.html" 'data-pdf-nup-stability-smoke="pass"' 'PASS: N-up mouse edit keeps scroll/output face fixed and preserves user-selected 200% preview zoom'
reset_profile
run_product_case "pdf-editor-interaction-polish-smoke.html" "$OUT_DIR/pdf-editor-interaction-polish-smoke-dom.html" 'data-pdf-editor-interaction-polish-smoke="pass"' 'PASS: asymmetric facing margins coexist with N-up edits, sidebar is number-only, and resize direction is stable'
reset_profile
run_product_case "pdf-page-transform-edit-smoke.html" "$OUT_DIR/pdf-page-transform-edit-smoke-dom.html" 'data-pdf-page-transform-smoke="pass"' 'PASS: crop -> exact rotation -> scale/move request pipeline is stable'
reset_profile
run_product_case "pdf-drag-crop-autofit-smoke.html" "$OUT_DIR/pdf-drag-crop-autofit-smoke-dom.html" 'data-pdf-drag-crop-autofit-smoke="pass"' 'PASS: drag crop uses cached lazy sources, reduced fallback hydration, and keeps pointer crop/autofit semantics'
reset_profile
run_product_case "pdf-precision-edit-tools-smoke.html" "$OUT_DIR/pdf-precision-edit-tools-smoke-dom.html" 'data-pdf-precision-edit-tools-smoke="pass"' 'PASS: live margins, focused Ctrl+Z history, crop panel sync, and free-angle rotation stay in sync'
reset_profile
run_product_case "pdf-orientation-scale-regression-smoke.html" "$OUT_DIR/pdf-orientation-scale-regression-smoke-dom.html" 'data-pdf-orientation-scale-regression-smoke="pass"' 'PASS: legacy rotation stays canonical and corner resize is outward-grow inward-shrink'
reset_profile
run_product_case "pdf-compact-output-controls-smoke.html" "$OUT_DIR/pdf-compact-output-controls-dom.html" 'data-pdf-compact-output-smoke="pass"' 'PASS: save and check-then-save sit side by side in the top bar'
run_product_case "pdf-output-save-actions-smoke.html" "$OUT_DIR/pdf-output-save-smoke-dom.html" 'data-pdf-output-save-smoke="pass"' 'PASS: direct PDF save and print preflight save remain actionable after preview state recovery'
reset_profile
run_product_case "pdf-page-list-quick-add-smoke.html" "$OUT_DIR/pdf-page-list-quick-add-smoke-dom.html" 'data-pdf-page-list-quick-add-smoke="pass"' 'PASS: retired page-list quick add stays removed while upload-order staging remains intact'
reset_profile
run_product_case "pdf-layout-sidebar-title-smoke.html" "$OUT_DIR/pdf-layout-sidebar-title-smoke-dom.html" 'data-pdf-layout-sidebar-title-smoke="pass"' 'PASS: layout PDF editor compact toolbar, sticky zoom, file reorder and clean defaults'
reset_profile
run_product_case "pdf-layout-selected-margin-smoke.html" "$OUT_DIR/pdf-selected-margin-smoke-dom.html" 'data-pdf-selected-margin-smoke="pass"' 'PASS: selected-page and per-file insets, fold clipping, booklet artwork shift and imposed-side 3mm bleed'
run_product_case "pdf-preview-margin-guides-smoke.html" "$OUT_DIR/pdf-preview-margin-guides-smoke-dom.html" 'data-pdf-preview-margin-guides-smoke="pass"' 'PASS: solid paper-size outline, dashed mm-based margins, toggle, input updates, virtual preview and unmodified PDF canvas'
reset_profile
run_product_case "pdf-session-preview-stability-smoke.html" "$OUT_DIR/pdf-session-preview-stability-dom.html" 'data-pdf-session-preview-stability="pass"' 'PASS: restored session status updates do not loop or duplicate PDF preview rendering'
reset_profile
run_product_case "pdf-141-page-lazy-preview-smoke.html" "$OUT_DIR/pdf-141-page-lazy-preview-dom.html" 'data-pdf141-lazy-preview="pass"' 'PASS: 4 files / 141 source pages render complete 2/4-column rows, notify watchdog, and finish'
reset_profile
run_product_case "pdf-advanced-upload-facing-smoke.html" "$OUT_DIR/pdf-advanced-upload-facing-smoke-dom.html" 'data-pdf-advanced-upload-facing-smoke="pass"' 'PASS: advanced PDF upload parity and facing-page state are active'
reset_profile
run_product_case "pdf-advanced-sidebar-hard-isolation-smoke.html" "$OUT_DIR/pdf-advanced-sidebar-hard-isolation-smoke-dom.html" 'data-pdf-advanced-sidebar-hard-isolation-smoke="pass"' 'PASS: /pdf-editor-advanced stays advanced, hides spread/N-up/order controls and skips general print-layout modules'
reset_profile
run_product_case "pdf-editor-runtime-profile-split-smoke.html" "$OUT_DIR/pdf-editor-runtime-profile-split-smoke-dom.html" 'data-pdf-editor-runtime-profile-split-smoke="pass"' 'PASS: default PDF editor stays lightweight and legacy advanced query compatibility remains isolated; standalone /pdf-editor-advanced is covered separately'
reset_profile
run_product_case "pdf-advanced-workspace-stability-smoke.html" "$OUT_DIR/pdf-advanced-workspace-stability-smoke-dom.html" 'data-pdf-advanced-workspace-stability-smoke="pass"' 'PASS: advanced PDF workspace keeps one-page editing, headerless layout, X/Y move sliders, fixed status height, stable viewport and proxied quick actions'
reset_profile
run_product_case "pdf-advanced-shell-upload-stability-smoke.html" "$OUT_DIR/pdf-advanced-shell-upload-stability-smoke-dom.html" 'data-pdf-advanced-shell-upload-stability-smoke="pass"' 'PASS: advanced shell loads first, removes top gap, pins upload open, recovers file input and keeps sidebar actions visible'
reset_profile
run_product_case "pdf-advanced-overlays-interaction-smoke.html" "$OUT_DIR/pdf-advanced-overlays-interaction-smoke-dom.html" 'data-pdf-advanced-overlays-interaction-smoke="pass"' 'PASS: advanced PDF text overlays drag smoothly and PNG/JPG image insertion renders on the selected page'

echo "PDF 배치·소책자·PDF편집과 인쇄 도구 화면의 브라우저 확인을 마쳤습니다: $BROWSER"