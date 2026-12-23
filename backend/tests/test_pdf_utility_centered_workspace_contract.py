from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]


def test_backend_runtime_keeps_transient_utility_500_800_limits():
    main = (ROOT / "backend/main.py").read_text(encoding="utf-8")

    assert "PDF_UTILITY_FILE_BYTES = 500 * MIB" in main
    assert "PDF_UTILITY_TOTAL_BYTES = 800 * MIB" in main
    assert "timeout_sec=600" in main
    assert "memory=options.MemoryOption.GB_4" in main
