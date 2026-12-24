// PDF editor live-preview status adapter.
(function () {
  'use strict';
  if (window.__pdfEditorLivePreviewV4) return;
  window.__pdfEditorLivePreviewV4 = true;

  const byId = (id) => document.getElementById(id);

  function isFastMode() {
    return !!window.__pdfEditorFastMode;
  }

  function installStatusHint() {
    let hint = byId('livePreviewHint');
    const previewInfo = byId('previewInfo');
    if (!previewInfo || !previewInfo.parentElement) return false;
    if (!hint) {
      hint = document.createElement('span');
      hint.id = 'livePreviewHint';
      previewInfo.insertAdjacentElement('afterend', hint);
    }
    if (window.__pdfEditorExtremeMode) {
      hint.textContent = '쪽수가 아주 많아 고른 면만 표시';
    } else if (isFastMode()) {
      hint.textContent = '쪽수가 많아 고른 면만 표시';
    } else {
      hint.textContent = '바꾸면 바로 반영';
    }
    return true;
  }

  function request(delay, force) {
    if (window.PdfPreviewController) {
      window.PdfPreviewController.request(delay, !!force);
      return;
    }
    try {
      if (typeof schedulePreview === 'function' && !force) schedulePreview(delay);
      else if (typeof triggerPreview === 'function') {
        if (force) window.__pdfEditorManualPreviewRequest = true;
        triggerPreview();
      }
    } catch (_) {}
  }

  function boot(attempt) {
    const ready = installStatusHint();
    if (!ready && attempt < 10) setTimeout(() => boot(attempt + 1), 160 + attempt * 60);
  }

  window.PdfLivePreview = {
    request,
    refresh: () => request(0, true),
    updateStatus: installStatusHint,
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => boot(0), { once: true });
  else boot(0);
})();
