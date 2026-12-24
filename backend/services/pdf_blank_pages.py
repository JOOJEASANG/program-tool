"""One blank-page rule shared by the direct and Storage-backed remove-blank tools."""
from __future__ import annotations

import math

import fitz
from PIL import Image

# Paper scans are rarely pure white, so near-white pixels still count as paper.
WHITE_LEVEL = 240
RENDER_DPI = 72
MAX_BAND_PIXELS = 20_000_000


def _has_visible_ink(page: fitz.Page) -> bool:
    """Render in bounded horizontal bands so oversized sheets stay within memory."""
    rect = page.rect
    scale = RENDER_DPI / 72
    width = max(1, math.ceil(rect.width * scale))
    band_height = max(1.0, MAX_BAND_PIXELS / width / scale)
    top = rect.y0
    while top < rect.y1:
        bottom = min(rect.y1, top + band_height)
        pixmap = page.get_pixmap(
            dpi=RENDER_DPI,
            alpha=False,
            colorspace=fitz.csRGB,
            clip=fitz.Rect(rect.x0, top, rect.x1, bottom),
        )
        if pixmap.width and pixmap.height:
            image = Image.frombytes("RGB", (pixmap.width, pixmap.height), pixmap.samples)
            if any(low < WHITE_LEVEL for low, _high in image.getextrema()):
                return True
        top = bottom
    return False


def is_blank_page(page: fitz.Page) -> bool:
    """Return True only when a page has no objects to keep and no visible mark.

    Scanned blank sheets hold a full-page image, so images are judged by their
    rendered pixels. One dark pixel keeps the page. Anything that cannot be
    inspected is kept as well.
    """
    try:
        # Never discard interactive or annotated pages, even if visually empty.
        if page.first_annot is not None or page.first_widget is not None or page.get_links():
            return False
        if (page.get_text("text") or "").strip() or page.get_drawings():
            return False
        return not _has_visible_ink(page)
    except Exception:
        return False
