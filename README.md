# Program Studio

Firebase Hosting과 Python Cloud Functions로 운영하는 PDF·인쇄 실무 도구입니다.

- 운영 주소: <https://program-tool.web.app>
- Firebase 프로젝트: `program-tool`
- 프런트엔드: HTML, CSS, JavaScript
- 백엔드: Flask, Firebase Functions, PyMuPDF
- 데이터: Firebase Authentication, Firestore, Cloud Storage

## 현재 운영 프로그램

| 프로그램 | 운영 경로 | 주요 기능 |
| --- | --- | --- |
| 인쇄물 검토 | `/print-checker` | 표지·전단·리플렛·초대장·안내장 등 완성 인쇄물의 규격, 재단선, 도련, 안전영역, 책등, 접지선 검토 |
| 표지 디자인 제작 | `/ai-design-maker` | 앞표지·뒷표지·책등 캔버스 편집, 책등 자동 계산, AI 배경 디자인, 벡터 글자 인쇄용 PDF 출력 |
| 완성 파일 도련 추가 | `/ai-design-maker/bleed` | 이미 완성된 PDF·이미지 원본을 유지하면서 사방 도련을 이어 주는 도구(표지 디자인 제작에서 연결) |
| 스마트 인쇄배치 | `/smart-print-layout` | PDF·이미지 실제 크기를 읽어 용지를 자동 배치하고 양면 위치를 맞춘 출력용 PDF 생성 |
| PDF 유틸리티 | `/pdf-suite` | 합치기·나누기·순서 정리·이미지 변환·압축·암호·인쇄 전 검사·글자 인식·컬러와 흑백 쪽 나누기 등 PDF 도구 20가지 |
| PDF 배치 · 소책자 | `/pdf-editor` | 페이지 순서, 한 면에 여러 쪽(N-up) 배치, 소책자 배열, 출력 설정을 담당하는 canonical PDF 배치 엔진 |
| PDF편집 | `/pdf-editor-advanced` | 회전·크기·위치·자르기·글자와 이미지 넣기·여백·머리말/꼬리말·쪽번호와 문서 인쇄 검토를 제공하는 독립 편집기 |
| 예전 PDF 검사 주소 | `/pdf-preflight` | PDF 유틸리티의 인쇄 전 검사(`/pdf-suite?tool=preflight`)로 이동 |
| 표지 검토 호환 진입점 | `/perfect-binding-cover` | 기존 무선제본 표지 주소를 현재 인쇄물 검토 흐름으로 연결 |
| PDF 편집 호환 진입점 | `/tools/pdf-editor.html` | 기존 PDF 편집 URL을 canonical PDF 편집기로 연결 |
| 표지 검토 호환 진입점 | `/tools/perfect-binding-cover.html` | 기존 표지 검토 URL을 현재 인쇄물 검토 흐름으로 연결 |

### 인쇄물 검토

`/print-checker`는 완성된 인쇄물 파일을 제작 규격과 대조하는 검토 도구입니다.

- 재단선·도련·안전영역 확인
- 표지 책등 검토
- 리플렛 접지선 확인
- 초대장/안내장 1p 앞면 · 2p 뒷면 확인과 가변 접지 위치 검토
- PDF/이미지 원본의 실제 규격과 설정값 비교
- `/apps/cover`, `/apps/poster`, `/apps/flyer`, `/apps/invitation`, `/apps/notice`, `/apps/leaflet` 호환 주소 지원
- 문서 PDF의 인쇄용지·재단 규격 검토는 `/pdf-editor-advanced`의 **문서 인쇄 검토**가 담당

### 표지 디자인 제작

`/ai-design-maker`는 승인 회원용 표지 제작 도구입니다. 왼쪽 도구, 가운데 캔버스로 이루어집니다.

- 전체 펼침(뒷표지·책등·앞표지)과 한 면씩 보기, 재단선·안전 영역 표시
- 내지 종이와 쪽수로 책등 계산, 직접 입력, 책등 없음(중철)
- 문구·이미지(PNG·JPG·WEBP·PDF)·도형을 끌어 옮기고 크기·각도 조절, 자석 맞춤, 순서·잠금·복제, 되돌리기
- 배경과 요소를 면마다 따로 저장. AI 배경은 앞표지만, 뒷표지만, 전체 중 선택(`gpt-image-2`)
- 용도 10가지(보고서·제안·행사·학원교재·과목별·자료집·대학·보건·교회·작품집)로 나눈 벡터 표지 디자인 96종에서 골라 제목·색만 바꿔 AI 없이 적용하거나 AI 요청 완성(`js/cover-studio/design-*.js`)
- 전체를 만들 때 AI는 앞뒤 두 면만 그리고 책등은 규격 폭 그대로 프로그램이 칠함(그림을 이어 그리는 방식도 선택 가능)
- 화면과 PDF가 같은 글자 윤곽선을 사용. TrimBox·BleedBox·재단선 표시, 펼침 한 장 또는 면별 PDF, PNG 출력(색상은 RGB)
- 브라우저 자동 저장, 계정 저장(8개), 백업 파일, 예전 AI 표지 보관함 가져오기
- 잘 나온 AI 요청을 내 프롬프트에 저장(30개)하고 다른 표지에서 불러오기, 만든 디자인의 프롬프트 다시 쓰기

`/ai-design-maker/bleed`는 완성된 고객 파일의 도련만 이어 주는 별도 화면입니다.

### 스마트 인쇄배치

`/smart-print-layout`은 PDF와 이미지의 실제 크기를 기준으로 출력 용지를 자동 구성합니다.

- 출력 방향과 파일 크기에 따른 자동 배치
- 앞면·뒷면 양면 위치 보정
- 출력용 PDF 생성

### PDF 도구

- `/pdf-suite`: PDF 유틸리티. `?tool=이름`으로 원하는 도구를 바로 엽니다(예: `?tool=merge`, `?tool=preflight`)
- `/pdf-editor`: canonical PDF 배치·소책자 엔진
- `/pdf-editor-advanced`: 독립 PDF편집 + 문서 인쇄 검토
- `/pdf-preflight`, `/tools/preflight`: PDF 유틸리티의 인쇄 전 검사로 이동하는 예전 주소
- `/apps/pdf-layout`, `/apps/booklet`: PDF 배치·소책자 화면으로 바로 이동하는 예전 주소
- `/perfect-binding-cover`, `/tools/*.html`: 기존 공개 URL 호환 진입점

PDF 검수 결과는 인쇄소의 RIP/프리플라이트 결과를 대체하지 않습니다.

과거 `design-editor`, `document-editor`, `image-editor`, `simple-editor` 런타임은 운영 트리에서 제거된 상태를 유지합니다. 기능은 현재 canonical runtime에서 관리하고 호환 URL은 얇은 진입점으로 유지합니다.

## 저장소 구조

- `apps/`: 예전 주소를 지금 프로그램으로 보내는 이동 페이지
- `css/studio-shell.css`, `js/studio-rail.js`: 작업 프로그램이 함께 쓰는 화면 틀(왼쪽 도구 막대·설정 칸·위 막대·상태 줄)
- `css/studio-workspace.css`, `css/site-pages.css`: 홈·로그인·안내·관리자 화면
- `print-checker/`, `js/print-checker/`, `css/print-checker.css`: 인쇄물 검토
- `ai-design-maker/index.html`, `js/cover-studio/`, `css/cover-studio.css`: 표지 디자인 제작
- `ai-design-maker/bleed.html`, `js/design-bleed-enhancer.js`, `css/design-bleed-enhancer.css`: 완성 파일 도련 추가
- `pdf-editor/`, `js/pdf-editor/`, `css/pdf-layout-editor.css`: canonical PDF 배치·소책자 엔진
- `pdf-editor-advanced/`, `js/pdf-editor-advanced/`: 독립 PDF편집과 문서 인쇄 검토
- `pdf-suite/`, `js/pdf-suite/`, `css/pdf-suite.css`: PDF 유틸리티
- `smart-print-layout/`, `js/smart-print-layout/`: 인쇄 배치 도구
- `backend/`: Firebase Functions / Flask API
- `scripts/`: 배포 준비·정적 검사·브라우저 smoke 실행기
- `tests/`, `backend/tests/`: 프런트·백엔드·Firebase 규칙 회귀검사
- `docs/`: 운영·보안·구조 문서

실제 Firebase Hosting 배포물은 저장소 전체가 아니라 `scripts/prepare_hosting_dist.py`가 생성하는 `.firebase-hosting/` allowlist 디렉터리입니다.

## 로컬 개발

CI 기준 런타임은 Python 3.11, Node.js 24입니다.

```bash
python3.11 -m venv .venv
. .venv/bin/activate
python -m pip install -r backend/requirements-dev.txt
npm ci
```

백엔드와 저장소 정적 검사를 실행합니다.

```bash
cd backend
PYTHONPATH=. python -m pytest -q
cd ..

python -m compileall -q backend scripts
find js -type f -name '*.js' -print0 | xargs -0 -n1 node --check
node --check sw.js
python scripts/check_inline_js.py
python scripts/check_version_sync.py
python scripts/validate_static_references.py
python scripts/validate_runtime_assets.py
python scripts/validate_route_budgets.py
python scripts/validate_modular_apps.py
# CI와 같은 배포용 HTML을 만든 뒤 검사합니다. 바뀐 HTML은 커밋하지 않습니다.
python scripts/inject_boot_guard.py
python scripts/validate_release_hygiene.py
```

Firebase Rules 검사는 CI와 동일하게 Firebase CLI 15.28.1을 사용할 수 있습니다.

```bash
npx firebase-tools@15.28.1 emulators:exec \
  --only firestore,storage \
  --project demo-program-tool \
  "npm run test:rules"
```

## 배포

`main` 브랜치 배포 전 품질 게이트에서 다음을 확인합니다.

- Python compile + pytest
- JavaScript 및 inline JavaScript 문법
- JSON 형식
- 정적 자산 경로와 runtime asset manifest
- route bootstrap budget
- 브라우저 smoke(배포본의 모든 화면을 넓은 화면과 휴대전화 폭으로 여는 `scripts/run_studio_workspace_smoke.mjs` 포함)
- 독립 앱 경계
- Firebase Firestore/Storage Rules
- Hosting allowlist, 보안 헤더, 캐시 정책

수동 검증·배포:

```bash
python scripts/inject_boot_guard.py
python scripts/validate_hosting_delivery.py
firebase deploy --project program-tool --force --non-interactive
```

Hosting 배포 직전 `scripts/prepare_hosting_dist.py`가 `.firebase-hosting/`을 새로 만들기 때문에 저장소에 남아 있는 개발 문서·테스트·백엔드 소스는 정적 Hosting으로 공개되지 않습니다.

화면 동작이 바뀌는 릴리스에서는 `version.json`, `sw.js`, `js/sw-register.js`, `js/firebase-config.js`의 버전 계약을 함께 확인해야 하며 `scripts/check_version_sync.py`가 불일치를 차단합니다.

## AI 표지 제작 서버 설정

AI 표지 제작은 서버의 OpenAI 키를 사용하며 브라우저에 키를 노출하지 않습니다. 기본 이미지 모델은 `gpt-image-2`입니다. 품질은 요청마다 정해지며, 사용자가 고품질을 고르면 `high`, 그 외에는 `medium`으로 생성합니다.

비용이 발생하는 AI endpoint는 Firestore transaction 기반 사용자별 보호를 적용합니다. 이미지 생성은 10분에 5회까지 시작할 수 있으며 동시 실행은 1개로 제한합니다. 이는 승인 회원의 일일 사용량을 제한하는 상품 quota가 아니라 자동화된 과다 호출과 중복 실행을 차단하는 운영 안전장치입니다.

```env
OPENAI_API_KEY=
OPENAI_ADMIN_KEY=
OPENAI_PROJECT_ID=
# Legacy clients without a model selection use this default.
# UI supports gpt-image-2, gpt-image-2.5-flare, gpt-image-2.5-sunburst,
# gpt-image-1.5 and gpt-image-1-mini; project access is required.
OPENAI_AI_IMAGE_MODEL=gpt-image-2
```

관리자 화면의 **AI 비용** 메뉴는 OpenAI의 `/organization/costs`와 `/organization/usage/images` 관리자 API를 서버에서 조회합니다. 실제 청구 집계는 USD로 표시하며, 브라우저에는 OpenAI 키를 노출하지 않습니다.

- `OPENAI_ADMIN_KEY`: 실제 비용·조직 사용량 조회에 필요한 OpenAI Admin API 키입니다. 일반 프로젝트 API 키와 별도이며 서버 환경에만 설정합니다.
- 운영 환경은 Firebase Secret Manager의 `OPENAI_ADMIN_KEY`를 함수에 바인딩합니다. Secret을 등록한 뒤 다음 운영 배포부터 관리자 실제 비용 조회가 활성화됩니다.
- `OPENAI_PROJECT_ID`: Program Studio가 사용하는 OpenAI 프로젝트 ID입니다. 설정하면 비용과 이미지 사용량을 해당 프로젝트로 제한합니다.
- `OPENAI_PROJECT_ID`를 설정하지 않으면 화면에 **OpenAI 조직 전체 비용**이라고 명확히 표시합니다.
- OpenAI 비용 집계에는 짧은 반영 지연이 있을 수 있습니다.
- Program Studio는 성공한 AI 표지 배경 생성 횟수를 Firestore의 서버 전용 일별 집계로 별도 기록합니다. 내부 생성 횟수는 이 기능이 배포되는 2026-09-22 이후 성공 생성부터 누적되며, 운영 분석용으로 OpenAI의 실제 청구 금액을 대체하지 않습니다.

## 미저장 파일 자동 정리 (모든 프로그램 공통)

서버에 임시 업로드되는 원본 자료는 **24시간 경과 후**, 생성 결과 PDF는 **1시간 경과 후** 시간별 스케줄러에서 정리합니다. 실제 삭제는 다음 실행까지 지연될 수 있으며 Cloud Storage의 하루 수명 주기 규칙은 안전망입니다. 다운로드 토큰 URL은 삭제될 때까지 접근 가능할 수 있습니다(서명 URL은 15분 만료). 브라우저에서만 처리한 파일은 서버에 보관하지 않습니다.

- **자동 삭제 대상:** `pdf_temp/`, `preflight_temp/`, `pdf_results/`. PDF배치·PDF편집·PDF유틸리티·PDF 검사·스마트 인쇄배치 등의 서버 임시 작업 파일을 통합 관리합니다.
- **보존 대상:** 사용자가 명시적으로 저장한 `pdf_sessions/`, `print_checker_sessions/`, `design_projects/`, `ai_design_gallery/`, `ai_design_public_gallery/`와 이에 연결된 편집 저장본. PDF 편집·고급 편집·스마트 배치·인쇄물 검사 저장본은 기존 저장본을 개수 초과로 자동 삭제하지 않습니다. 신규 저장은 프로그램별 한도에 따르며 디자인 프로젝트와 AI 보관함의 기존 정책은 유지합니다.
- **원본 보호:** 사용자의 PC에 보관한 파일, 이미 다운로드한 결과 파일은 서버 자동 정리 기능으로 삭제하지 않습니다.
- **배포 보장:** `scripts/ensure_temp_storage_lifecycle.py`가 운영 배포 시 실제 버킷 규칙을 생성·확인하며 기존의 무관한 버킷 정책은 유지합니다. `scripts/check_cloud_external_state.py`로 읽기 검증할 수 있습니다.

작업을 24시간 이상 이어갈 계획이라면 해당 프로그램의 **편집 저장** 기능으로 별도 저장하세요. 임시 서버 파일은 편집 저장본을 대신하지 않으며, 업로드 직후 바로 만료되는 정책도 아닙니다.

## 운영 보안

- API는 Firebase ID 토큰과 프로그램 접근 상태를 확인합니다.
- 관리자 권한은 Firebase custom claim `admin: true`만으로 판단합니다.
- Firestore와 Storage는 허용한 경로 외 default deny 원칙을 사용합니다.
- Hosting은 allowlist staging과 보안 헤더 검사를 통과한 파일만 배포합니다.
- GitHub Actions 배포 인증은 WIF/ADC만 사용합니다. WIF 구성이 없으면 배포가 중단됩니다.

관리자 claim 전환 절차는 `docs/admin-security-migration.md`를 참고합니다.

## 정리 원칙

1. 실제 운영 경로에서 사용하지 않는 독립 화면·실험 파일은 운영 트리에 남기지 않습니다.
2. 기능은 canonical runtime 한 곳에서 소유하고 호환 URL은 얇은 진입점으로 유지합니다.
3. `/apps/pdf-layout`과 `/apps/booklet`은 PDF 엔진을 복제하지 않습니다.
4. 제거된 독립 디자인 편집기 계열은 되살리지 않고, 인쇄파일 검토는 `/print-checker`, 표지 제작은 `/ai-design-maker`가 각각 한 곳에서 소유합니다.
5. 문서 PDF의 인쇄용지·재단 규격 검토는 `/pdf-editor-advanced` 한 곳에서 소유하고 `/print-checker/?product=book-review`는 호환 리다이렉트만 유지합니다.
6. 배포 대상 여부는 파일 위치가 아니라 Hosting allowlist를 기준으로 판단합니다.

### 인쇄 출력과 AI 전체 사용량 보호 (2026-09-27)

벡터 PDF는 배경 원본 픽셀, Pretendard 문구의 벡터 윤곽선, 도형 경로, 로고 투명도를 보존하며 재단/도련 박스를 기록합니다. 시스템 글꼴은 임의 대체하지 않으며 기존 이미지 PDF를 선택할 수 있습니다. 원본 해상도보다 큰 300dpi 출력은 배경을 확대하는 것이므로 화면의 실효 dpi를 확인합니다. 모든 출력은 RGB입니다.

보관함은 새 배경/로고 원본을 개인 경로에 저장하며, 다른 승인 회원에게는 별도 공유 미리보기만 제공합니다. 새 Storage/Firestore Rules와 Functions 정리 코드도 함께 배포해야 합니다. 기존 background.jpg 기록은 계속 읽습니다.

운영자가 `backend/.env.program-tool` 등 배포 환경에 `AI_IMAGE_DAILY_LIMIT`, `AI_IMAGE_MONTHLY_LIMIT`를 양의 정수로 설정하면 서비스 전체 이미지 생성 **시도 횟수**를 서울 시간의 일/월 단위로 제한합니다. 운영 환경에서 설정하지 않으면 기본값(이미지 일 5회·월 50회)이 적용되고, 0으로 설정하면 제한 해제가 아니라 AI 요청이 503으로 차단됩니다. 개발 환경에서만 미설정 시 제한이 없습니다. AI 도련은 페이지마다 1회로 계산합니다. 사용자 제한과 전체 제한은 같은 Firestore 트랜잭션으로 예약하므로 동시 요청으로 초과할 수 없습니다. 실패 요청도 차감합니다. 금액 기준 청구 상한이 아니며 실제 비용은 관리자 AI 비용 화면에서 확인합니다. 한도는 실제 사용 규모에 맞춰 운영자가 설정합니다.