"""서버가 PDF에 적는 글자의 글꼴.

PyMuPDF의 기본 이름(korea, helv …)으로 적으면 글꼴이 파일에 들어가지 않는다. 그러면 인쇄소나 다른
컴퓨터에서 글자 모양이 바뀌거나 빠지고, 한글 글꼴에서는 숫자와 영문의 간격이 한 글자 폭으로 벌어진다.
여기서는 실제로 쓴 글자만 남긴 작은 글꼴(보통 10KB 안팎)을 파일에 넣는다.
"""
from __future__ import annotations

import hashlib
import io
from functools import lru_cache
from pathlib import Path

import fitz

SANS = "korea"
SERIF = "korea-s"
_SERIF_FILE = Path(__file__).resolve().parents[1] / "fonts" / "NanumMyeongjo-Regular.ttf"
_BASIC = frozenset(map(chr, range(32, 127)))


@lru_cache(maxsize=8)
def _source(key: str) -> bytes:
    return _SERIF_FILE.read_bytes() if key == SERIF else fitz.Font(key).buffer


@lru_cache(maxsize=8)
def _measure(key: str) -> fitz.Font:
    return fitz.Font(fontbuffer=_source(key))


def _available(key: str, text: str) -> str:
    """명조 파일에 없는 글자(한자 등)가 섞이면 글자가 빠지지 않도록 고딕으로 적는다."""
    if key == SERIF and any(char.isprintable() and not _measure(key).has_glyph(ord(char)) for char in text):
        return SANS
    return key


@lru_cache(maxsize=64)
def _font_file(key: str, extra: str) -> tuple[str, bytes]:
    data = _source(key)
    if key in (SANS, SERIF):
        from fontTools import subset
        from fontTools.ttLib import TTFont

        options = subset.Options()
        options.hinting = False
        options.layout_features = []
        options.notdef_outline = True
        options.drop_tables += ["GSUB", "GPOS", "GDEF", "vhea", "vmtx"]
        font = TTFont(io.BytesIO(data), lazy=True)
        # 글자 4만 개의 이름을 하나씩 지어내느라 느려지지 않도록 번호로 부른다.
        font.setGlyphOrder([f"g{index}" for index in range(font["maxp"].numGlyphs)])
        subsetter = subset.Subsetter(options)
        subsetter.populate(unicodes=[*map(ord, _BASIC), *map(ord, extra)])
        subsetter.subset(font)
        output = io.BytesIO()
        font.save(output)
        data = output.getvalue()
    return f"PS{hashlib.sha256(data).hexdigest()[:12]}", data


def embed(page: fitz.Page, key: str, text: str) -> str:
    """text를 적을 글꼴을 page에 넣고, insert_text 계열에 줄 이름을 돌려준다."""
    extra = "".join(sorted({char for char in text if char.isprintable()} - _BASIC))
    name, data = _font_file(_available(key, text), extra)
    page.insert_font(fontname=name, fontbuffer=data)
    return name


def text_width(key: str, text: str, size: float) -> float:
    return _measure(_available(key, text)).text_length(text, fontsize=size)
