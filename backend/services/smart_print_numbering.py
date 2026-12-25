from __future__ import annotations

from dataclasses import dataclass, replace
import re

import fitz

from services import pdf_fonts
from services.smart_print_layout import LayoutPlan, Placement
from services.smart_print_trim import trim_rect_mm

MM_TO_PT = 72.0 / 25.4
MAX_NUMBERED_COPIES = 2000
_ALLOWED_FORMATS = {'plain', 'pad3', 'no-pad3'}
_ALLOWED_POSITIONS = {
    'top-left', 'top-center', 'top-right',
    'bottom-left', 'bottom-center', 'bottom-right',
}
_ALLOWED_TARGET_SIDES = {'front', 'back', 'both'}
_DEFAULT_NUMBERING_FONT_KEY = 'korean-sans'
_NUMBERING_FONT_MAP = {
    'korean-sans': 'korea',
    'korean-serif': 'korea-s',
    'helvetica': 'helv',
    'times': 'tiro',
    'courier': 'cour',
}
_LEGACY_FONT_ALIASES = {
    'korean': 'korean-sans',
    'helvetica-bold': 'helvetica',
    'helvetica-oblique': 'helvetica',
    'helvetica-bold-oblique': 'helvetica',
    'times-bold': 'times',
    'times-italic': 'times',
    'times-bold-italic': 'times',
    'courier-bold': 'courier',
    'courier-oblique': 'courier',
    'courier-bold-oblique': 'courier',
}
_NUMBERING_INSET_MM = 1.6
_DEFAULT_COLOR = '#111827'
_COLOR_RE = re.compile(r'^#[0-9a-fA-F]{6}$')


@dataclass(frozen=True)
class NumberingOptions:
    enabled: bool = False
    start: int = 1
    end: int | None = None
    format: str = 'pad3'
    position: str = 'bottom-right'
    target_side: str = 'both'
    font_size_pt: float = 9.0
    font: str = _DEFAULT_NUMBERING_FONT_KEY
    prefix: str = ''
    transparent_background: bool = False
    bold: bool = False
    color: str = _DEFAULT_COLOR
    offset_x_mm: float = 0.0
    offset_y_mm: float = 0.0


def parse_numbering_options(raw) -> NumberingOptions:
    if not isinstance(raw, dict) or not raw.get('enabled'):
        return NumberingOptions(enabled=False)
    try:
        start = int(raw.get('start', 1))
        end_raw = raw.get('end')
        end = None if end_raw in (None, '') else int(end_raw)
        font_size = float(raw.get('font_size_pt', 9.0))
        offset_x = float(raw.get('offset_x_mm', 0.0))
        offset_y = float(raw.get('offset_y_mm', 0.0))
    except (TypeError, ValueError) as exc:
        raise ValueError('넘버링 시작·끝번호, 글자 크기와 위치값을 확인해 주세요') from exc
    fmt = str(raw.get('format') or 'pad3').strip().lower()
    position = str(raw.get('position') or 'bottom-right').strip().lower()
    target_side = str(raw.get('target_side') or 'both').strip().lower()
    raw_font = str(raw.get('font') or _DEFAULT_NUMBERING_FONT_KEY).strip().lower()
    font = _LEGACY_FONT_ALIASES.get(raw_font, raw_font)
    prefix = str(raw.get('prefix') or '').strip()
    transparent_background = bool(raw.get('transparent_background'))
    bold = bool(raw.get('bold'))
    color = str(raw.get('color') or _DEFAULT_COLOR).strip().lower()
    if start < 0 or start > 9_999_999:
        raise ValueError('넘버링 시작번호는 0~9,999,999 범위로 입력해 주세요')
    if end is not None:
        if end < start:
            raise ValueError('넘버링 끝번호는 시작번호보다 크거나 같아야 합니다')
        if end > 9_999_999:
            raise ValueError('넘버링 끝번호는 9,999,999 이하로 입력해 주세요')
        if end - start + 1 > MAX_NUMBERED_COPIES:
            raise ValueError(f'한 번에 생성할 넘버링은 최대 {MAX_NUMBERED_COPIES:,}개까지 가능합니다')
    if fmt not in _ALLOWED_FORMATS:
        raise ValueError('넘버링 표시 형식을 확인해 주세요')
    if position not in _ALLOWED_POSITIONS:
        raise ValueError('넘버링 위치를 확인해 주세요')
    if target_side not in _ALLOWED_TARGET_SIDES:
        raise ValueError('넘버링 적용 면을 확인해 주세요')
    if font not in _NUMBERING_FONT_MAP:
        raise ValueError('넘버링 글꼴을 확인해 주세요')
    if len(prefix) > 40 or any(ord(char) < 32 for char in prefix):
        raise ValueError('넘버링 앞 문구는 줄바꿈 없이 40자 이하로 입력해 주세요')
    if font_size < 5 or font_size > 36:
        raise ValueError('넘버링 글자 크기는 5~36pt 범위로 입력해 주세요')
    if not -50 <= offset_x <= 50 or not -50 <= offset_y <= 50:
        raise ValueError('넘버링 위치 조절은 -50~50mm 범위로 입력해 주세요')
    if not _COLOR_RE.fullmatch(color):
        raise ValueError('넘버링 글씨 색상을 확인해 주세요')
    return NumberingOptions(
        enabled=True,
        start=start,
        end=end,
        format=fmt,
        position=position,
        target_side=target_side,
        font_size_pt=font_size,
        font=font,
        prefix=prefix,
        transparent_background=transparent_background,
        bold=bold,
        color=color,
        offset_x_mm=offset_x,
        offset_y_mm=offset_y,
    )


def format_number(value: int, fmt: str, prefix: str = '') -> str:
    if fmt == 'plain':
        number = str(value)
    elif fmt == 'no-pad3':
        number = f'NO.{value:03d}'
    else:
        number = f'{value:03d}'
    normalized_prefix = str(prefix or '').strip()
    return f'{normalized_prefix} {number}' if normalized_prefix else number


def _contains_extended_text(label: str) -> bool:
    return any(ord(char) > 255 for char in label)


def _resolved_font_name(options: NumberingOptions, label: str) -> str:
    font_key = options.font if options.font in _NUMBERING_FONT_MAP else _DEFAULT_NUMBERING_FONT_KEY
    if _contains_extended_text(label):
        if font_key in {'korean-serif', 'times'}:
            return 'korea-s'
        return 'korea'
    return _NUMBERING_FONT_MAP[font_key]


def _hex_to_rgb(color: str) -> tuple[float, float, float]:
    value = color.lstrip('#')
    return tuple(int(value[index:index + 2], 16) / 255 for index in (0, 2, 4))


def expand_layout_for_numbering(plan: LayoutPlan, raw_options) -> LayoutPlan:
    options = parse_numbering_options(raw_options)
    if not options.enabled or options.end is None:
        return plan

    requested = options.end - options.start + 1
    templates = [sheet for sheet in plan.sheets if sheet]
    if not templates:
        raise ValueError('넘버링을 생성할 배치 면이 없습니다')

    expanded: list[list[Placement]] = []
    file_copy_counts: dict[int, int] = {}
    produced = 0
    template_index = 0
    while produced < requested:
        template = templates[template_index % len(templates)]
        remaining = requested - produced
        next_sheet: list[Placement] = []
        for placement in template[:remaining]:
            copy_index = file_copy_counts.get(placement.file_index, 0)
            next_sheet.append(replace(placement, copy_index=copy_index))
            file_copy_counts[placement.file_index] = copy_index + 1
            produced += 1
        if not next_sheet:
            raise ValueError('넘버링 범위를 생성할 배치 항목이 없습니다')
        expanded.append(next_sheet)
        template_index += 1

    resolved_items = [
        replace(item, quantity=file_copy_counts.get(item.file_index, 0))
        for item in plan.source_items
    ]
    return LayoutPlan(
        paper_width_mm=plan.paper_width_mm,
        paper_height_mm=plan.paper_height_mm,
        duplex=plan.duplex,
        flip_edge=plan.flip_edge,
        back_upside_down=plan.back_upside_down,
        sheets=expanded,
        source_items=resolved_items,
    )


def _finished_rect(placement: Placement, trim_mm: tuple[float, float] | None) -> fitz.Rect:
    """번호를 놓을 완성 크기. 도련이나 여백이 붙은 자리에서는 재단선 안쪽만 쓴다."""
    if trim_mm:
        x0, y0, x1, y1 = trim_rect_mm(placement, *trim_mm)
        if x1 - x0 <= placement.width_mm + 0.01 and y1 - y0 <= placement.height_mm + 0.01:
            return fitz.Rect(x0 * MM_TO_PT, y0 * MM_TO_PT, x1 * MM_TO_PT, y1 * MM_TO_PT)
    return fitz.Rect(
        placement.x_mm * MM_TO_PT,
        placement.y_mm * MM_TO_PT,
        (placement.x_mm + placement.width_mm) * MM_TO_PT,
        (placement.y_mm + placement.height_mm) * MM_TO_PT,
    )


def _to_page(area: fitz.Rect, angle: int) -> fitz.Matrix:
    """바로 놓은 인쇄물의 좌표(왼쪽 위가 0,0)를 돌아간 자리의 용지 좌표로 옮긴다."""
    corner = {0: area.tl, 90: area.bl, 180: area.br, 270: area.tr}[angle]
    return fitz.Matrix(-angle) * fitz.Matrix(1, 0, 0, 1, corner.x, corner.y)


def _draw_number(page: fitz.Page, placement: Placement, label: str, options: NumberingOptions, trim_mm: tuple[float, float] | None = None) -> None:
    # 자리는 인쇄물이 바로 선 상태로 계산하고, 돌아간 인쇄물은 그림과 함께 돌려 찍는다.
    area = _finished_rect(placement, trim_mm)
    rect = fitz.Rect(0, 0, area.height, area.width) if placement.rotated else fitz.Rect(0, 0, area.width, area.height)
    to_page = _to_page(area, placement.angle)
    inset_x = _NUMBERING_INSET_MM * MM_TO_PT
    inset_y = _NUMBERING_INSET_MM * MM_TO_PT
    pad_x = 1.0 * MM_TO_PT
    pad_y = 0.55 * MM_TO_PT
    font_key = _resolved_font_name(options, label)
    font_size = options.font_size_pt
    base_width = max(1.0, pdf_fonts.text_width(font_key, label, font_size))
    available_width = max(6.0, rect.width - 2 * inset_x - 2 * pad_x)
    available_height = max(6.0, rect.height - 2 * inset_y - 2 * pad_y)
    if base_width > available_width:
        font_size = max(4.0, font_size * available_width / base_width)
    font_size = min(font_size, max(4.0, available_height * 0.62))
    text_width = pdf_fonts.text_width(font_key, label, font_size)
    box_width = text_width + 2 * pad_x
    box_height = font_size + 2 * pad_y

    if options.position.endswith('right'):
        x0 = rect.x1 - inset_x - box_width
    elif options.position.endswith('center'):
        x0 = rect.x0 + (rect.width - box_width) / 2
    else:
        x0 = rect.x0 + inset_x
    if options.position.startswith('top'):
        y0 = rect.y0 + inset_y
    else:
        y0 = rect.y1 - inset_y - box_height

    x0 += options.offset_x_mm * MM_TO_PT
    y0 += options.offset_y_mm * MM_TO_PT
    x0 = min(max(rect.x0, x0), max(rect.x0, rect.x1 - box_width))
    y0 = min(max(rect.y0, y0), max(rect.y0, rect.y1 - box_height))
    box = fitz.Rect(x0, y0, x0 + box_width, y0 + box_height)
    if not options.transparent_background:
        page.draw_rect(box * to_page, color=None, fill=(1, 1, 1), fill_opacity=0.82, overlay=True)

    rgb = _hex_to_rgb(options.color)
    insert_kwargs = {
        'fontname': pdf_fonts.embed(page, font_key, label),
        'fontsize': font_size,
        'color': rgb,
        'overlay': True,
    }
    if options.bold:
        insert_kwargs.update({'fill': rgb, 'render_mode': 2, 'border_width': 0.28})
    page.insert_text(
        fitz.Point(box.x0 + pad_x, box.y0 + pad_y + font_size * 0.82) * to_page,
        label,
        rotate=placement.angle,
        **insert_kwargs,
    )


def apply_layout_numbering(pdf_bytes: bytes, plan: LayoutPlan, raw_options, trim_mm: tuple[float, float] | None = None) -> bytes:
    options = parse_numbering_options(raw_options)
    if not options.enabled:
        return pdf_bytes
    if options.target_side == 'back' and not plan.duplex:
        raise ValueError('단면 출력에서는 뒷면 넘버링을 사용할 수 없습니다')

    draw_front = options.target_side in {'front', 'both'}
    draw_back = options.target_side in {'back', 'both'}

    document = fitz.open(stream=pdf_bytes, filetype='pdf')
    try:
        page_index = 0
        sequence = options.start
        for sheet in plan.sheets:
            if options.end is not None and sequence > options.end:
                break
            label_count = len(sheet)
            if options.end is not None:
                label_count = min(label_count, options.end - sequence + 1)
            labels = [format_number(sequence + index, options.format, options.prefix) for index in range(label_count)]
            if page_index >= document.page_count:
                raise ValueError('넘버링을 적용할 출력 페이지를 찾을 수 없습니다')
            if draw_front:
                front = document[page_index]
                for placement, label in zip(sheet, labels):
                    _draw_number(front, placement, label, options, trim_mm)

            if plan.duplex:
                if page_index + 1 >= document.page_count:
                    raise ValueError('양면 넘버링을 적용할 뒷면 페이지를 찾을 수 없습니다')
                if draw_back:
                    back = document[page_index + 1]
                    for placement, label in zip(sheet, labels):
                        _draw_number(back, plan.back_placement(placement), label, options, trim_mm)
                page_index += 2
            else:
                page_index += 1
            sequence += len(labels)
        return document.tobytes(garbage=4, deflate=True, clean=True)
    finally:
        document.close()
