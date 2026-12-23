/* product-transition-v1.js — deterministic product switching for the print checker */
(function () {
  'use strict';
  if (window.__printCheckerProductTransitionV1) return;
  window.__printCheckerProductTransitionV1 = true;

  const LABELS = Object.freeze({
    cover: '표지',
    leaflet: '리플렛',
    flyer: '전단지/포스터',
    invitation: '초대장/안내장',
    booklet: '소책자',
  });
  const EXTERNAL_PRODUCTS = new Set(['book-review']);
  const byId = (id) => document.getElementById(id);
  let serial = 0;
  let settleTimer = 0;
  let pendingProduct = '';

  function checker() {
    try {
      if (typeof PrintChecker !== 'undefined') return PrintChecker;
    } catch (_) {}
    return window.PrintChecker || null;
  }

  function currentProduct() {
    try { return checker()?.getState?.()?.product || ''; } catch (_) { return ''; }
  }

  function isExternalProduct(product) {
    return EXTERNAL_PRODUCTS.has(String(product || ''));
  }

  function ensureStatus() {
    let status = byId('printCheckerTransitionStatus');
    if (status) return status;
    const main = byId('printCheckerMain');
    if (!main) return null;
    status = document.createElement('div');
    status.id = 'printCheckerTransitionStatus';
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    const toolbar = byId('previewZoomToolbar');
    if (toolbar?.parentElement === main) toolbar.insertAdjacentElement('afterend', status);
    else main.prepend(status);
    return status;
  }

  function clearLoadingState(options = {}) {
    window.clearTimeout(settleTimer);
    settleTimer = 0;
    if (options.invalidate !== false) serial += 1;
    pendingProduct = '';
    document.documentElement.dataset.printCheckerProductTransition = 'ready';
    document.documentElement.dataset.printCheckerPendingProduct = '';
    const main = byId('printCheckerMain');
    main?.removeAttribute('aria-busy');
    const status = ensureStatus();
    if (status) status.textContent = '';
  }

  function begin(product) {
    if (isExternalProduct(product)) {
      clearLoadingState();
      return 0;
    }
    const token = ++serial;
    pendingProduct = product || '';
    document.documentElement.dataset.printCheckerProductTransition = 'loading';
    document.documentElement.dataset.printCheckerPendingProduct = pendingProduct;
    const main = byId('printCheckerMain');
    main?.setAttribute('aria-busy', 'true');
    const status = ensureStatus();
    if (status) status.textContent = `${LABELS[pendingProduct] || '선택한 인쇄물'} 화면 준비 중`;

    ['leafletGuide', 'impositionGuide', 'reportSection', 'contentPreflightSection'].forEach((id) => {
      const node = byId(id);
      if (node) node.hidden = true;
    });
    return token;
  }

  function seedDefaults(product) {
    const defaults = window.PrintCheckerDefaultsLive;
    try {
      if (defaults?.seedProduct) defaults.seedProduct(product, { force: true });
    } catch (error) {
      console.warn('[print-checker] product default sync failed', error);
    }
  }

  function syncBookletMode(product) {
    try { window.PrintCheckerBookletLayoutOnly?.apply?.(); } catch (_) {}
    const stack = byId('previewCanvas')?.closest?.('.preview-canvas-stack');
    const productionLayer = byId('productionGuideLayer');
    const fileLayer = byId('previewFileLayer');
    const guideLayer = byId('previewGuideLayer');
    if (product === 'booklet') {
      stack?.classList.remove('production-guide-stack');
      stack?.style.removeProperty('--pc-work-ratio');
      if (productionLayer) productionLayer.style.display = 'none';
      if (fileLayer) fileLayer.style.display = 'none';
      if (guideLayer) guideLayer.style.display = 'none';
      const canvas = byId('previewCanvas');
      if (canvas) canvas.style.opacity = '';
    } else {
      if (productionLayer) productionLayer.style.display = '';
      if (fileLayer) fileLayer.style.display = '';
      if (guideLayer) guideLayer.style.display = '';
      try { window.PrintCheckerProductionGuides?.render?.(); } catch (_) {}
    }
  }

  function enforceProductVisibility(product) {
    const leaflet = byId('leafletGuide');
    const booklet = byId('impositionGuide');
    if (product !== 'leaflet' && leaflet) leaflet.hidden = true;
    if (product !== 'booklet' && booklet) booklet.hidden = true;
  }

  function renderPass(product, token) {
    if (token !== serial || currentProduct() !== product) return false;
    syncBookletMode(product);
    try { window.PrintCheckerPageLayout?.render?.(); } catch (_) {}
    try { window.PrintCheckerFileLayer?.requestGuideRefresh?.(); } catch (_) {}
    enforceProductVisibility(product);
    document.documentElement.dataset.printCheckerActiveProduct = product;
    return true;
  }

  function finish(product, token) {
    if (!renderPass(product, token)) return;
    document.documentElement.dataset.printCheckerProductTransition = 'ready';
    document.documentElement.dataset.printCheckerPendingProduct = '';
    byId('printCheckerMain')?.removeAttribute('aria-busy');
    const status = ensureStatus();
    if (status) status.textContent = '';
    window.dispatchEvent(new CustomEvent('programstudio:print-checker-product-stable', { detail: { product, token } }));
  }

  function stabilize(product, options = {}) {
    const target = product || currentProduct();
    if (!target) return false;
    if (isExternalProduct(target)) {
      clearLoadingState();
      return true;
    }
    const token = options.token || begin(target);
    if (token !== serial) return false;
    if (options.seed !== false) seedDefaults(target);
    renderPass(target, token);
    requestAnimationFrame(() => {
      if (!renderPass(target, token)) return;
      requestAnimationFrame(() => renderPass(target, token));
    });
    window.clearTimeout(settleTimer);
    settleTimer = window.setTimeout(() => finish(target, token), 96);
    return true;
  }

  function bindProductClicks() {
    document.addEventListener('click', (event) => {
      const card = event.target.closest?.('.product-card');
      if (!card) return;
      const product = String(card.dataset.product || '');
      if (!product) return;
      if (isExternalProduct(product)) {
        clearLoadingState();
        card.dataset.transitionToken = '';
        return;
      }
      card.dataset.transitionToken = String(begin(product));
    }, true);

    document.addEventListener('click', (event) => {
      const card = event.target.closest?.('.product-card');
      if (!card) return;
      const product = String(card.dataset.product || '');
      if (!product) return;
      if (isExternalProduct(product)) {
        clearLoadingState();
        return;
      }
      const token = Number(card.dataset.transitionToken || 0);
      stabilize(product, { token: token || undefined, seed: true });
    });
  }

  function boot() {

    ensureStatus();
    bindProductClicks();
    const product = currentProduct();
    if (product) stabilize(product, { seed: true });
    document.documentElement.dataset.printCheckerProductTransitionController = 'v1-latest-selection-wins';
  }

  window.PrintCheckerProductTransition = Object.freeze({
    begin,
    stabilize,
    currentProduct,
    clearLoadingState,
    isExternalProduct,
    stage: 'v1-latest-selection-wins',
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
})();
