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


def main(spread_path, faces_path, design_path, vector_path=None, png_path=None):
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
    with fitz.open(design_path) as design:
        # 책등 10mm는 213~223mm. AI 그림 가운데의 빨간 띠는 어디에도 보이지 않아야 합니다.
        pix = design[0].get_pixmap(dpi=254, alpha=False)
        for x_mm, expected, what in ((212.5, (0xDD, 0xEE, 0xDD), "책등 왼쪽 뒷표지"), (213.5, (0x23, 0x52, 0x82), "책등 왼쪽 끝"),
                                     (222.5, (0x23, 0x52, 0x82), "책등 오른쪽 끝"), (223.5, (0xF0, 0xE0, 0xC0), "책등 오른쪽 앞표지")):
            close(pix.pixel(int(x_mm * 10), 60), expected, what)
    if vector_path:
        with fitz.open(vector_path) as vector:
            page = vector[0]
            boxes(page, (436, 303), (430, 297), "벡터 표지")
            assert not page.get_images(), "벡터 배경이 래스터 이미지로 바뀌었습니다"
            assert len(page.get_drawings()) > 5, "벡터 도형이 누락되었습니다"
            close(color_at(page, 432, 80), (0xFF, 0xFF, 0xFF), "벡터 앞표지 위쪽 여백")
            close(color_at(page, 432, 205), (0x3F, 0x7F, 0x88), "벡터 앞표지 아래쪽 주색 면")
    if png_path:
        from PIL import Image
        with Image.open(png_path) as image:
            assert all(abs(dpi - 300) < .1 for dpi in image.info["dpi"]), image.info
            assert abs(image.width - 436/25.4*300) <= 2, image.size
            assert abs(image.height - 303/25.4*300) <= 2, image.size
    print("표지 PDF/PNG 확인 완료")


if __name__ == "__main__":
    main(*sys.argv[1:])
