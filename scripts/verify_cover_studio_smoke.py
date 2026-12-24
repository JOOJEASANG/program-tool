"""run_cover_studio_smoke.mjs가 저장한 표지 PDF의 크기·재단 상자·벡터 글자·배경을 확인한다."""
import sys

import fitz


def mm(value):
    return value / 72 * 25.4


def near(actual, expected, what):
    if abs(actual - expected) > 0.05:
        raise SystemExit(f"{what}: {actual:.2f}mm, 기대값 {expected}mm")


def boxes(page, media, trim, name):
    near(mm(page.mediabox.width), media[0], f"{name} 전체 폭")
    near(mm(page.mediabox.height), media[1], f"{name} 전체 높이")
    near(mm(page.trimbox.width), trim[0], f"{name} 재단 폭")
    near(mm(page.trimbox.height), trim[1], f"{name} 재단 높이")
    near(mm(page.bleedbox.width), trim[0] + 6, f"{name} 도련 폭")


def color_at(page, x_mm, y_mm):
    pix = page.get_pixmap(dpi=72, alpha=False)
    return pix.pixel(int(x_mm / 25.4 * 72), int(y_mm / 25.4 * 72))


def close(actual, expected, what):
    if max(abs(a - b) for a, b in zip(actual, expected)) > 6:
        raise SystemExit(f"{what}: {actual}, 기대값 {expected}")


def main(spread_path, faces_path):
    with fitz.open(spread_path) as spread:
        assert len(spread) == 1
        page = spread[0]
        boxes(page, (436, 303), (430, 297), "펼침")
        curves = sum(1 for d in page.get_drawings() for item in d["items"] if item[0] == "c")
        assert curves > 20, "글자가 벡터 윤곽선이 아닙니다"
        assert not page.get_fonts(), "글꼴이 포함되어 있습니다"
        close(color_at(page, 20, 150), (0xDD, 0xEE, 0xDD), "뒷표지 바탕")
        close(color_at(page, 240, 20), (0xE0, 0xA0, 0x30), "앞표지 그림 왼쪽 위")
        close(color_at(page, 420, 280), (0x20, 0x40, 0x5C), "앞표지 그림 오른쪽 아래")
    with fitz.open(faces_path) as faces:
        assert len(faces) == 3
        for page, width, name in zip(faces, (210, 10, 210), ("앞표지", "책등", "뒷표지")):
            boxes(page, (width + 26, 323), (width, 297), name)
    print("표지 PDF 확인 완료")


if __name__ == "__main__":
    main(*sys.argv[1:3])
