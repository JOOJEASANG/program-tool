"""Open user-supplied PDF files safely.

PyMuPDF picks the reader from the file contents, not from ``filetype`` or the
name. A photo saved as ``name.pdf`` therefore opens as an image document, and
PDF-only calls on it (``page.xref`` and others) can end the whole server
process instead of raising. Every PDF that comes from a user goes through here.
"""
from __future__ import annotations

from pathlib import Path

import fitz

NOT_PDF_MESSAGE = "PDF가 아닌 파일입니다. 파일 이름만 .pdf로 바꾼 이미지나 문서는 사용할 수 없습니다."
LOCKED_MESSAGE = "암호가 걸린 PDF입니다. PDF 유틸리티의 ‘암호 풀기’로 먼저 암호를 해제해 주세요."


class NotPdfError(ValueError):
    """The file opens, but its contents are not a PDF."""


def open_pdf(source: bytes | str | Path) -> fitz.Document:
    """Open a PDF from bytes or a path; raise NotPdfError for other formats."""
    if isinstance(source, (str, Path)):
        document = fitz.open(str(source))
    else:
        document = fitz.open(stream=source, filetype="pdf")
    if not document.is_pdf:
        document.close()
        raise NotPdfError(NOT_PDF_MESSAGE)
    return document


def ensure_unlocked(document: fitz.Document) -> None:
    """Raise a readable error when the PDF still needs its password."""
    if document.is_encrypted:
        raise ValueError(LOCKED_MESSAGE)
