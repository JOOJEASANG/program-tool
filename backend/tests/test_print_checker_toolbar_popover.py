from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
INDEX = ROOT / "print-checker" / "index.html"
POPOVER = ROOT / "js" / "print-checker" / "leaflet-layout-popover.js"
BROWSER = ROOT / "tests" / "browser" / "print-checker-product-transition-smoke.html"


def text(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def test_leaflet_page_layout_moves_to_center_toolbar_hover_layer():
    index = text(INDEX)
    popover = text(POPOVER)

    assert "/js/print-checker/leaflet-layout-popover.js?v=20261223-1" in index
    assert "leafletLayoutPopoverButton" in popover
    assert "쪽 배치 보기" in popover
    assert "leafletLayoutPopoverLayer" in popover
    assert "guide.parentElement !== layer" in popover
    assert "layer.appendChild(guide)" in popover
    assert "focusout" in popover
    assert "event.key === 'Escape'" in popover
    assert "currentProduct() !== 'leaflet'" in popover
    assert "v1-toolbar-hover-layer" in popover


def test_browser_smoke_covers_leaflet_popover():
    browser = text(BROWSER)

    assert "popoverOpen" in browser
    assert "popoverClosed" in browser
    # 누르면 열리고, 바깥을 누르면 닫힌다. 손가락으로도 같은 방식으로 쓴다.
    assert "popoverButton.click()" in browser
    assert "new PointerEvent('pointerdown'" in browser
    assert "leafletGuide.parentElement===popoverLayer" in browser
    assert "zoomControls?.parentElement===zoomToolbar" in browser
    assert "canvasDimensionClean" in browser
