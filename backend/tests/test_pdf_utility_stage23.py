from pathlib import Path

import fitz

from routers.pdf_utility import (
    MAX_FILES,
    MAX_TOTAL_PAGES,
    _clean_background_pdf,
    _merge_pdf_bytes,
)


ROOT = Path(__file__).resolve().parents[2]
MAIN = ROOT / "backend" / "main.py"
PERMISSIONS = ROOT / "backend" / "utils" / "permissions.py"
REQUIREMENTS = ROOT / "backend" / "requirements.txt"


def _pdf_bytes(page_count=1, fill=None):
    doc = fitz.open()
    try:
        for index in range(page_count):
            page = doc.new_page(width=180, height=240)
            if fill is not None:
                page.draw_rect(page.rect, color=None, fill=fill, overlay=False)
            page.insert_text((24, 50), f"PAGE {index + 1}", fontsize=14, color=(0, 0, 0))
        return doc.tobytes(garbage=4, deflate=True)
    finally:
        doc.close()


def test_pdf_utility_merge_preserves_file_order_and_page_count():
    first = _pdf_bytes(2)
    second = _pdf_bytes(3)
    merged, pages = _merge_pdf_bytes([("first.pdf", first), ("second.pdf", second)])
    assert pages == 5
    doc = fitz.open(stream=merged, filetype="pdf")
    try:
        assert doc.page_count == 5
        assert "PAGE 1" in doc[0].get_text()
        assert "PAGE 2" in doc[1].get_text()
        assert "PAGE 1" in doc[2].get_text()
    finally:
        doc.close()


def test_background_cleanup_keeps_page_count_and_whitens_light_background():
    source = _pdf_bytes(1, fill=(0.94, 0.94, 0.94))
    cleaned, pages = _clean_background_pdf(source, "medium")
    assert pages == 1
    doc = fitz.open(stream=cleaned, filetype="pdf")
    try:
        assert doc.page_count == 1
        pix = doc[0].get_pixmap(dpi=72, colorspace=fitz.csRGB, alpha=False)
        corner = pix.pixel(5, 5)
        assert min(corner[:3]) >= 245
    finally:
        doc.close()


def test_pdf_utility_limits_routes_and_access_are_bounded():
    assert MAX_FILES == 10
    assert MAX_TOTAL_PAGES == 1000
    main = MAIN.read_text(encoding="utf-8")
    permissions = PERMISSIONS.read_text(encoding="utf-8")
    assert "from routers.pdf_utility import pdf_utility_bp" in main
    assert 'url_prefix="/api/pdf-utility"' in main
    assert '("/api/pdf-utility", "preflight")' in permissions


def test_background_cleanup_dependency_is_pinned():
    requirements = REQUIREMENTS.read_text(encoding="utf-8")
    constraints = (ROOT / "backend" / "constraints.txt").read_text(encoding="utf-8")
    pin = next(line for line in requirements.splitlines() if line.startswith("Pillow=="))
    assert pin in constraints.splitlines()
    assert int(pin.removeprefix("Pillow==").split(".")[0]) >= 13
