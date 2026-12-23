"""사용설명서: 모든 프로그램에서 열리고, 이용 조건과 한도를 빠짐없이 알려 준다."""
import json
import re
import subprocess
from datetime import date
from pathlib import Path

import pytest


ROOT = Path(__file__).resolve().parents[2]
FOLDER = ROOT / "js" / "program-manuals"
NAMES = {
    "ai-design-maker": "표지 디자인 제작",
    "design-bleed": "완성 파일 도련 추가",
    "pdf-booklet": "PDF 소책자",
    "pdf-editor": "PDF 배치",
    "pdf-editor-advanced": "PDF편집",
    "pdf-suite": "PDF 유틸리티",
    "print-checker": "인쇄물 검토",
    "smart-print-layout": "스마트 인쇄배치",
}


@pytest.fixture(scope="module")
def manuals() -> dict:
    """설명서 파일을 실제로 실행해 화면이 받는 값을 그대로 가져온다."""
    files = [FOLDER / "catalog.js", *(FOLDER / f"{name}.js" for name in NAMES)]
    code = "globalThis.window=globalThis;" + "\n".join(path.read_text(encoding="utf-8") for path in files)
    code += "\nconsole.log(JSON.stringify(window.ProgramManuals.all()))"
    out = subprocess.run(["node", "-e", code], check=True, capture_output=True, text=True, timeout=30).stdout
    return {manual["id"]: manual for manual in json.loads(out)}


def test_every_program_has_a_complete_manual(manuals):
    assert {key: manual["name"] for key, manual in manuals.items()} == NAMES
    for key, manual in manuals.items():
        assert date.fromisoformat(manual["updated"]) >= date(2026, 12, 23), key
        assert manual["summary"], key
        assert 3 <= len(manual["quickStart"]) <= 6, key
        assert all(step["title"] and step["text"] for step in manual["quickStart"]), key
        assert all(item["label"] and item["body"] for section in manual["sections"] for item in section["items"]), key
        assert all(entry["q"] and entry["a"] for entry in manual["troubleshooting"]), key


def test_every_manual_tells_who_can_use_it_and_the_daily_limit(manuals):
    for key, manual in manuals.items():
        before = " ".join(manual["before"])
        assert "관리자가 승인한 회원" in before, key
        assert "하루 100번" in before and "한국 시간" in before, key
        assert "24시간" in before and "1시간" in before, key
    main = (ROOT / "backend" / "main.py").read_text(encoding="utf-8")
    assert "TEMP_OBJECT_RETENTION_HOURS = 24" in main
    delivery = (ROOT / "backend" / "utils" / "storage_delivery.py").read_text(encoding="utf-8")
    assert "RESULT_TTL_HOURS = 1" in delivery


def test_ai_manuals_disclose_cost_and_budget(manuals):
    cover = json.dumps(manuals["ai-design-maker"], ensure_ascii=False)
    bleed = json.dumps(manuals["design-bleed"], ensure_ascii=False)
    assert "AI 디자인을 누를 때마다 AI 사용 1회" in cover and "하루 기본 5회·월 50회" in cover
    assert "비용이 듭니다" in bleed and "하루 5번, 한 달 50번" in bleed


def test_manual_limits_match_the_programs(manuals):
    suite = json.dumps(manuals["pdf-suite"], ensure_ascii=False)
    tools = (ROOT / "js/pdf-suite/tools.js").read_text(encoding="utf-8")
    ocr = (ROOT / "js/pdf-suite/ocr-tools.js").read_text(encoding="utf-8")
    scan = (ROOT / "js/print-specialists/scan-cleanup.js").read_text(encoding="utf-8")
    assert "40MB, 30쪽" in suite and "MAX_MB = 40" in ocr and "MAX_PAGES = 30" in ocr
    assert "50MB, 20쪽" in suite and "maxMB: 50" in scan and "MAX_PAGES = 20" in scan
    assert "120쪽까지" in suite and "pdf.numPages > 120" in tools
    assert "모르는 암호는 풀 수 없습니다" in suite
    layout = json.dumps(manuals["smart-print-layout"], ensure_ascii=False)
    assert "300명" in layout and "1,000명" in layout


def test_every_program_screen_opens_its_manual():
    rail = (ROOT / "js/studio-rail.js").read_text(encoding="utf-8")
    opened = set(re.findall(r"manual: '([\w-]+)'", rail)) | set(re.findall(r"\? '(pdf-booklet)' : '(pdf-editor)'", rail)[0])
    cover = (ROOT / "ai-design-maker/index.html").read_text(encoding="utf-8")
    assert "home-modal.js" in cover and 'id="helpBtn"' in cover
    assert opened | {"ai-design-maker"} == set(NAMES)
    window = (FOLDER / "home-modal.js").read_text(encoding="utf-8")
    for key in opened:
        assert key in window
