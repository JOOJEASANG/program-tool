# Program Studio 구조

이 문서는 2026-12-24 기준 운영 `main` 구조를 설명합니다. 과거 디자인/문서/이미지 편집기 실험 구조는 현재 운영 트리에서 제거되어 있으며, 실제 배포 경로와 canonical runtime을 기준으로만 기록합니다.

## 1. 운영 화면

### 기본/계정 화면

- `index.html`: 서비스 홈
- `login.html`: 로그인·회원가입
- `approval-waiting.html`: 승인 대기 상태
- `guide.html`: 이용안내
- `terms.html`, `privacy.html`: 약관·개인정보처리방침

### 승인 회원 운영 프로그램

홈 런처는 다음 6개 프로그램을 운영합니다.

- `print-checker/index.html`: 인쇄물 검토
- `ai-design-maker/index.html`: 표지 디자인 제작 (`ai-design-maker/bleed.html`: 완성 파일 도련 추가)
- `smart-print-layout/index.html`: 스마트 인쇄배치
- `pdf-editor/index.html`: PDF 배치·소책자
- `pdf-editor-advanced/index.html`: PDF편집
- `pdf-suite/index.html`: PDF 유틸리티

예전 `/pdf-preflight`는 `firebase.json`에서 `/pdf-suite?tool=preflight`로 보냅니다. 모든 운영 프로그램은 로그인과 관리자 승인 상태를 공통 접근 조건으로 사용합니다.

### 호환 진입점

- `perfect-binding-cover/index.html`
- `tools/pdf-editor.html`
- `tools/perfect-binding-cover.html`
- `dashboard.html`
- `legal/*.html`

호환 진입점은 기능을 복제하지 않고 canonical 화면으로 연결하기 위한 얇은 경로입니다.

## 2. `/apps/**` 라우팅

Firebase Hosting은 `/apps/**`를 `apps/index.html`로 연결합니다.

### 인쇄물 계열

다음 경로는 더 이상 별도 디자인 편집기를 로드하지 않고 `print-checker`로 즉시 이동합니다.

- `/apps/cover` → `/print-checker?product=cover`
- `/apps/poster`, `/apps/flyer` → `/print-checker?product=flyer`
- `/apps/invitation`, `/apps/notice` → `/print-checker?product=invitation`
- `/apps/leaflet` → `/print-checker?product=leaflet`

`design-editor`, `document-editor`, `image-editor`, `simple-editor` 런타임은 운영 트리에 존재하지 않습니다.

### PDF 계열

- `/apps/pdf-layout` → `/pdf-editor/?app=layout`
- `/apps/booklet` → `/pdf-editor/?app=booklet`

소유권:

- `apps/index.html`: 예전 주소를 지금 프로그램으로 보내는 이동 표
- `js/pdf-editor/standalone-app-profile.js`: layout/booklet 프로필
- `js/pdf-editor/app-boundary.js`: 앱별 UI 경계
- `js/pdf-editor/route-runtime.js`: PDF route 보조 모듈 로더

PDF 기능 자체는 `/apps/**`에 복제하지 않고 `pdf-editor` canonical runtime이 소유합니다.

## 3. 인쇄물 검토와 AI 제작 경계

### 인쇄물 검토

주요 파일:

- `print-checker/index.html`
- `css/print-checker.css`
- `js/print-checker/print-checker.js`
- `js/print-checker/core-api.js`
- `js/print-checker/access.js`
- `js/print-checker/duplex-upload-v1.js`: 앞면·뒷면 파일과 ‘파일 확인하기’ 실행 순서
- `js/print-checker/content-preflight.js`: 파일 내용 확인. 글자 위치는 브라우저에서, 색상·글꼴·사진 해상도는 서버의 PDF 검사(`preflight_svc.py`)로 확인
- `js/print-checker/invitation-duplex-fold.js`: 초대장의 접는 위치. 뒷면의 자리는 `foldOnSide('back')`로만 구함

현재 정책:

- 완성 인쇄물의 규격·도련·안전영역·책등·접지와 실제 파일을 대조
- 초대장/안내장 2페이지 PDF는 1p 앞면 · 2p 뒷면으로 사용
- 초대장/안내장 접지는 방향과 실제 위치(mm)를 지정 가능
- 리플렛 기존 접지 로직 유지
- 서버 확인은 모두가 나눠 쓰는 하루 처리 횟수를 쓰므로 ‘파일 확인하기’를 눌렀을 때만, 파일마다 한 번 실행
- 색상은 pdf.js로 판단하지 않음(CMYK도 RGB로 바꿔 돌려줌)
- 문서 PDF의 인쇄용지·재단 규격 검토는 `pdf-editor-advanced`의 **문서 인쇄 검토**가 소유
- `/print-checker/?product=book-review`는 기존 즐겨찾기를 위한 호환 리다이렉트만 유지
- 사용횟수 제한 없이 승인 회원 여부만 접근 조건으로 사용

### 표지 디자인 제작

주요 파일:

- `ai-design-maker/index.html`, `css/cover-studio.css`
- `js/cover-studio/model.js`: 규격·면·요소 계산과 출력 전 확인(화면에 의존하지 않음)
- `js/cover-studio/text.js`: 글자 배치. 화면과 PDF가 같은 윤곽선을 사용
- `js/cover-studio/assets.js`: 이미지·PDF 원본 관리
- `js/cover-studio/stage.js`: 캔버스 표시와 직접 조작
- `js/cover-studio/ai.js`: AI 배경 요청
- `js/cover-studio/export.js`: PDF·PNG 출력
- `js/cover-studio/store.js`: 브라우저·계정·백업 파일 저장, 내 프롬프트 저장, 예전 보관함 변환
- `js/cover-studio/prompt-catalog.js`: 12개 용도의 추천 프롬프트 및 검색
- `js/cover-studio/prompts.js`: 추천 프롬프트와 내 프롬프트 창(저장·불러오기·이름 바꾸기·지우기)
- `js/cover-studio/design-kit.js`: 표지 디자인을 그리는 공통 도형, 선 아이콘, 디자인 틀
- `js/cover-studio/design-work.js`: 보고서·제안·행사·자료집·작품집 표지 디자인
- `js/cover-studio/design-study.js`: 학원교재·과목별·대학·보건·교회 표지 디자인
- `js/cover-studio/design-calm.js`: 여백이 넓은 차분한 표지 디자인(보고서·제안·행사·자료집·대학·보건·교회·작품집)
- `js/cover-studio/design-list.js`: 용도 분류, 추천 배색, 가로 표지 그림 배치, 디자인 목록
- `js/cover-studio/designs.js`: 표지 디자인의 미리보기·문구 배치와 고르기 창
- `js/cover-studio/app.js`: 도구 패널과 작업 상태
- `backend/routers/preflight_ai_design.py`, `backend/services/ai_cover_image.py`

현재 정책:

- 배경과 요소는 면(뒷표지·책등·앞표지)마다 따로 저장하고, AI는 배경 그림만 만듦
- 내 프롬프트는 `users/{uid}/cover_prompts/{p00~p29}`에 저장. Firestore 규칙이 자리 번호로 30개 상한을 보장
- OpenAI API 키는 브라우저에 노출하지 않음
- 장시간 생성 요청은 Firebase ID 토큰을 포함해 Functions 직접 URL로 전송
- 글자와 도형은 벡터로 출력하며 색상은 RGB
- 이전 AI 표지 편집기(`js/ai-design-maker.js` 등)는 제거함. 계정의 예전 표지 보관함은 `store.js`가 새 작업으로 변환

관련 회귀검사는 제거된 편집기 자산이 다시 유입되지 않도록 경계를 고정합니다.

## 4. PDF 프런트엔드 소유권

### PDF 배치·소책자

- `pdf-editor/index.html`: canonical 화면
- `js/pdf-editor/core-runtime.js`: 핵심 런타임
- `js/pdf-editor/route-runtime.js`: route별 보조 모듈
- `js/pdf-editor/app-boundary.js`: layout/booklet 전용 경계
- `js/pdf-editor/standalone-app-profile.js`: 독립 앱 프로필
- `js/pdf-editor/booklet-geometry.js`: 중철 소책자의 쪽 순서와 자리 계산. 서버의 `backend/services/pdf_booklet.py`와 항상 같은 결과를 내야 하며 `backend/tests/test_booklet_geometry_parity.py`가 확인합니다.
- `js/pdf-editor/booklet-settings.js`: 소책자 설정, 미리보기 한 면, 저장 요청 값(`window.PdfBooklet`)의 유일한 소유자

### PDF편집

`pdf-editor-advanced`는 기존 N-up/소책자 UI를 끌어오지 않는 독립 편집기이며 문서 인쇄 검토도 이 runtime이 소유합니다.

- `pdf-editor-advanced/index.html`
- `css/pdf-editor-advanced.css`
- `js/pdf-editor-advanced/app.js`
- `js/pdf-editor-advanced/state.js`
- `js/pdf-editor-advanced/preview.js`
- `js/pdf-editor-advanced/api.js`
- `js/pdf-editor-advanced/workspace-inline-review-v4.js`: 편집 화면 안에서 재단선·안전영역 검토

### PDF 유틸리티

- `pdf-suite/index.html`, `css/pdf-suite.css`
- `js/pdf-suite/workspace.js`: 도구 목록과 찾기, `?tool=이름` 바로 열기
- `js/pdf-suite/tool-panel.js`: 모든 도구가 함께 쓰는 작업 카드(파일·설정·진행·결과)
- `js/pdf-suite/tools.js`: 합치기·나누기·순서 정리·이미지 변환 등. 합치기와 나누기는 120MB까지 브라우저에서 먼저 처리해 서버 하루 한도를 아낌
- `js/pdf-suite/server-jobs.js`: 압축·암호·인쇄 전 검사처럼 서버가 처리하는 작업
- `js/pdf-suite/ocr-tools.js`: 글자 인식
- `js/pdf-suite/color-pages.js`: 컬러·흑백 쪽 나누기. 쪽을 브라우저에서 그려 눈에 보이는 색으로 판정하고, 저장은 `tools.js`의 `takePages`를 함께 씀
- `js/print-specialists/scan-cleanup.js`, `js/pdf-print-auto-fix.js`, `js/pdf-large-output-tiling.js`: 스캔 정리, 인쇄용 고치기, 대형 출력 나누기

## 5. 백엔드

Firebase Functions 진입점은 `backend/main.py`이며 Flask router와 PDF 서비스를 연결합니다.

주요 router:

- `backend/routers/pdf.py`
- `backend/routers/pdf_advanced.py`
- `backend/routers/pdf_tools.py`
- `backend/routers/pdf_utility.py`
- `backend/routers/preflight.py`

주요 service:

- `backend/services/pdf_engine.py`: PDF 배치/렌더링 핵심
- `backend/services/pdf_advanced_engine.py`: 고급 PDF 편집 처리
- `backend/services/pdf_ops.py`: 공통 PDF 연산
- `backend/services/pdf_text_renderer.py`: 워터마크·머리말·꼬리말·페이지 번호
- `backend/services/pdf_fonts.py`: 서버가 그리는 글자의 글꼴. `backend/fonts/`의 글꼴에서 쓴 글자만 뽑아 PDF 안에 넣음
- `backend/services/pdf_print_marks.py`: 인쇄 표시
- `backend/services/pdf_booklet.py`: 중철 소책자의 쪽 순서와 자리 계산(mm)
- `backend/services/pdf_tiling.py`: 대형 출력 타일링
- `backend/services/preflight_svc.py`: PDF 검사
- `backend/services/preflight_auto_fix.py`, `preflight_repair.py`: 제한적 자동 수정/복구
- `backend/services/smart_print_layout.py`: 스마트 인쇄 배치. 뒷면의 방향과 도련 간격은 `js/smart-print-layout/app.js`의 미리보기와 같은 규칙을 써야 하며 `backend/tests/test_smart_layout_print_direction.py`가 확인
- `backend/services/design_bleed_extension.py`: 완성 파일의 도련 채우기. 도련은 원본과 같은 색 방식(CMYK·흑백·RGB)으로 만듦

## 6. 공통 프런트엔드

### PDF 읽기

`js/pdf-read-options.js`의 `window.PdfReadOptions`를 모든 `getDocument()`에 넘깁니다. 한글 문자표와 기본 글꼴의 주소이며, 빠뜨리면 글꼴이 들어 있지 않은 PDF의 글자가 화면과 결과에서 사라집니다.

### 화면 틀

작업 프로그램은 모두 같은 틀을 씁니다. 왼쪽 도구 막대에서 고른 도구 하나의 설정만 옆 칸에 보이고, 가운데가 작업 화면, 위 막대 오른쪽이 저장 단추입니다.

- `css/studio-shell.css`: 도구 막대·설정 칸·위 막대·상태 줄과 단추·입력 칸 모양
- `js/studio-rail.js`: 화면별 도구 목록(`SCREENS`). `<html data-suite-screen="…">`과 설정 칸의 `data-ps-tool="…"`을 짝지음
- `css/studio-workspace.css`, `css/site-pages.css`, `css/program-studio-ui-v2.css`: 홈·계정·안내 화면과 빠른 실행
- `js/program-studio-ui-v2.js`: 빠른 실행(Ctrl+K)과 프로그램 목록
- `js/program-manuals/`: 프로그램별 사용방법

색과 글꼴은 `--ps-*` 변수로만 정합니다. 네 CSS 파일의 값이 같아야 하며 시험이 이를 확인합니다. 새 도구는 설정 칸에 `data-ps-tool`을 붙이고 `SCREENS`에 한 줄을 더합니다.

### 공통 코드

- `js/firebase-config.js`: Firebase 초기화, 인증, 공통 접근 제어
- `js/api.js`: 인증 API 호출과 결과 전달
- `js/app-boot-guard.js`: 화면 초기 부팅 가드
- `js/app-version.js`: 배포 버전 보조 처리
- `js/sw-register.js`: 과거 서비스워커/캐시 호환 정리와 런타임 연결
- `sw.js`: 과거 클라이언트 호환·복구용 서비스워커 파일
- `version.json`: 사이트 배포 버전 기준

## 7. Hosting 배포 구조

Firebase Hosting의 `public`은 저장소 루트가 아니라 `.firebase-hosting`입니다.

`scripts/prepare_hosting_dist.py`가 다음 원칙으로 배포 디렉터리를 생성합니다.

- 필수 root HTML/정적 파일만 복사
- `apps`, `css`, `js`, `print-checker`, `ai-design-maker`, `smart-print-layout`, `pdf-editor`, `pdf-editor-advanced`, `pdf-suite`, `perfect-binding-cover`, `tools`, `legal`, `assets`, `images`, `fonts` 등 허용된 정적 디렉터리만 복사
- `backend`, `docs`, `tests`, `.github`, Markdown, Python 소스는 Hosting에서 제외
- 배포 단계에서 필요한 PDF 보조 런타임을 명시적으로 주입
- 금지 파일이 `.firebase-hosting`으로 누출되면 실패

독립 개발용 HTML을 저장소에 두더라도 allowlist에 없으면 운영 Hosting에는 배포되지 않습니다. 다만 유지 가치가 없는 미배포 런타임 파일은 저장소 자체에서도 제거합니다.

## 8. 품질 게이트

`.github/workflows/quality-gate.yml`은 다음을 검사합니다.

- Python 3.11 compile + pytest
- Node.js 24 JavaScript 문법 검사
- inline JavaScript 검사
- JSON 유효성
- 배포 버전 동기화
- 정적 자산 경로
- runtime asset manifest
- route bootstrap budget
- 브라우저 smoke. `scripts/run_studio_workspace_smoke.mjs`는 배포본의 모든 화면을 1440px과 390px로 열어 넘침·글자 크기·도구·설명서를 보고, PDF 유틸리티의 실제 결과까지 확인
- modular app 경계
- Firebase Rules emulator
- Hosting allowlist·보안 헤더·캐시 정책

주요 검증 스크립트:

- `scripts/validate_release_hygiene.py`
- `scripts/validate_hosting_delivery.py`
- `scripts/validate_static_references.py`
- `scripts/validate_runtime_assets.py`
- `scripts/validate_route_budgets.py`
- `scripts/validate_modular_apps.py`

## 9. 변경 규칙

1. 기능 모듈은 하나의 canonical runtime만 소유합니다.
2. 호환 URL은 기능을 복제하지 않고 canonical 화면으로 연결합니다.
3. 인쇄물 검토는 `print-checker`, AI 표지 제작은 `ai-design-maker`가 소유하며 제거된 편집기 런타임을 다시 추가하지 않습니다.
4. 문서 PDF 인쇄 검토는 `pdf-editor-advanced`가 소유하고 `print-checker`에는 호환 리다이렉트만 둡니다.
5. PDF layout/booklet 독립 앱은 `pdf-editor` 엔진을 재사용합니다.
6. 독립 고급 PDF 편집기는 N-up/소책자 runtime과 분리합니다.
7. 배포 가능 여부는 Firebase Hosting allowlist를 기준으로 판단합니다.
8. 삭제 전에는 실제 라우팅, Hosting 포함 여부, 회귀검사 의존성을 확인합니다.
