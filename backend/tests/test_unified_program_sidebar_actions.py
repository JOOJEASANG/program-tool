from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]


def read(path: str) -> str:
    return (ROOT / path).read_text(encoding="utf-8")


def test_print_checker_session_persistence_and_rules_are_owner_scoped():
    session = read("js/print-checker/session-persistence.js")
    firestore_rules = read("firestore.rules")
    storage_rules = read("storage.rules")

    assert "print_checker_sessions" in session
    assert "program-studio-print-checker-session" in session
    assert "print-checker-session-source" in session
    assert "PrintChecker?.selectProduct" in session
    assert "PrintChecker?.inspectFile" in session
    assert "PrintChecker?.setFileSide" in session
    assert "fileHasBleed" in session
    assert "adjX" in session and "adjY" in session and "adjScale" in session

    assert "match /users/{uid}/print_checker_sessions/{docId}" in firestore_rules
    assert "isOwner(uid) && approved(uid)" in firestore_rules
    assert "match /print_checker_sessions/{userId}/{sessionId}/{fileName}" in storage_rules
    assert "validPrintCheckerSessionUpload" in storage_rules
    assert "request.resource.metadata.ownerUid == userId" in storage_rules
    assert "request.resource.metadata.purpose == 'print-checker-session-source'" in storage_rules
