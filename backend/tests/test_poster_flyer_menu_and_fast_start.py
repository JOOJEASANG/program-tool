import json
import shutil
import subprocess
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]


def source(relative: str) -> str:
    return (ROOT / relative).read_text(encoding="utf-8")


def open_app(key: str) -> str:
    """apps/index.html의 이동 코드를 실제로 실행해 어디로 가는지 돌려준다."""
    script = source("apps/index.html").partition("<script>")[2].partition("</script>")[0]
    assert "location.replace" in script
    code = (
        "const location={pathname:%s,replace(to){console.log(to)}};" % json.dumps(f"/apps/{key}")
        + script
    )
    return subprocess.run([shutil.which("node"), "-e", code], check=True, capture_output=True, text=True).stdout.strip()


def test_old_app_addresses_open_the_current_programs():
    assert open_app("pdf-layout") == "/pdf-editor/?app=layout"
    assert open_app("booklet/") == "/pdf-editor/?app=booklet"
    assert open_app("cover") == "/print-checker?product=cover"
    assert open_app("poster") == open_app("flyer") == "/print-checker?product=flyer"
    assert open_app("notice") == open_app("invitation") == "/print-checker?product=invitation"
    assert open_app("leaflet") == "/print-checker?product=leaflet"
    assert open_app("toString") == open_app("없는주소") == "/"


def test_app_addresses_do_not_wrap_programs_in_a_second_screen():
    page = source("apps/index.html")
    assert "<iframe" not in page
    assert "/design-editor/" not in page
    assert not (ROOT / "js/studio-app-shell.js").exists()
