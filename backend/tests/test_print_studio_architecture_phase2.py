from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def text(path: str) -> str:
    return (ROOT / path).read_text(encoding="utf-8")


def test_home_is_print_first_from_initial_source_not_generic_category_runtime():
    source = text("index.html")
    for marker in (
        'data-home-static-professional="1"',
        "스마트 인쇄배치",
        "표지 디자인 제작",
        "url:\'ai-design-maker/\'",
        "PDF N-UP 배치","PDF 소책자·중철 배치",
        "PDF편집",
        "완성된 파일에 도련만 추가하는 도구",
    ):
        assert marker in source
    for legacy in (
        "url:'design-editor/'",
        "url:'image-editor/'",
        "url:'document-editor/'",
        "let active='studio'",
        "switchCategory('studio')",
        "group:{label:",
        "office:{label:",
        "ai:{label:",
    ):
        assert legacy not in source
