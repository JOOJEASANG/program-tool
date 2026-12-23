"""Regression tests for the defects found in the 2026-12-23 full inspection."""
from __future__ import annotations

import io
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path

import fitz
import pytest
from flask import Flask
from PIL import Image
from werkzeug.test import EnvironBuilder

import main
from routers import design_bleed, pdf_tools, pdf_utility_large_tools
from services import ai_usage_guard, pdf_blank_pages
from services.ai_usage_guard import AiUsageGuardError
from services.pdf_blank_pages import is_blank_page

ROOT = Path(__file__).resolve().parents[2]
NOW = datetime(2026, 12, 23, tzinfo=timezone.utc)


# --- Scheduled cleanup must never act on another member's data -----------------

class _Ref:
    def __init__(self, store, path):
        self.store, self.path, self.id = store, path, path.rsplit("/", 1)[-1]

    @property
    def parent(self):
        owner = "/".join(self.path.split("/")[:-2])
        return type("Collection", (), {"parent": _Ref(self.store, owner) if owner else None})()

    def get(self):
        return _Snapshot(self.store, self.path)

    def delete(self):
        self.store.deleted.append(self.path)


class _Snapshot:
    def __init__(self, store, path):
        self.reference, self.id = _Ref(store, path), path.rsplit("/", 1)[-1]
        self.exists = path in store.docs
        self._data = store.docs.get(path)

    def to_dict(self):
        return self._data


class _Store:
    """Just enough Firestore and Storage for the quota cleanup."""

    def __init__(self, docs):
        self.docs, self.deleted, self.blobs = docs, [], []

    def collection_group(self, name):
        found = [_Snapshot(self, path) for path in self.docs
                 if path.startswith("users/") and path.split("/")[-2] == name]
        return type("Group", (), {"stream": lambda _self: found})()

    def collection(self, name):
        return type("Collection", (), {"document": lambda _self, key: _Ref(self, f"{name}/{key}")})()

    def batch(self):
        return type("Batch", (), {
            "delete": lambda _self, ref: ref.delete(), "commit": lambda _self: None,
        })()

    def blob(self, path):
        return type("Blob", (), {"delete": lambda _self: self.blobs.append(path)})()


def _design_docs(old_path):
    docs = {f"users/member/design_projects/new{i}": {
        "updatedAt": NOW, "storagePath": f"design_projects/member/new{i}/rev.design.json",
    } for i in range(main.MAX_SAVED_DESIGN_PROJECTS)}
    docs["users/member/design_projects/old"] = {
        "updatedAt": NOW - timedelta(days=9), "storagePath": old_path,
    }
    return docs


@pytest.mark.parametrize("path", [
    "design_projects/victim/project/rev.design.json",
    "ai_design_gallery/victim/victimDesign01/background.original",
    "pdf_sessions/victim/session_ab12/src_0.pdf",
    "design_projects/member/../victim/rev.design.json",
])
def test_design_cleanup_never_deletes_files_outside_the_owner_folder(path):
    store = _Store(_design_docs(path))
    kept = main._trim_firestore_group(store, store, "design_projects", main.MAX_SAVED_DESIGN_PROJECTS,
                                      "updatedAt", "storagePath")
    assert store.deleted == ["users/member/design_projects/old"]
    assert store.blobs == []
    assert len(kept) == main.MAX_SAVED_DESIGN_PROJECTS


def test_design_cleanup_still_removes_the_owners_old_file():
    path = "design_projects/member/old/rev.design.json"
    store = _Store(_design_docs(path))
    main._trim_firestore_group(store, store, "design_projects", main.MAX_SAVED_DESIGN_PROJECTS,
                               "updatedAt", "storagePath")
    assert store.blobs == [path]


@pytest.mark.parametrize("public_owner, public_deleted", [("victim", False), ("member", True)])
def test_gallery_cleanup_only_removes_the_owners_public_record(public_owner, public_deleted):
    docs = {f"users/member/ai_design_gallery/design{i:04d}": {"id": f"design{i:04d}", "createdAt": NOW}
            for i in range(main.MAX_SAVED_AI_DESIGNS)}
    docs["users/member/ai_design_gallery/sharedDesign"] = {
        "id": "sharedDesign", "createdAt": NOW - timedelta(days=9000),
    }
    docs["ai_design_public_gallery/sharedDesign"] = {"ownerUid": public_owner}
    store = _Store(docs)
    main._trim_firestore_group(store, store, "ai_design_gallery", main.MAX_SAVED_AI_DESIGNS,
                               "createdAt", "imagePath")
    assert "users/member/ai_design_gallery/sharedDesign" in store.deleted
    assert ("ai_design_public_gallery/sharedDesign" in store.deleted) is public_deleted


# --- The deployed entry point must return the JSON 500 --------------------------

def test_function_entry_point_returns_json_for_unhandled_errors(monkeypatch):
    def explode():
        raise RuntimeError("secret detail")

    monkeypatch.setitem(main.flask_app.view_functions, "health", explode)
    entry = getattr(main.api, "__wrapped__", main.api)
    request = type("Request", (), {"environ": EnvironBuilder(path="/api/health").get_environ()})()
    response = entry(request)
    assert response.status_code == 500
    assert response.get_json()["code"] == "INTERNAL_ERROR"
    assert response.get_json()["request_id"]
    assert "secret detail" not in response.get_data(as_text=True)


# --- One blank-page rule at every file size ------------------------------------

def _scan(mark=None):
    image = Image.new("RGB", (595, 842), (250, 249, 246))
    if mark:
        image.paste(mark, (300, 400, 304, 404))
    buffer = io.BytesIO()
    image.save(buffer, "PNG")
    document = fitz.open()
    page = document.new_page(width=595, height=842)
    page.insert_image(page.rect, stream=buffer.getvalue())
    return document


def test_scanned_blank_sheet_is_blank_but_a_small_mark_keeps_it():
    with _scan() as document:
        assert is_blank_page(document[0])
    with _scan(mark=(40, 40, 40)) as document:
        assert not is_blank_page(document[0])


def test_blank_check_covers_every_band_of_an_oversized_page(monkeypatch):
    monkeypatch.setattr(pdf_blank_pages, "MAX_BAND_PIXELS", 595 * 100)
    with _scan() as document:
        assert is_blank_page(document[0])
    with _scan(mark=(40, 40, 40)) as document:
        assert not is_blank_page(document[0])


def test_direct_and_storage_blank_removal_share_the_rule():
    assert pdf_tools.is_blank_page is is_blank_page
    assert pdf_utility_large_tools.is_blank_page is is_blank_page


# --- AI bleed charges one unit per page ----------------------------------------

def test_budget_counts_every_paid_call():
    assert ai_usage_guard._budget_update({"request_count": 3}, 5, NOW, 2)["request_count"] == 5
    with pytest.raises(AiUsageGuardError) as error:
        ai_usage_guard._budget_update({"request_count": 4}, 5, NOW, 2)
    assert error.value.code == "AI_SERVICE_BUDGET_EXHAUSTED"


def _pdf(pages):
    with fitz.open() as document:
        for _ in range(pages):
            document.new_page(width=200, height=300)
        return document.tobytes()


def _run_ai_bleed(monkeypatch, pages, outpaint):
    reserved, recorded = [], []

    @contextmanager
    def guard(uid, kind, units=1):
        reserved.append((uid, kind, units))
        yield

    monkeypatch.setattr(design_bleed, "guard_ai_usage", guard)
    monkeypatch.setattr(design_bleed, "record_image_generation", recorded.append)
    monkeypatch.setattr(design_bleed, "outpaint_bleed", outpaint)
    monkeypatch.setattr(design_bleed, "_deliver_pdf_response", lambda _uid, response, **_kw: response)
    app = Flask(__name__)
    with app.test_request_context("/", method="POST", data={"params": '{"edge_mode":"ai"}'}):
        response = design_bleed._run("member", "source.pdf", _pdf(pages))
    return response.status_code, reserved, recorded


def test_two_page_ai_bleed_reserves_and_records_two_calls(monkeypatch):
    status, reserved, recorded = _run_ai_bleed(monkeypatch, 2, lambda image, *_a, **_kw: image)
    assert status == 200
    assert reserved == [("member", "image", 2)]
    assert len(recorded) == 2


def test_too_many_pages_are_rejected_before_usage_is_reserved(monkeypatch):
    status, reserved, recorded = _run_ai_bleed(monkeypatch, 3, lambda image, *_a, **_kw: image)
    assert status == 400
    assert reserved == [] and recorded == []


def test_unexpected_bleed_failure_is_logged(monkeypatch, caplog):
    def explode(*_args, **_kwargs):
        raise RuntimeError("provider exploded")

    status, _reserved, _recorded = _run_ai_bleed(monkeypatch, 1, explode)
    assert status == 500
    assert "provider exploded" in caplog.text


# --- Passwords are used exactly as typed ---------------------------------------

def test_encrypt_keeps_spaces_in_the_password(monkeypatch):
    monkeypatch.setattr(pdf_tools, "_read_pdf", lambda: _pdf(1))
    monkeypatch.setattr(pdf_tools, "_pdf_response", lambda data, *_args: data)
    app = Flask(__name__)
    with app.test_request_context("/", method="POST", data={"password": " open me "}):
        data = pdf_tools.encrypt.__wrapped__("member")
    with fitz.open(stream=data, filetype="pdf") as document:
        assert not document.authenticate("open me")
        assert document.authenticate(" open me ")


# --- Browser contracts ---------------------------------------------------------

def test_saved_pdf_fallback_can_fetch_the_largest_allowed_file():
    source = (ROOT / "pdf-editor/index.html").read_text(encoding="utf-8")
    assert "const maxChunks = Math.ceil(maxSize / chunkSize) + 1;" in source
    assert "chunkNumber < maxChunks" in source


def test_login_offers_a_reset_that_does_not_reveal_registered_addresses():
    login = (ROOT / "login.html").read_text(encoding="utf-8")
    assert "auth.sendPasswordResetEmail(email)" in login
    assert "if (code === 'auth/user-not-found') showNotice(sent);" in login


def test_waiting_page_promises_no_email_and_rechecks_without_cache():
    page = (ROOT / "approval-waiting.html").read_text(encoding="utf-8")
    assert "안내 메일을 보내드립니다" not in page
    assert "ProgramAccess.clearCache(auth.currentUser)" in page
