"""Keep production smoke expectations aligned with the assets being deployed."""
import importlib.util
from pathlib import Path
from urllib.parse import urlparse

import pytest


ROOT = Path(__file__).resolve().parents[2]
SPEC = importlib.util.spec_from_file_location(
    "smart_layout_deployment_smoke", ROOT / "scripts/smoke_smart_layout_deployment.py"
)
smoke = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(smoke)


@pytest.fixture
def deployed_assets(monkeypatch):
    assets = {
        "/smart-print-layout": (ROOT / "smart-print-layout/index.html").read_text(encoding="utf-8"),
        "/": (ROOT / "index.html").read_text(encoding="utf-8"),
    }

    def fetch_text(base_url, path, timeout):
        return base_url + urlparse(path).path, assets[urlparse(path).path]

    monkeypatch.setattr(smoke, "fetch_text", fetch_text)
    return assets


def test_production_smoke_accepts_current_deployment_assets(deployed_assets):
    smoke.verify("https://example.test", 1)


@pytest.mark.parametrize(
    ("current", "stale"),
    [
        ('data-home-static-professional="1"', ""),
        ("name:'표지 디자인 제작'", "name:'인쇄 디자인 보완'"),
        ("url:'smart-print-layout/'", "url:'missing-layout/'"),
    ],
)
def test_production_smoke_rejects_a_stale_or_broken_home(deployed_assets, current, stale):
    deployed_assets["/"] = deployed_assets["/"].replace(current, stale)
    with pytest.raises(RuntimeError, match="운영 홈에서 필수 항목"):
        smoke.verify("https://example.test", 1)
