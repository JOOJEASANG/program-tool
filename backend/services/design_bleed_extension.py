"""Add genuine print bleed *outside* a supplied design without repainting its interior.

PDF content stays vector / searchable. Only the newly created outer strips
are raster samples, reflected or stretched from the original visible edges.
Not AI outpainting: backgrounds with faces, text or irregular patterns at the
edge still require human review.
"""
from __future__ import annotations

import io
import math
from dataclasses import dataclass
from typing import Callable

import fitz
from PIL import Image, ImageOps, UnidentifiedImageError

from services.ai_bleed_outpainting import AI_MAX_PAGES
from services.preflight_svc import page_color_model
from utils.pdf_open import open_pdf

PT_PER_MM = 72.0 / 25.4
MAX_PAGES = 80
AI_PAGE_LIMIT_MESSAGE = f"AI 자연 확장은 호출 비용 보호를 위해 한 번에 {AI_MAX_PAGES}페이지까지만 처리합니다."
MAX_RASTER_PIXELS = 45_000_000
BORDER_RENDER_DPI = 300
EDGE_PX = 2
OVERLAP_PX = 3
IMAGE_MODES = {1: "L", 3: "RGB", 4: "CMYK"}
MAX_IMAGE_PIXELS = 64_000_000
IMAGE_TOO_LARGE_MESSAGE = "이미지 픽셀이 너무 많습니다. 파일을 분할해 주세요."
ALLOWED_EXTENSIONS = {".pdf", ".jpg", ".jpeg", ".png", ".webp"}
MODES = {"mirror", "edge", "ai"}
AI_SIDES = {"all", "top", "bottom", "left", "right"}
FIT_MODES = {"contain", "cover"}


@dataclass(frozen=True)
class BleedResult:
    pdf: bytes
    page_count: int
    trim_width_mm: float
    trim_height_mm: float
    bleed_mm: float
    edge_mode: str
    warnings: tuple[str, ...]


def _input_pdf(source: bytes, filename: str):
    ext = '.' + filename.rsplit('.', 1)[-1].lower() if '.' in filename else ''
    if ext not in ALLOWED_EXTENSIONS:
        raise ValueError("PDF, JPG, PNG, WEBP 파일만 지원합니다.")
    content = bytes(source)
    if not content:
        raise ValueError("비어 있는 파일입니다.")
    if ext == ".pdf":
        try:
            doc = open_pdf(content)
        except Exception as exc:
            raise ValueError("PDF를 열 수 없습니다. 정상 파일인지 확인해 주세요.") from exc
        if doc.needs_pass or doc.is_encrypted:
            doc.close()
            raise ValueError("암호화된 PDF는 암호 해제 후 업로드해 주세요.")
        return doc, None

    try:
        with Image.open(io.BytesIO(content)) as input_img:
            # The header is enough to refuse an oversized image before decoding it.
            if input_img.width * input_img.height > MAX_IMAGE_PIXELS:
                raise ValueError(IMAGE_TOO_LARGE_MESSAGE)
            input_img.verify()
        with Image.open(io.BytesIO(content)) as input_img:
            input_img = ImageOps.exif_transpose(input_img)
            if input_img.mode in {"RGBA", "LA"} or "transparency" in input_img.info:
                rgba = input_img.convert("RGBA")
                bg = Image.new("RGB", rgba.size, (255, 255, 255))
                bg.paste(rgba, mask=rgba.getchannel("A"))
                image = bg
            else:
                image = input_img.convert("RGB")
            original_pixels = image.size
            buf = io.BytesIO()
            image.save(buf, format="PNG", optimize=True)
    except Image.DecompressionBombError as exc:
        raise ValueError(IMAGE_TOO_LARGE_MESSAGE) from exc
    except (UnidentifiedImageError, OSError, SyntaxError) as exc:
        # Pillow reports a damaged PNG chunk as SyntaxError.
        raise ValueError("이미지 파일을 읽을 수 없습니다.") from exc
    image_doc = fitz.open(stream=buf.getvalue(), filetype="png")
    try:
        data = image_doc.convert_to_pdf()
    finally:
        image_doc.close()
    doc = fitz.open(stream=data, filetype="pdf")
    return doc, original_pixels


def _png_bytes(im: Image.Image) -> bytes:
    b = io.BytesIO()
    im.save(b, format="PNG", optimize=True)
    return b.getvalue()


def _render_trim(pdf: fitz.Document, index: int, width: float, height: float, clip, colorspace) -> Image.Image:
    """Render the artwork exactly as it lands inside the trim box.

    The page is scaled so the trim edges fall on whole pixels. Otherwise the outermost row is
    half artwork, half white paper, and the bleed made from it comes out pale.
    """
    pxw = math.ceil(width / 72 * BORDER_RENDER_DPI)
    pxh = math.ceil(height / 72 * BORDER_RENDER_DPI)
    if pxw * pxh > MAX_RASTER_PIXELS:
        raise ValueError("너무 큰 디자인입니다. 페이지를 나누거나 완성 크기를 줄여 주세요.")
    probe = fitz.open()
    try:
        page = probe.new_page(width=width, height=height)
        page.show_pdf_page(page.rect, pdf, index, clip=clip, keep_proportion=True)
        pix = page.get_pixmap(matrix=fitz.Matrix(pxw / width, pxh / height), colorspace=colorspace, alpha=False)
        return Image.frombytes(IMAGE_MODES[colorspace.n], (pix.width, pix.height), pix.samples)
    finally:
        probe.close()


def _edge_band(edge: Image.Image, px: int, mode: str) -> Image.Image:
    """Turn the outer rows of the artwork (row 0 = trim edge) into bleed for that side.

    The result spans both corners. Below the bleed it repeats OVERLAP_PX rows of the artwork, which
    are hidden under the original so no hairline shows where the two meet.
    """
    # Artwork that stops a hair short of the trim leaves a pale outermost pixel; reuse the next one.
    width = edge.width
    edge.paste(edge.crop((0, EDGE_PX, width, EDGE_PX + 1)).resize((width, EDGE_PX)), (0, 0))
    edge.paste(edge.crop((EDGE_PX, 0, EDGE_PX + 1, px)).resize((EDGE_PX, px)), (0, 0))
    edge.paste(edge.crop((width - EDGE_PX - 1, 0, width - EDGE_PX, px)).resize((EDGE_PX, px)), (width - EDGE_PX, 0))
    outer = ImageOps.flip(edge) if mode == "mirror" else edge.crop((0, 0, width, 1)).resize((width, px))
    height = px + OVERLAP_PX
    band = Image.new(edge.mode, (width + 2 * px, height))
    band.paste(outer, (px, 0))
    band.paste(edge.crop((0, 0, width, OVERLAP_PX)), (px, px))
    if mode == "mirror":
        band.paste(ImageOps.mirror(band.crop((px, 0, 2 * px, height))), (0, 0))
        band.paste(ImageOps.mirror(band.crop((width, 0, width + px, height))), (width + px, 0))
    else:
        band.paste(band.crop((px, 0, px + 1, height)).resize((px, height)), (0, 0))
        band.paste(band.crop((width + px - 1, 0, width + px, height)).resize((px, height)), (width + px, 0))
    return band


def _insert_border(page: fitz.Page, source: Image.Image, trim: fitz.Rect, bleed_pt: float, mode: str):
    """Draw the bleed on all four sides. Call this before the artwork, which covers the overlap."""
    px = max(1, round(bleed_pt / 72.0 * BORDER_RENDER_DPI))
    w, h = source.size
    if px + EDGE_PX >= min(w, h):
        raise ValueError("도련 폭에 비해 페이지가 너무 작습니다.")
    flip, mirror, turn = ImageOps.flip, ImageOps.mirror, lambda image: image.transpose(Image.Transpose.TRANSPOSE)
    full = page.mediabox
    depth = bleed_pt * (px + OVERLAP_PX) / px
    bands = (
        (fitz.Rect(0, 0, trim.x0 - bleed_pt + depth, full.height), turn(_edge_band(turn(source.crop((0, 0, px, h))), px, mode))),
        (fitz.Rect(full.width - depth, 0, full.width, full.height), mirror(turn(_edge_band(turn(mirror(source.crop((w - px, 0, w, h)))), px, mode)))),
        (fitz.Rect(0, 0, full.width, depth), _edge_band(source.crop((0, 0, w, px)), px, mode)),
        (fitz.Rect(0, full.height - depth, full.width, full.height), flip(_edge_band(flip(source.crop((0, h - px, w, h))), px, mode))),
    )
    colorspace = {"L": fitz.csGRAY, "RGB": fitz.csRGB, "CMYK": fitz.csCMYK}[source.mode]
    for rect, band in bands:
        page.insert_image(rect, pixmap=fitz.Pixmap(colorspace, band.width, band.height, band.tobytes(), False), keep_proportion=False)


def _insert_ai_border(page: fitz.Page, generated: Image.Image, trim: fitz.Rect,
                      bleed_pt: float, side: str) -> None:
    """Place ONLY generated outside pixels. The original vector trim is untouched."""
    if side not in AI_SIDES:
        raise ValueError("AI 도련 확장 방향이 올바르지 않습니다.")
    full_w, full_h = float(page.mediabox.width), float(page.mediabox.height)
    # The artwork is drawn afterwards and hides this overlap, so no hairline shows at the trim.
    overlap = OVERLAP_PX / BORDER_RENDER_DPI * 72
    left, top, right, bottom = trim.x0 + overlap, trim.y0 + overlap, trim.x1 - overlap, trim.y1 - overlap
    areas = {
        "top": (left, 0, right, top),
        "bottom": (left, bottom, right, full_h),
        "left": (0, top, left, bottom),
        "right": (right, top, full_w, bottom),
        "tl": (0, 0, left, top),
        "tr": (right, 0, full_w, top),
        "bl": (0, bottom, left, full_h),
        "br": (right, bottom, full_w, full_h),
    }
    chosen = set(areas) if side == "all" else {
        "top": {"top", "tl", "tr"}, "bottom": {"bottom", "bl", "br"},
        "left": {"left", "tl", "bl"}, "right": {"right", "tr", "br"},
    }[side]
    rgb = generated.convert("RGB")
    for name in chosen:
        x0,y0,x1,y1 = areas[name]
        ix0 = round(x0/full_w*rgb.width)
        iy0 = round(y0/full_h*rgb.height)
        ix1 = round(x1/full_w*rgb.width)
        iy1 = round(y1/full_h*rgb.height)
        if ix1 <= ix0 or iy1 <= iy0:
            raise ValueError("AI 도련 생성 결과가 너무 작습니다.")
        part = rgb.crop((ix0,iy0,ix1,iy1))
        page.insert_image(fitz.Rect(x0,y0,x1,y1),stream=_png_bytes(part),keep_proportion=False)


def _source_clip(page: fitz.Page, dest: fitz.Rect) -> fitz.Rect:
    src = page.rect
    dest_ratio = dest.width / dest.height
    src_ratio = src.width / src.height
    if src_ratio > dest_ratio:
        new_w = src.height * dest_ratio
        pad = (src.width - new_w) / 2
        return fitz.Rect(src.x0 + pad, src.y0, src.x1 - pad, src.y1)
    new_h = src.width / dest_ratio
    pad = (src.height - new_h) / 2
    return fitz.Rect(src.x0, src.y0 + pad, src.x1, src.y1 - pad)


def ai_page_count(source: bytes, filename: str) -> int:
    """Validate an AI bleed source and return its page count (= paid AI calls)."""
    pdf, _pixels = _input_pdf(source, filename)
    try:
        pages = len(pdf)
    finally:
        pdf.close()
    if pages < 1:
        raise ValueError("페이지가 없는 파일입니다.")
    if pages > AI_MAX_PAGES:
        raise ValueError(AI_PAGE_LIMIT_MESSAGE)
    return pages


def extend_print_bleed(
    source: bytes,
    *,
    filename: str,
    trim_width_mm: float | None = None,
    trim_height_mm: float | None = None,
    bleed_mm: float = 3,
    edge_mode: str = "mirror",
    fit_mode: str = "contain",
    ai_processor: Callable[[Image.Image, float, float, float], Image.Image] | None = None,
    ai_side: str = "all",
) -> BleedResult:
    if edge_mode not in MODES:
        raise ValueError("배경 확장 방식을 다시 선택해 주세요.")
    if edge_mode == "ai" and not callable(ai_processor):
        raise ValueError("AI 도련 생성 서비스가 준비되지 않았습니다.")
    if ai_side not in AI_SIDES:
        raise ValueError("AI 도련 적용 위치를 다시 선택해 주세요.")
    if fit_mode not in FIT_MODES:
        raise ValueError("크기 맞춤 방식을 다시 선택해 주세요.")
    if bleed_mm is None or not math.isfinite(float(bleed_mm)) or not 1 <= float(bleed_mm) <= 10:
        raise ValueError("도련은 1~10mm 사이로 입력해 주세요.")
    bleed_mm = float(bleed_mm)
    for dimension in (trim_width_mm, trim_height_mm):
        if dimension is not None and (not math.isfinite(float(dimension)) or not 10 <= float(dimension) <= 1500):
            raise ValueError("완성 크기는 10~1,500mm로 입력해 주세요.")
    if (trim_width_mm is None) != (trim_height_mm is None):
        raise ValueError("완성 가로와 세로를 모두 입력해 주세요.")

    pdf, image_pixels = _input_pdf(source, filename)
    target = fitz.open()
    warnings: list[str] = []
    try:
        if not 1 <= len(pdf) <= MAX_PAGES:
            raise ValueError(f"한 번에 최대 {MAX_PAGES}페이지까지 처리할 수 있습니다.")
        if edge_mode == "ai" and len(pdf) > AI_MAX_PAGES:
            raise ValueError(AI_PAGE_LIMIT_MESSAGE)
        if image_pixels:
            warnings.append("이미지 원본의 실물 크기·유효 DPI는 사용자가 입력한 완성 규격에 따라 달라집니다.")
        if fit_mode == "cover":
            warnings.append("비율이 다르면 가운데를 기준으로 원본 가장자리가 잘릴 수 있습니다.")
        else:
            warnings.append("원본과 완성 규격의 비율이 다르면 안쪽에 흰 여백이 생길 수 있습니다.")
        warnings.append(
            "AI 결과도 실제 인쇄 전 도련·모서리·사진을 확인해야 합니다. AI는 원본 내부의 글자나 로고를 수정하지 않습니다."
            if edge_mode == "ai" else
            "거울 반사·가장자리 늘리기는 실제 원본 배경을 새로 그리는 AI 확장이 아닙니다. 인물·글자·복잡한 무늬는 재단 전 반드시 확인하세요."
        )
        bpt = bleed_mm * PT_PER_MM
        first_w = first_h = 0.0
        for i, original in enumerate(pdf):
            if trim_width_mm is None:
                wpt, hpt = float(original.rect.width), float(original.rect.height)
            else:
                wpt = float(trim_width_mm) * PT_PER_MM
                hpt = float(trim_height_mm) * PT_PER_MM
            if wpt < 10 * PT_PER_MM or hpt < 10 * PT_PER_MM:
                raise ValueError("완성 크기는 최소 10mm 이상이어야 합니다.")
            if i == 0:
                first_w, first_h = wpt, hpt
            page = target.new_page(width=wpt+2*bpt, height=hpt+2*bpt)
            trim = fitz.Rect(bpt, bpt, bpt+wpt, bpt+hpt)
            page.draw_rect(trim, color=None, fill=(1,))
            clip = _source_clip(original, trim) if fit_mode == "cover" else None
            # Bleed first, original vector artwork on top. The bleed keeps the page's own colour model,
            # so a CMYK print file does not end up with RGB strips next to it.
            colorspace = {"gray": fitz.csGRAY, "cmyk": fitz.csCMYK}.get(page_color_model(pdf, original), fitz.csRGB)
            rendered = _render_trim(pdf, i, wpt, hpt, clip, colorspace)
            _insert_border(page, rendered, trim, bpt, "mirror" if edge_mode == "ai" else edge_mode)
            if edge_mode == "ai":
                sample = rendered if rendered.mode == "RGB" else _render_trim(pdf, i, wpt, hpt, clip, fitz.csRGB)
                generated = ai_processor(
                    sample, bleed_mm, wpt / PT_PER_MM, hpt / PT_PER_MM
                )
                _insert_ai_border(page, generated, trim, bpt, ai_side)
            page.show_pdf_page(trim, pdf, i, clip=clip, keep_proportion=True, overlay=True)
            page.set_trimbox(trim)
            page.set_bleedbox(page.mediabox)
        stream = io.BytesIO()
        target.set_metadata({"title":"Bleed-extended print file", "keywords":"trimbox,bleedbox,print"})
        target.save(stream, garbage=4, deflate=True, clean=True)
        return BleedResult(
            pdf=stream.getvalue(), page_count=len(pdf),
            trim_width_mm=round(first_w / PT_PER_MM, 2),
            trim_height_mm=round(first_h / PT_PER_MM, 2),
            bleed_mm=bleed_mm, edge_mode=edge_mode, warnings=tuple(warnings),
        )
    finally:
        target.close()
        pdf.close()
