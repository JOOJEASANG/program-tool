from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]


def test_pdf_merge_order_is_checked_with_real_files_in_the_browser():
    smoke = (ROOT / "scripts/run_studio_workspace_smoke.mjs").read_text(encoding="utf-8")
    gate = (ROOT / ".github/workflows/quality-gate.yml").read_text(encoding="utf-8")

    assert "run('merge'" in smoke
    assert "dragTo(" in smoke
    assert "node scripts/run_studio_workspace_smoke.mjs" in gate
