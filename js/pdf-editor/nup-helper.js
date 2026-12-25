// PDF editor N-UP helper: stable guidance and output-source labels.
(function () {
  'use strict';
  if (window.__pdfEditorNupHelperV8) return;
  window.__pdfEditorNupHelperV8 = true;

  const byId = (id) => document.getElementById(id);
  window.__pdfEditorFileNupMapV5 = window.__pdfEditorFileNupMapV5 || {};

  let thumbObserver = null;
  let previewObserver = null;
  let annotationFrame = 0;
  let annotationRunning = false;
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

  function bookletEnabled() {
    return Boolean(byId('bookletCheck')?.checked);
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

  // 출력면마다 어떤 쪽이 놓이는지. 소책자는 빈 쪽이나 간지가 있어도 언제나 두 쪽씩이다.
  function outputPageGroups() {
    if (!editorReady()) return [];
    const active = parsedPages.filter((page) => !page.excluded);
    if (!active.length) return [];
    const outputs = [];
    if (bookletEnabled()) {
      try {
        const pages = bookletReorderPreview(active);
        for (let index = 0; index < pages.length; index += 2) outputs.push(pages.slice(index, index + 2));
      } catch (error) {
        console.warn('[pdf-nup] booklet order could not be read', error);
      }
      return outputs;
    }
    for (const group of groupByNup(active)) {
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
      previews.forEach((wrap, position) => {
        // 쪽이 많으면 일부 면만 보여 주므로 화면 차례가 아니라 실제 출력면 번호를 쓴다.
        const index = Number(wrap.dataset.outputIndex ?? position);
        const pages = groups[index] || [];
        const sourceText = pages.map(pageListLabel).join(' · ') || '빈면';
        const label = document.createElement('div');
        label.className = 'pdf-output-source-label';

        if (bookletEnabled()) {
          const first = window.PdfBooklet?.plan().faces[0]?.index || 0;
          const sheet = Math.floor((index + first) / 2) + 1;
          const isBack = index % 2 === 1;
          const strong = document.createElement('strong');
          strong.className = isBack ? 'back' : '';
          strong.textContent = `${sheet}번 용지 ${isBack ? '뒷면' : '앞면'}`;
          label.append(strong, document.createElement('br'), document.createTextNode(`원본 ${sourceText}`));
        } else {
          label.textContent = `출력 ${index + 1}쪽 · 원본 ${sourceText}`;
        }

        label.title = pages.map(pageDetail).join('\n');
        // 이름표가 그대로면 건드리지 않는다. 다시 붙이면 다른 모듈이 변경으로 보고 끝없이 서로를 부른다.
        const shown = [...wrap.querySelectorAll('.page-label,.booklet-output-label,.pdf-output-source-label')];
        if (shown.length === 1 && shown[0].innerHTML === label.innerHTML && shown[0].title === label.title) return;
        shown.forEach((node) => node.remove());
        wrap.appendChild(label);
      });
    } finally {
      annotationRunning = false;
      observePreviewArea();
    }
  }

  function queuePreviewAnnotation() {
    if (annotationFrame) return;
    annotationFrame = requestAnimationFrame(annotatePreview);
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
      if (event.target?.matches('#bookletCheck,#paperSize,#customW,#customH')) {
        setTimeout(queuePreviewAnnotation, 0);
      }
    }, true);

    document.addEventListener('click', (event) => {
      if (event.target?.closest('.nup-btn,.orient-btn')) {
        setTimeout(queuePreviewAnnotation, 0);
      }
    }, true);
  }

  function boot() {

    cleanupLegacyRows();
    updateThumbnailHint();
    renderQuickGuide();
    installEvents();
    installObservers();

    const ready = editorReady();
    if (ready) queuePreviewAnnotation();

    if ((!ready || !byId('previewScroll')) && bootAttempts < 12) {
      bootAttempts += 1;
      setTimeout(boot, 160 + bootAttempts * 50);
    }
  }

  window.PdfBookletPrintGuide = {
    outputPageGroups,
    annotatePreview,
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();