"""중철 소책자의 쪽 순서와 자리 계산.

그리기는 pdf_engine이 맡고, 여기서는 숫자만 계산한다. 단위는 모두 mm다.
브라우저 미리보기는 js/pdf-editor/booklet-geometry.js로 같은 계산을 한다. 두 파일은 항상
같은 결과를 내야 하며 tests/test_booklet_geometry_parity.py가 확인한다.

용어
- 책 쪽: 다 만든 책에서 넘겨 보는 순서의 쪽. 빈 쪽을 채워 4의 배수가 된다.
- 출력면: 인쇄 용지 한 장의 앞면이나 뒷면. 왼쪽과 오른쪽에 책 쪽이 하나씩 놓인다.
- 접는 선: 용지 가로 길이의 한가운데.
"""
from __future__ import annotations

import math
from dataclasses import dataclass

COVER_FACES = 2  # 가장 바깥 종이 한 장의 앞면과 뒷면
FIT_TOLERANCE_MM = 0.05
SHORT_MARK_MM = 3.0
MIN_MARK_MM = 2.0
MIN_MARK_GAP_MM = 1.0


@dataclass(frozen=True)
class Box:
    x0: float
    y0: float
    x1: float
    y1: float

    @property
    def width(self) -> float:
        return self.x1 - self.x0

    @property
    def height(self) -> float:
        return self.y1 - self.y0


@dataclass(frozen=True)
class Face:
    """출력면 하나. left와 right는 책 쪽 자리(0부터)다."""

    index: int  # 책 전체에서 몇 번째 출력면인지(0부터)
    left: int
    right: int

    @property
    def sheet(self) -> int:
        return self.index // 2


@dataclass(frozen=True)
class Placement:
    """책 쪽 하나를 놓는 자리."""

    leaf: Box  # 잘라 낸 뒤의 책 쪽
    visible: Box  # 원본 그림이 실제로 보이는 자리
    cut: tuple[float, float, float, float]  # 원본의 왼쪽·위·오른쪽·아래에서 가리는 길이
    scale: float


@dataclass(frozen=True)
class Marks:
    crop: tuple[tuple[float, float, float, float], ...]
    fold: tuple[tuple[float, float, float, float], ...]
    shortened: bool
    missing: bool


def _mm(value: float) -> str:
    return f"{round(value, 2):g}"


def padded_count(count: int) -> int:
    return max(1, math.ceil(count / 4)) * 4


def book_order(count: int, blank_position: str = "end") -> list[int | None]:
    """원본 쪽 번호를 책 순서로 늘어놓는다. None은 자동으로 채운 빈 쪽이다."""
    pages: list[int | None] = list(range(count))
    blanks = padded_count(count) - count
    if not blanks:
        return pages
    if blank_position == "before_last" and count > 1:
        return pages[:-1] + [None] * blanks + pages[-1:]
    if blank_position == "inside_covers" and count > 1:
        front = blanks // 2
        return (
            pages[:1] + [None] * front + pages[1:-1]
            + [None] * (blanks - front) + pages[-1:]
        )
    return pages + [None] * blanks


def output_faces(total: int, part: str = "all") -> list[Face]:
    """책 쪽 수(4의 배수)로 출력면 순서를 만든다. part는 all, cover, inner."""
    faces = []
    for index in range(total // 2):
        near, far = index, total - 1 - index
        faces.append(Face(index, far, near) if index % 2 == 0 else Face(index, near, far))
    if part == "cover":
        return faces[:COVER_FACES]
    if part == "inner":
        if len(faces) <= COVER_FACES:
            raise ValueError("책이 4쪽이라 내지가 없습니다. 저장 범위를 ‘책 전체’로 바꿔 주세요.")
        return faces[COVER_FACES:]
    return faces


def finished_size(
    page_w: float,
    page_h: float,
    trim: tuple[float, float, float, float],
    book: tuple[float, float] | None = None,
) -> tuple[float, float]:
    """잘라 낸 뒤의 책 한 쪽 크기."""
    if book:
        return book
    left, top, right, bottom = trim
    return page_w - left - right, page_h - top - bottom


def leaf_box(
    side: str, fold: float, cell_top: float, cell_height: float,
    width: float, height: float, shift: float = 0.0,
) -> Box:
    """접는 선에 붙인 책 쪽. shift는 밀림 보정으로 바깥쪽을 줄이는 길이다."""
    y0 = cell_top + (cell_height - height) / 2
    if side == "left":
        return Box(fold - width + shift, y0, fold, y0 + height)
    return Box(fold, y0, fold + width - shift, y0 + height)


def place_page(
    *,
    side: str,
    fold: float,
    cell_top: float,
    cell_width: float,
    cell_height: float,
    page_w: float,
    page_h: float,
    trim: tuple[float, float, float, float] = (0.0, 0.0, 0.0, 0.0),
    book: tuple[float, float] | None = None,
    fit: str = "fit",
    shift: float = 0.0,
    bleed: float = 0.0,
) -> Placement:
    """원본 한 쪽을 접는 선에 붙여 놓는다.

    trim은 화면에 보이는 방향의 (왼쪽, 위, 오른쪽, 아래)에서 잘라 낼 길이다.
    book이 있으면 잘라 낸 그림을 그 크기에 맞춰 키우거나 줄인다.
    bleed는 책 쪽 바깥에 남겨 둘 도련이며 접는 선 쪽으로는 남기지 않는다.
    """
    left, top, right, bottom = trim
    art_w = page_w - left - right
    art_h = page_h - top - bottom
    if art_w <= 0 or art_h <= 0:
        raise ValueError("잘라낼 길이의 합계가 원본 페이지 크기 이상입니다. 잘라낼 크기를 줄여 주세요.")
    width, height = finished_size(page_w, page_h, trim, book)
    if width > cell_width + FIT_TOLERANCE_MM or height > cell_height + FIT_TOLERANCE_MM:
        raise ValueError(
            f"책 한 쪽 {_mm(width)}×{_mm(height)}mm가 용지 반쪽 {_mm(cell_width)}×{_mm(cell_height)}mm에 "
            "들어가지 않습니다. 더 큰 용지를 고르거나 책 크기를 줄여 주세요."
        )
    if shift < 0 or shift >= width / 2:
        raise ValueError("밀림 보정이 책 크기보다 큽니다. 종이 두께를 확인해 주세요.")
    leaf = leaf_box(side, fold, cell_top, cell_height, width, height, shift)
    scale = 1.0
    if book:
        ratios = (width / art_w, height / art_h)
        scale = max(ratios) if fit == "fill" else min(ratios)
    inward = shift if side == "left" else -shift
    drawn_w, drawn_h = art_w * scale, art_h * scale
    outer = fold - width if side == "left" else fold
    if book and fit == "fill":
        x0 = outer + (width - drawn_w) / 2
    else:
        x0 = fold - drawn_w if side == "left" else fold
    x0 += inward
    y0 = leaf.y0 + (height - drawn_h) / 2
    full = Box(x0 - left * scale, y0 - top * scale,
               x0 + (page_w - left) * scale, y0 + (page_h - top) * scale)
    window_x0 = leaf.x0 - (bleed if side == "left" else 0.0)
    window_x1 = leaf.x1 + (bleed if side == "right" else 0.0)
    visible = Box(
        max(full.x0, x0 - bleed, window_x0),
        max(full.y0, y0 - bleed, leaf.y0 - bleed),
        min(full.x1, x0 + drawn_w + bleed, window_x1),
        min(full.y1, y0 + drawn_h + bleed, leaf.y1 + bleed),
    )
    if visible.width <= 0 or visible.height <= 0:
        raise ValueError("책 쪽에 보이는 그림이 없습니다. 잘라낼 크기를 확인해 주세요.")
    cut = (
        (visible.x0 - full.x0) / scale,
        (visible.y0 - full.y0) / scale,
        (full.x1 - visible.x1) / scale,
        (full.y1 - visible.y1) / scale,
    )
    return Placement(leaf, visible, cut, scale)


def _mark_span(space: float, start: float, length: float) -> tuple[float, float] | None:
    """완성 크기 바깥으로 재단선이 시작하고 끝나는 거리. 자리가 모자라면 짧게 그린다."""
    if space >= start + length:
        return start, start + length
    if space - start >= SHORT_MARK_MM:
        return start, space
    near = max(MIN_MARK_GAP_MM, space - SHORT_MARK_MM)
    return (near, space) if space - near >= MIN_MARK_MM else None


def print_marks(
    paper_w: float,
    paper_h: float,
    left: Box,
    right: Box,
    *,
    bleed: float = 3.0,
    offset: float = 2.0,
    length: float = 5.0,
    crop: bool = True,
    fold: bool = True,
) -> Marks:
    """펼친 면 둘레의 재단선과 접는 선 표시. 용지 크기는 늘리지 않는다."""
    crop_lines: list[tuple[float, float, float, float]] = []
    fold_lines: list[tuple[float, float, float, float]] = []
    shortened = missing = False

    def span(space: float) -> tuple[float, float] | None:
        nonlocal shortened, missing
        found = _mark_span(space, bleed + offset, length)
        if found is None:
            missing = True
        elif found != (bleed + offset, bleed + offset + length):
            shortened = True
        return found

    if crop:
        for leaf, outer, outward, space in (
            (left, left.x0, -1.0, left.x0),
            (right, right.x1, 1.0, paper_w - right.x1),
        ):
            side = span(space)
            if side:
                near, far = (outer + outward * value for value in side)
                for y in (leaf.y0, leaf.y1):
                    crop_lines.append((min(near, far), y, max(near, far), y))
            above = span(leaf.y0)
            if above:
                crop_lines.append((outer, leaf.y0 - above[1], outer, leaf.y0 - above[0]))
            below = span(paper_h - leaf.y1)
            if below:
                crop_lines.append((outer, leaf.y1 + below[0], outer, leaf.y1 + below[1]))
    if fold:
        x = left.x1
        top, bottom = min(left.y0, right.y0), max(left.y1, right.y1)
        above = span(top)
        if above:
            fold_lines.append((x, top - above[1], x, top - above[0]))
        below = span(paper_h - bottom)
        if below:
            fold_lines.append((x, bottom + below[0], x, bottom + below[1]))
    return Marks(tuple(crop_lines), tuple(fold_lines), shortened, missing)


def printed_page_number(slot: int, total: int, pages: str = "no_covers", start: int = 2) -> int | None:
    """책 쪽 자리(0부터)에 찍을 번호. 번호를 넣지 않는 쪽이면 None."""
    skip_front, skip_back = {"all": (0, 0), "no_cover_sheet": (2, 2)}.get(pages, (1, 1))
    if slot < skip_front or slot >= total - skip_back:
        return None
    return start + slot - skip_front
