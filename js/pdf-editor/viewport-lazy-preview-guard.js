// Safety layer for controls and labels rendered inside a windowed PDF preview.
(function () {
  'use strict';
  if (window.__pdfViewportLazyPreviewGuardV1) return;
  window.__pdfViewportLazyPreviewGuardV1 = true;
  if (!location.pathname.includes('pdf-editor')) return;

  const INSTALL_DELAYS = [0, 180, 420, 800, 1400, 2300, 3600];
  let observer = null;
  let refreshFrame = 0;
  let refreshing = false;
  let previewRefreshToken = 0;

  const byId = (id) => document.getElementById(id);

  function lazyActive() {
    const scroll = byId('previewScroll');
    return Boolean(window.__pdfEditorLazyPreviewActive || scroll?.dataset?.lazyPreview === 'true');
  }

  function bookletEnabled() {
    return Boolean(byId('bookletCheck')?.checked);
  }

  function globalFaceLabel(outputIndex) {
    const oneBased = outputIndex + 1;
    if (!bookletEnabled()) return `출력면 ${oneBased}`;
    const sheet = Math.floor(outputIndex / 2) + 1;
    const side = outputIndex % 2 === 1 ? '뒷면' : '앞면';
    return `${sheet}번 용지 ${side} · 출력면 ${oneBased}`;
  }

  // 이 모듈은 미리보기의 변경을 지켜본다. 같은 값을 다시 쓰면 스스로를 끝없이 부르므로 다를 때만 쓴다.
  function setAttribute(node, name, value) {
    if (node.getAttribute(name) !== value) node.setAttribute(name, value);
  }

  function setLabel(label, outputIndex) {
    const text = globalFaceLabel(outputIndex);
    if (label.textContent !== text) label.textContent = text;
    setAttribute(label, 'data-global-output-index', String(outputIndex));
  }

  function enableInsertionControls(root) {
    const zones = root?.querySelectorAll?.('.prev-ins-zone,.prev-ins-zone-v') || [];
    zones.forEach((zone) => {
      zone.hidden = false;
      zone.removeAttribute?.('aria-hidden');
      zone.querySelectorAll('button').forEach((button) => {
        button.disabled = false;
        setAttribute(button, 'tabindex', '0');
        setAttribute(button, 'aria-disabled', 'false');
        if (button.style.pointerEvents === 'none') button.style.removeProperty('pointer-events');
      });
    });
    if (zones.length) document.documentElement.dataset.pdfLazyPreviewCanvasInsert = 'enabled';
    return zones.length;
  }

  function correctGlobalLabels(root) {
    const previews = root?.querySelectorAll?.('.page-preview[data-output-index]') || [];
    let corrected = 0;
    previews.forEach((wrap) => {
      const outputIndex = Number(wrap.dataset.outputIndex);
      if (!Number.isInteger(outputIndex) || outputIndex < 0) return;
      wrap.querySelectorAll('.pdf-output-source-label').forEach((label) => {
        if (!label.hidden) label.hidden = true;
        setAttribute(label, 'aria-hidden', 'true');
      });
      const primary = wrap.querySelector('.lazy-preview-face-label');
      if (primary) {
        setLabel(primary, outputIndex);
      } else {
        let label = wrap.querySelector('.pdf-lazy-global-label');
        if (!label) {
          label = document.createElement('span');
          label.className = 'pdf-lazy-global-label';
          wrap.appendChild(label);
        }
        setLabel(label, outputIndex);
      }
      corrected += 1;
    });
    return corrected;
  }

  function editorPages() {
    try { return Array.isArray(parsedPages) ? parsedPages : []; }
    catch (_) { return []; }
  }

  function selectedRotationSnapshot() {
    const ids = window.PdfEditorPageSelection?.selectedIds;
    if (!ids || typeof ids.has !== 'function') return [];
    return editorPages()
      .filter((page) => ids.has(Number(page?.id)) && page?.pageType === 'pdf' && page?.pdfPage)
      .map((page) => ({ id: Number(page.id), rotation: Number(page.rotation || 0) }));
  }

  function allSelectedRotationsChanged(snapshot) {
    if (!snapshot.length) return true;
    const pages = editorPages();
    return snapshot.every((before) => {
      const page = pages.find((entry) => Number(entry?.id) === before.id);
      return page && Number(page.rotation || 0) !== before.rotation;
    });
  }

  function refreshRightPreview(reason) {
    const token = ++previewRefreshToken;
    try {
      const lazy = window.PdfViewportLazyPreview;
      if (lazyActive() && lazy && typeof lazy.requestRender === 'function') {
        const outputIndex = typeof lazy.getCurrentOutputIndex === 'function' ? lazy.getCurrentOutputIndex() : 0;
        Promise.resolve(lazy.requestRender(outputIndex)).finally(() => {
          if (token === previewRefreshToken) document.documentElement.dataset.pdfBatchPreviewSync = reason || 'lazy-render';
        });
        return true;
      }
    } catch (error) {
      console.warn('[pdf-lazy-guard] lazy preview refresh failed', error);
    }
    try {
      if (typeof triggerPreview === 'function') {
        Promise.resolve(triggerPreview()).finally(() => {
          if (token === previewRefreshToken) document.documentElement.dataset.pdfBatchPreviewSync = reason || 'preview-render';
        });
        return true;
      }
    } catch (error) {
      console.warn('[pdf-lazy-guard] preview refresh failed', error);
    }
    try {
      if (typeof schedulePreview === 'function') {
        schedulePreview(0);
        document.documentElement.dataset.pdfBatchPreviewSync = reason || 'scheduled-render';
        return true;
      }
    } catch (error) {
      console.warn('[pdf-lazy-guard] scheduled preview refresh failed', error);
    }
    return false;
  }

  function waitForBatchRotation(snapshot, attempt) {
    if (allSelectedRotationsChanged(snapshot) || attempt >= 40) {
      refreshRightPreview('batch-rotation');
      return;
    }
    setTimeout(() => waitForBatchRotation(snapshot, attempt + 1), 40);
  }

  function onContextAction(event) {
    const item = event.target?.closest?.('#thumbCtxMenu .ctx-item');
    if (!item || !String(item.textContent || '').includes('회전')) return;
    const snapshot = selectedRotationSnapshot();
    setTimeout(() => waitForBatchRotation(snapshot, 0), 0);
  }

  function refresh() {
    refreshFrame = 0;
    if (refreshing || !lazyActive()) return false;
    const root = byId('previewScroll');
    if (!root) return false;
    refreshing = true;
    try {
      setAttribute(root, 'data-lazy-preview-guard', 'true');
      enableInsertionControls(root);
      correctGlobalLabels(root);
      return true;
    } finally {
      refreshing = false;
    }
  }

  function scheduleRefresh() {
    if (refreshFrame) return;
    refreshFrame = requestAnimationFrame(refresh);
  }

  function installObserver() {
    const root = byId('previewScroll');
    if (!root || typeof MutationObserver !== 'function') return false;
    if (observer) observer.disconnect();
    observer = new MutationObserver(scheduleRefresh);
    observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-output-index', 'data-lazy-preview'] });
    return true;
  }

  function install() {

    installObserver();
    refresh();
  }

  if (document.documentElement.dataset.pdfLazyPreviewGuardEvents !== '1') {
    document.documentElement.dataset.pdfLazyPreviewGuardEvents = '1';
    document.addEventListener('click', onContextAction, true);
    document.addEventListener('pdf-import-committed', scheduleRefresh);
    document.addEventListener('pdf-preview-page-inserted', () => {
      scheduleRefresh();
      if (lazyActive()) refreshRightPreview('canvas-page-insert');
    });
    document.addEventListener('pdf-preview-page-insert-requested', scheduleRefresh);
  }

  window.PdfViewportLazyPreviewGuard = {
    lazyActive,
    globalFaceLabel,
    enableInsertionControls,
    correctGlobalLabels,
    selectedRotationSnapshot,
    allSelectedRotationsChanged,
    refreshRightPreview,
    refresh,
    scheduleRefresh,
    stage: 'canvas-insert-and-right-preview-sync-v3',
  };

  for (const delay of INSTALL_DELAYS) setTimeout(install, delay);
})();
