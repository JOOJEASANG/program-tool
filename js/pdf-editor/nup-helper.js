// PDF editor N-UP helper: stable guidance, booklet print guide, and output-source labels.
(function () {
  'use strict';
  if (window.__pdfEditorNupHelperV8) return;
  window.__pdfEditorNupHelperV8 = true;

  const STORAGE_KEY = 'programToolPdfBookletFlipV2';
  const byId = (id) => document.getElementById(id);
  window.__pdfEditorFileNupMapV5 = window.__pdfEditorFileNupMapV5 || {};

  let thumbObserver = null;
  let previewObserver = null;
  let annotationFrame = 0;
  let annotationRunning = false;
  let sessionBridgeInstalled = false;
  let bootAttempts = 0;

  function editorReady() {
    try {
      return Array.isArray(parsedPages)
        && Array.isArray(uploadedFiles)
        && typeof groupByNup === 'function'
        && typeof getLayout === 'function';
    } catch (_) {
      return false;
    }
  }

  function currentNup() {
    try {
      return Number(nup);
    } catch (_) {
      return Number(document.querySelector('.nup-btn.active')?.dataset.nup || 1);
    }
  }

  function bookletEnabled() {
    return Boolean(byId('bookletCheck')?.checked);
  }

  function paperIsLandscape() {
    try {
      const settings = getSettings();
      return Number(settings.pw) > Number(settings.ph);
    } catch (_) {
      try {
        return Boolean(landscape);
      } catch (_) {
        return false;
      }
    }
  }

  function recommendedFlip() {
    return paperIsLandscape() ? 'short' : 'long';
  }

  function validFlip(value) {
    return value === 'short' || value === 'long';
  }

  function flipLabel(value) {
    return value === 'short' ? '짧은쪽 넘김' : '긴쪽 넘김';
  }

  function readSavedFlip() {
    try {
      const value = localStorage.getItem(STORAGE_KEY);
      return validFlip(value) ? value : null;
    } catch (_) {
      return null;
    }
  }

  function writeSavedFlip(value) {
    if (!validFlip(value)) return;
    try {
      localStorage.setItem(STORAGE_KEY, value);
    } catch (_) {}
  }

  function cleanupLegacyRows() {
    document.querySelectorAll('.file-nup-row-v5,#fileNupOverridePanel').forEach((element) => element.remove());
  }

  function updateThumbnailHint() {
    const hint = document.querySelector('#sb-pages .thumb-hint');
    if (hint) hint.textContent = '누르면 미리보기로 이동하고, 끌면 순서가 바뀝니다. 마우스 오른쪽 단추로 더 많은 메뉴를 엽니다.';
  }

  function renderQuickGuide() {
    const nupGrid = document.querySelector('.nup-grid');
    if (!nupGrid) return;
    let guide = byId('nupQuickGuide');
    if (!guide) {
      guide = document.createElement('div');
      guide.id = 'nupQuickGuide';
      guide.className = 'hint';
      nupGrid.insertAdjacentElement('afterend', guide);
    }
    guide.textContent = '올린 모든 페이지에 적용됩니다. 파일마다 다르게 하려면 오른쪽 페이지 목록의 파일 이름 옆에서 고르세요.';
  }

  function ensureBookletGuide() {
    const row = byId('bookletRow');
    if (!row) return null;
    let guide = byId('bookletPrintGuideV2');
    if (guide) return guide;

    guide = document.createElement('div');
    guide.id = 'bookletPrintGuideV2';
    guide.className = 'booklet-print-guide-v2';

    const head = document.createElement('div');
    head.className = 'booklet-guide-head';
    const title = document.createElement('span');
    title.textContent = '소책자 양면 인쇄 안내';
    const count = document.createElement('span');
    count.id = 'bookletSheetCountV2';
    count.className = 'booklet-guide-count';
    count.textContent = '출력면 계산 중';
    head.append(title, count);

    const flipRow = document.createElement('div');
    flipRow.className = 'booklet-guide-flip';
    const flipLabelElement = document.createElement('label');
    flipLabelElement.htmlFor = 'bookletFlipSelectV2';
    flipLabelElement.textContent = '양면 넘김';
    const select = document.createElement('select');
    select.id = 'bookletFlipSelectV2';
    select.setAttribute('aria-label', '소책자 양면 인쇄 넘김 방향');
    const shortOption = document.createElement('option');
    shortOption.value = 'short';
    shortOption.textContent = '짧은쪽 넘김';
    const longOption = document.createElement('option');
    longOption.value = 'long';
    longOption.textContent = '긴쪽 넘김';
    select.append(shortOption, longOption);
    select.value = readSavedFlip() || recommendedFlip();
    select.addEventListener('change', () => {
      select.dataset.userSelected = 'true';
      writeSavedFlip(select.value);
      updateBookletGuide();
    });
    flipRow.append(flipLabelElement, select);

    const steps = document.createElement('div');
    steps.className = 'booklet-guide-steps';
    const stepTexts = [
      '인쇄 배율은 실제 크기 또는 100%로 설정합니다.',
      '양면 인쇄 넘김 방향을 확인합니다.',
      '같은 용지 번호의 앞면·뒷면을 한 장으로 출력한 뒤 절단하고 접습니다.',
    ];
    stepTexts.forEach((text, index) => {
      const step = document.createElement('div');
      step.className = 'booklet-guide-step';
      const number = document.createElement('b');
      number.textContent = String(index + 1);
      const copy = document.createElement('span');
      copy.id = index === 1 ? 'bookletFlipAdviceV2' : '';
      copy.textContent = text;
      step.append(number, copy);
      steps.appendChild(step);
    });

    const note = document.createElement('div');
    note.className = 'booklet-guide-note';
    note.textContent = '프린터 드라이버마다 긴쪽·짧은쪽 기준이 다를 수 있으므로 첫 용지 한 장을 먼저 테스트 출력하는 것이 안전합니다.';

    guide.append(head, flipRow, steps, note);
    row.appendChild(guide);
    return guide;
  }

  function imposedPages() {
    if (!editorReady()) return [];
    const active = parsedPages.filter((page) => !page.excluded);
    if (bookletEnabled() && typeof bookletReorderPreview === 'function') {
      try {
        return bookletReorderPreview(active, currentNup()) || active;
      } catch (error) {
        console.warn('[pdf-nup] booklet order could not be read', error);
      }
    }
    return active;
  }

  function outputPageGroups() {
    if (!editorReady()) return [];
    const pages = imposedPages();
    const outputs = [];
    for (const group of groupByNup(pages)) {
      const layout = getLayout(group.n);
      const size = Math.max(1, Number(layout?.cols || 1) * Number(layout?.rows || 1));
      for (let index = 0; index < group.pages.length; index += size) {
        outputs.push(group.pages.slice(index, index + size));
      }
    }
    return outputs;
  }

  function pageListLabel(page) {
    if (!page || page._bookletBlank || page.pageType === 'blank') return '빈면';
    if (page.pageType === 'divider') return '간지';
    const listIndex = parsedPages.indexOf(page);
    return listIndex >= 0 ? String(listIndex + 1) : String(Number(page.page_index || 0) + 1);
  }

  function pageDetail(page) {
    if (!page || page._bookletBlank || page.pageType === 'blank') return '자동 추가 빈 페이지';
    if (page.pageType === 'divider') return `간지: ${page.dividerContent?.title || '제목 없음'}`;
    const fileIndex = Number(page.file_index || 0);
    const filename = page.sourceFile || uploadedFiles[fileIndex]?.name || '원본 PDF';
    return `${filename} · 파일 내 ${Number(page.page_index || 0) + 1}페이지`;
  }

  function observePreviewArea() {
    const area = byId('previewScroll');
    if (!area || !previewObserver) return;
    previewObserver.observe(area, { childList: true, subtree: true });
  }

  function annotatePreview() {
    annotationFrame = 0;
    if (annotationRunning || !editorReady()) return;
    annotationRunning = true;
    if (previewObserver) previewObserver.disconnect();

    try {
      const groups = outputPageGroups();
      const previews = document.querySelectorAll('#previewScroll .page-preview');
      previews.forEach((wrap, index) => {
        wrap.querySelectorAll('.page-label,.booklet-output-label,.pdf-output-source-label').forEach((node) => node.remove());
        const pages = groups[index] || [];
        const sourceText = pages.map(pageListLabel).join(' · ') || '빈면';
        const label = document.createElement('div');
        label.className = 'pdf-output-source-label';

        if (bookletEnabled()) {
          const sheet = Math.floor(index / 2) + 1;
          const isBack = index % 2 === 1;
          const strong = document.createElement('strong');
          strong.className = isBack ? 'back' : '';
          strong.textContent = `${sheet}번 용지 ${isBack ? '뒷면' : '앞면'}`;
          label.append(strong, document.createElement('br'), document.createTextNode(`원본 ${sourceText}`));
        } else {
          label.textContent = `출력 ${index + 1}쪽 · 원본 ${sourceText}`;
        }

        label.title = pages.map(pageDetail).join('\n');
        wrap.appendChild(label);
      });
      updateBookletGuide();
    } finally {
      annotationRunning = false;
      observePreviewArea();
    }
  }

  function queuePreviewAnnotation() {
    if (annotationFrame) return;
    annotationFrame = requestAnimationFrame(annotatePreview);
  }

  function updateBookletGuide() {
    const guide = ensureBookletGuide();
    if (!guide) return;
    const enabled = bookletEnabled();
    guide.classList.toggle('open', enabled);
    if (!enabled) return;

    const select = byId('bookletFlipSelectV2');
    const recommended = recommendedFlip();
    const saved = readSavedFlip();
    if (select && select.dataset.userSelected !== 'true' && !saved) select.value = recommended;
    const selected = validFlip(select?.value) ? select.value : recommended;
    const outputCount = outputPageGroups().length;
    const physicalSheets = Math.ceil(outputCount / 2);
    const count = byId('bookletSheetCountV2');
    if (count) count.textContent = `${outputCount}면 · 용지 ${physicalSheets}장`;
    const advice = byId('bookletFlipAdviceV2');
    if (advice) {
      const orientation = paperIsLandscape() ? '가로 용지' : '세로 용지';
      advice.textContent = `${orientation} 권장: ${flipLabel(recommended)} · 현재 선택: ${flipLabel(selected)}`;
    }
  }

  function installSessionBridge() {
    if (sessionBridgeInstalled) return true;
    if (typeof collectEditorState !== 'function' || typeof loadEditorSession !== 'function') return false;
    if (collectEditorState.__bookletGuideStateV2 && loadEditorSession.__bookletGuideStateV2) {
      sessionBridgeInstalled = true;
      return true;
    }

    const originalCollect = collectEditorState;
    const originalLoad = loadEditorSession;

    const collectWithBookletGuide = function collectWithBookletGuide() {
      const state = originalCollect.apply(this, arguments);
      state.bookletFlip = byId('bookletFlipSelectV2')?.value || readSavedFlip() || recommendedFlip();
      return state;
    };
    collectWithBookletGuide.__bookletGuideStateV2 = true;

    const loadWithBookletGuide = async function loadWithBookletGuide(data, documentId) {
      const result = await originalLoad.apply(this, arguments);
      if (result === false) return false;
      try {
        const state = typeof data?.state === 'string' ? JSON.parse(data.state) : (data?.state || {});
        const select = byId('bookletFlipSelectV2');
        if (select && validFlip(state.bookletFlip)) {
          select.value = state.bookletFlip;
          select.dataset.userSelected = 'true';
          writeSavedFlip(state.bookletFlip);
        }
      } catch (error) {
        console.warn('[pdf-nup] booklet print setting could not be restored', error);
      }
      updateBookletGuide();
      queuePreviewAnnotation();
      return result;
    };
    loadWithBookletGuide.__bookletGuideStateV2 = true;

    collectEditorState = collectWithBookletGuide;
    loadEditorSession = loadWithBookletGuide;
    window.collectEditorState = collectWithBookletGuide;
    window.loadEditorSession = loadWithBookletGuide;
    sessionBridgeInstalled = true;
    return true;
  }

  function installObservers() {
    const thumbArea = byId('thumbArea');
    if (thumbArea && !thumbObserver) {
      thumbObserver = new MutationObserver(() => {
        cleanupLegacyRows();
        updateThumbnailHint();
      });
      thumbObserver.observe(thumbArea, { childList: true, subtree: true });
    }

    const previewArea = byId('previewScroll');
    if (previewArea && !previewObserver) {
      previewObserver = new MutationObserver((mutations) => {
        const changed = mutations.some((mutation) => mutation.addedNodes.length || mutation.removedNodes.length);
        if (changed) queuePreviewAnnotation();
      });
      observePreviewArea();
    }
  }

  function installEvents() {
    if (window.__pdfEditorNupHelperEventsV8) return;
    window.__pdfEditorNupHelperEventsV8 = true;

    document.addEventListener('change', (event) => {
      if (event.target?.matches('#bookletCheck,#paperSize,#customW,#customH,#bookletFlipSelectV2')) {
        setTimeout(() => {
          updateBookletGuide();
          queuePreviewAnnotation();
        }, 0);
      }
    }, true);

    document.addEventListener('click', (event) => {
      if (event.target?.closest('.nup-btn,.orient-btn')) {
        setTimeout(() => {
          updateBookletGuide();
          queuePreviewAnnotation();
        }, 0);
      }
    }, true);
  }

  function boot() {

    cleanupLegacyRows();
    updateThumbnailHint();
    renderQuickGuide();
    ensureBookletGuide();
    installEvents();
    installObservers();

    const ready = editorReady();
    const sessionReady = ready && installSessionBridge();
    if (ready) {
      updateBookletGuide();
      queuePreviewAnnotation();
    }

    if ((!ready || !sessionReady || !byId('previewScroll') || !byId('bookletRow')) && bootAttempts < 12) {
      bootAttempts += 1;
      setTimeout(boot, 160 + bootAttempts * 50);
    }
  }

  window.PdfBookletPrintGuide = {
    outputPageGroups,
    annotatePreview,
    updateGuide: updateBookletGuide,
    selectedFlip: () => byId('bookletFlipSelectV2')?.value || readSavedFlip() || recommendedFlip(),
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();