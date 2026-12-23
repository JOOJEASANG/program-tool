"""PDF utility icon rendering and password-unlock expectations."""
from pathlib import Path
import subprocess
import fitz

ROOT=Path(__file__).resolve().parents[2]


def read(path):
    return (ROOT/path).read_text(encoding='utf-8')


def test_unlock_requires_correct_nonempty_password_when_user_password_exists():
    document=fitz.open()
    document.new_page().insert_text((50,70),'Password test')
    data=document.tobytes(encryption=fitz.PDF_ENCRYPT_AES_256,
                          owner_pw='private-owner-2026',user_pw='user-access-2026')
    document.close()
    secured=fitz.open(stream=data,filetype='pdf')
    try:
        assert secured.is_encrypted
        assert not secured.authenticate('')
        assert not secured.authenticate('wrong-password')
        assert secured.authenticate('user-access-2026')
    finally:
        secured.close()


def test_empty_password_auth_only_when_encryption_allows_it():
    document=fitz.open()
    document.new_page().insert_text((50,70),'Owner restrictions test')
    data=document.tobytes(encryption=fitz.PDF_ENCRYPT_AES_256,
                          owner_pw='owner-access-2026',user_pw='')
    document.close()
    secured=fitz.open(stream=data,filetype='pdf')
    try:
        assert secured.authenticate('')
    finally:
        secured.close()


def test_server_and_user_help_never_claim_password_recovery():
    route=read('backend/routers/pdf_tools.py')
    large=read('backend/routers/pdf_large_security.py')
    tools=read('js/pdf-suite/tools.js')
    manual=read('js/program-manuals/pdf-suite.js')
    assert 'source.is_encrypted and not source.authenticate(password)' in route
    assert '"PASSWORD_INVALID"' in route
    assert 'document.is_encrypted and not document.authenticate(password)' in large
    assert 'PDF_ENCRYPT_NONE' in route
    assert '암호를 모르는 파일은 풀 수 없습니다' in tools
    assert '모르는 암호는 풀 수 없습니다' in manual
