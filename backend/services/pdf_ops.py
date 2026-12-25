"""
PDF processing with PyMuPDF.
All operations preserve PDF vector/text quality — no rasterization of source pages.
"""
import json
import math
import re
from datetime import date
from typing import Optional
import fitz  # PyMuPDF

from models.schemas import HeaderFooterSettings, PageInfo

MM_TO_PT = 72 / 25.4
MARGIN_PT = 10  # legacy fallback only
CELL_GAP_PT = 6  # legacy fallback only

NUP_LAYOUT: dict[int, tuple[int, int]] = {
    1: (1, 1),
    2: (1, 2),
    4: (2, 2),
    6: (2, 3),
    8: (2, 4),
    9: (3, 3),
}

# Booklet imposition: always 2 cols (left/right pairs), n_strips rows.
# Supports 2, 4, 6, 8-up. pad_unit = 2*2 = 4 per strip (always).
BOOKLET_STRIPS: dict[int, int] = {2: 1, 4: 2, 6: 3, 8: 4}

PN_MARGIN_PT = 8
MAX_RANGE_SPEC_LENGTH = 4096
MAX_RANGE_TOKENS = 512
MAX_RANGE_ENDPOINT_DIGITS = 12


def _hex_to_rgb(hex_color: str, fallback: tuple[float, float, float] = (0, 0, 0)) -> tuple[float, float, float]:
    """Convert #rrggbb or #rgb to PyMuPDF RGB tuple. Invalid values fall back safely."""
    try:
        raw = (hex_color or "").strip().lstrip("#")
        if len(raw) == 3:
            raw = "".join(ch * 2 for ch in raw)
        if len(raw) != 6 or not re.fullmatch(r"[0-9a-fA-F]{6}", raw):
            return fallback
        r, g, b = int(raw[0:2], 16), int(raw[2:4], 16), int(raw[4:6], 16)
        return r / 255, g / 255, b / 255
    except Exception:
        return fallback


def _mm_to_pt_safe(value: float, fallback_mm: float = 8.0, min_mm: float = 0.0, max_mm: float = 50.0) -> float:
    try:
        mm = float(value)
    except Exception:
        mm = fallback_mm
    mm = min(max(mm, min_mm), max_mm)
    return mm * MM_TO_PT


def _group_by_nup(pages: list[PageInfo], default_nup: int) -> list[list[PageInfo]]:
    groups: list[list[PageInfo]] = []
    current: list[PageInfo] = []
    current_nup: Optional[int] = None

    for p in pages:
        if p.excluded:
            continue
        effective_nup = 1 if p.nup_disabled else (p.nup_override or default_nup)

        if p.group_break and current:
            groups.append(current)
            current = []
            current_nup = None

        if p.nup_disabled:
            if current:
                groups.append(current)
            groups.append([p])
            current = []
            current_nup = None
            continue

        if effective_nup != current_nup:
            if current:
                groups.append(current)
            current = [p]
            current_nup = effective_nup
        else:
            current.append(p)

        if len(current) >= effective_nup:
            groups.append(current)
            current = []
            current_nup = None

    if current:
        groups.append(current)

    return groups


def _best_fit_rotation(cell_w: float, cell_h: float, src_w: float, src_h: float, rotation: int) -> int:
    """Return rotation (original or +90°) that maximises the fit scale by ≥10%."""
    ew  = src_h if rotation in (90, 270) else src_w
    eh  = src_w if rotation in (90, 270) else src_h
    s0  = min(cell_w / ew, cell_h / eh) if ew > 0 and eh > 0 else 0
    r90 = (rotation + 90) % 360
    ew2 = src_h if r90 in (90, 270) else src_w
    eh2 = src_w if r90 in (90, 270) else src_h
    s90 = min(cell_w / ew2, cell_h / eh2) if ew2 > 0 and eh2 > 0 else 0
    return r90 if s90 > s0 * 1.10 else rotation


def _calc_fit_rect(cell_rect: fitz.Rect, src_w: float, src_h: float, rotation: int) -> fitz.Rect:
    if rotation in (90, 270):
        src_w, src_h = src_h, src_w

    cell_w = cell_rect.width
    cell_h = cell_rect.height
    if src_w <= 0 or src_h <= 0:
        return cell_rect
    scale = min(cell_w / src_w, cell_h / src_h)
    fitted_w = src_w * scale
    fitted_h = src_h * scale
    ox = cell_rect.x0 + (cell_w - fitted_w) / 2
    oy = cell_rect.y0 + (cell_h - fitted_h) / 2
    return fitz.Rect(ox, oy, ox + fitted_w, oy + fitted_h)


def _parse_divider_content(raw: Optional[str]) -> dict:
    """Parse JSON-encoded divider content from frontend, or treat as plain title string."""
    if not raw:
        return {}
    try:
        data = json.loads(raw)
        if isinstance(data, dict):
            return data
    except Exception:
        pass
    return {"title": raw}


def _render_blank_page(out_doc: fitz.Document, paper_w_pt: float, paper_h_pt: float):
    """Insert a truly blank white page."""
    out_doc.new_page(width=paper_w_pt, height=paper_h_pt)


def _parse_page_ranges(spec: str, total_pages: int) -> set[int]:
    """Parse bounded header/footer page ranges without unbounded expansion."""
    total = max(0, int(total_pages or 0))
    if total == 0:
        return set()

    raw = str(spec or "").strip()
    if not raw:
        return set(range(1, total + 1))
    if len(raw) > MAX_RANGE_SPEC_LENGTH:
        raise ValueError("페이지 범위 입력이 너무 깁니다.")

    chunks = [chunk for chunk in re.split(r"[,\s]+", raw) if chunk]
    if len(chunks) > MAX_RANGE_TOKENS:
        raise ValueError("페이지 범위 항목이 너무 많습니다.")

    pages: set[int] = set()
    for chunk in chunks:
        match = re.fullmatch(r"(\d+)\s*-\s*(\d+)", chunk)
        if match:
            left_raw, right_raw = match.groups()
            if len(left_raw) > MAX_RANGE_ENDPOINT_DIGITS or len(right_raw) > MAX_RANGE_ENDPOINT_DIGITS:
                continue
            left, right = int(left_raw), int(right_raw)
            start = max(1, min(left, right))
            end = min(total, max(left, right))
            if start <= end:
                pages.update(range(start, end + 1))
            continue

        if not chunk.isdigit() or len(chunk) > MAX_RANGE_ENDPOINT_DIGITS:
            continue
        page = int(chunk)
        if 1 <= page <= total:
            pages.add(page)
    return pages


def _resolve_hf_fields(settings: HeaderFooterSettings, page_num: int, total_pages: int):
    if settings.sections:
        for s in reversed(settings.sections):
            if page_num in _parse_page_ranges(s.ranges, total_pages):
                return s
    return settings


def _hf_substitute(text: str, page_num: int, total_pages: int) -> str:
    if not text:
        return text
    return (
        text.replace("{n}", str(page_num))
        .replace("{total}", str(total_pages))
        .replace("{date}", date.today().isoformat())
    )


def _booklet_reorder(page_infos: list, nup: int, is_landscape: bool = False) -> list:
    """
    Reorder pages for saddle-stitch booklet imposition.
    Always uses 2-column left/right pairing (cols fixed at 2).
    n_booklets = BOOKLET_STRIPS[nup] (number of horizontal strips per page).
    pad_unit = 4 always (2 cols × 2 sides).
    Supports nup in {2, 4, 6, 8}.
    After printing double-sided, cut into strips, fold → correct reading order.
    """
    n_booklets = BOOKLET_STRIPS.get(nup)
    if n_booklets is None:
        return list(page_infos)
    n = len(page_infos)
    per_booklet = math.ceil(n / n_booklets)
    pad_unit = 4  # 2 cols × 2 sides
    padded_per = math.ceil(per_booklet / pad_unit) * pad_unit

    blank = PageInfo(file_index=0, page_index=0, page_type="blank")

    sections: list[list] = []
    for b in range(n_booklets):
        start = b * per_booklet
        end = min(start + per_booklet, n)
        sec = list(page_infos[start:end])
        while len(sec) < padded_per:
            sec.append(blank)
        sections.append(sec)

    n_output = padded_per // 2  # output A4 pages
    result = []
    for op in range(n_output):
        for b in range(n_booklets):
            N_b = padded_per
            if op % 2 == 0:
                left_idx = N_b - 1 - op
                right_idx = op
            else:
                left_idx = op
                right_idx = N_b - 1 - op
            result.append(sections[b][left_idx])
            result.append(sections[b][right_idx])

    return result
