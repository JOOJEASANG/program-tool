"""Files that are not what their name says must end in a clear 400."""
import io
import json
import struct
import sys
import zlib
from pathlib import Path

import fitz
import pytest
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))

import main  # noqa: E402
from services.design_bleed_extension import IMAGE_TOO_LARGE_MESSAGE  # noqa: E402
from utils.pdf_open import LOCKED_MESSAGE, NotPdfError, open_pdf  # noqa: E402

PAGE = {"pages": [{"file_index": 0, "page_index": 0}]}
SMART = {"jobs": [{"file_index": 0}], "paper": {"width_mm": 320, "height_mm": 450}}
LAYOUT_ROUTES = [
    ("/api/pdf/process", PAGE),
    ("/api/pdf/advanced/process", PAGE),
    ("/api/pdf/smart-layout", SMART),
]
FILE_ROUTES = [
    ("/api/preflight/check", {}),
    ("/api/preflight/fix", {}),
    ("/api/preflight/compress", {}),
    ("/api/preflight/auto-fix", {}),
    ("/api/pdf-tools/extract", {"ranges": "1"}),
    ("/api/pdf-tools/compress", {}),
    ("/api/pdf-tools/remove-blank", {}),
    ("/api/pdf-utility/tile", {"params": "{}"}),
]


def _png(size=(300, 200)) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", size, "white").save(buffer, "PNG")
    return buffer.getvalue()


def _pdf(**save) -> bytes:
    document = fitz.open()
    document.new_page(width=400, height=600).insert_text((40, 60), "page")
    data = document.tobytes(**save)
    document.close()
    return data


def _locked_pdf() -> bytes:
    return _pdf(encryption=fitz.PDF_ENCRYPT_AES_256, user_pw="user", owner_pw="owner")


def _oversized_png() -> bytes:
    def chunk(kind: bytes, body: bytes) -> bytes:
        return struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body))

    header = struct.pack(">IIBBBBB", 20000, 20000, 8, 0, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(b"\0" * 1000)) + chunk(b"IEND", b"")


@pytest.fixture
def client(monkeypatch):
    from unittest import mock

    import firebase_admin.auth
    import firebase_admin.firestore

    database = mock.MagicMock()
    snapshot = mock.MagicMock(exists=False)
    snapshot.to_dict.return_value = {}
    document = database.collection.return_value.document.return_value
    document.get.return_value = snapshot
    document.collection.return_value.document.return_value.get.return_value = snapshot
    monkeypatch.setattr(firebase_admin.auth, "verify_id_token", lambda *_a, **_k: {"uid": "user1", "admin": True})
    monkeypatch.setattr(firebase_admin.firestore, "client", lambda *_a, **_k: database)
    return main.flask_app.test_client()


def _post(client, route, field, name, data, **form):
    return client.post(
        route,
        data={**form, field: [(io.BytesIO(data), name)]},
        headers={"Authorization": "Bearer test"},
        content_type="multipart/form-data",
    )


def _assert_korean_400(response):
    assert response.status_code == 400, response.get_data(as_text=True)[:300]
    detail = response.get_json()["detail"]
    assert any("가" <= letter <= "힣" for letter in detail), detail
    return detail


def test_open_pdf_accepts_only_pdf_contents(tmp_path):
    with open_pdf(_pdf()) as document:
        assert document.page_count == 1
    renamed = tmp_path / "photo.pdf"
    renamed.write_bytes(_png())
    for source in (_png(), renamed, str(renamed)):
        with pytest.raises(NotPdfError):
            open_pdf(source)


@pytest.mark.parametrize("make", [_png, _locked_pdf], ids=["renamed-image", "locked"])
@pytest.mark.parametrize("route,form", FILE_ROUTES, ids=[route for route, _ in FILE_ROUTES])
def test_file_tools_reject_unusable_pdf(client, route, form, make):
    _assert_korean_400(_post(client, route, "file", "file.pdf", make(), **form))


@pytest.mark.parametrize("route,settings", LAYOUT_ROUTES, ids=[route for route, _ in LAYOUT_ROUTES])
def test_layout_tools_reject_unusable_pdf(client, route, settings):
    body = json.dumps(settings)
    assert _post(client, route, "files", "file.pdf", _pdf(), settings=body).status_code == 200
    _assert_korean_400(_post(client, route, "files", "file.pdf", _png(), settings=body))
    detail = _assert_korean_400(_post(client, route, "files", "file.pdf", _locked_pdf(), settings=body))
    assert detail == LOCKED_MESSAGE


@pytest.mark.parametrize(
    "name,data,params",
    [
        ("photo.pdf", _png(), {}),
        ("locked.pdf", _locked_pdf(), {}),
        ("damaged.png", _png()[:45] + b"\xff" + _png()[46:], {}),
        ("photo.png", _png(), {"bleed_mm": None}),
    ],
    ids=["renamed-image", "locked", "damaged-image", "empty-bleed"],
)
def test_design_bleed_rejects_unusable_input(client, name, data, params):
    _assert_korean_400(_post(client, "/api/design-bleed/extend", "file", name, data, params=json.dumps(params)))


def test_design_bleed_reports_oversized_image_before_decoding(client):
    response = _post(client, "/api/design-bleed/extend", "file", "huge.png", _oversized_png(), params="{}")
    assert _assert_korean_400(response) == IMAGE_TOO_LARGE_MESSAGE
