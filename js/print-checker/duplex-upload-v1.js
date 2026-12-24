/* duplex-upload-v1.js — leaflet/invitation single/duplex file slots */
'use strict';

(() => {
  if (window.__printCheckerDuplexUploadV1) return;
  window.__printCheckerDuplexUploadV1 = true;

  const SUPPORTED_PRODUCTS = new Set(['leaflet', 'invitation']);
  const ACCEPT = '.pdf,application/pdf,image/png,image/jpeg,image/webp';
  // 상품 이름은 주소에서도 들어온다. 객체 속성으로 쓰지 않도록 Map에 담는다.
  const modes = new Map();
  const files = { front: null, back: null };

  let activeProduct = '';
  let activeSide = 'front';
  let autoPdfDuplex = false;
  let detectionSerial = 0;
  let busy = false;

  const $ = (id) => document.getElementById(id);

  function checker() {
    try {
      if (typeof PrintChecker !== 'undefined') return PrintChecker;
    } catch (_) {}
    return window.PrintChecker || null;
  }

  function currentProduct() {
    const stateProduct = checker()?.getState?.()?.product;
    if (stateProduct) return stateProduct;
    return document.querySelector('.product-card.selected')?.dataset?.product
      || new URL(location.href).searchParams.get('product')
      || '';
  }

  function isSupportedProduct(product = currentProduct()) {
    return SUPPORTED_PRODUCTS.has(product);
  }

  function currentMode(product = currentProduct()) {
    return modes.get(product) || (SUPPORTED_PRODUCTS.has(product) ? 'duplex' : 'single');
  }

  function isPdf(file) {
    return Boolean(file && (file.type === 'application/pdf' || /\.pdf$/i.test(file.name || '')));
  }

  function isImage(file) {
    return Boolean(file && (/^image\/(png|jpeg|webp)$/i.test(file.type || '') || /\.(png|jpe?g|webp)$/i.test(file.name || '')));
  }

  function validFile(file) {
    return isPdf(file) || isImage(file);
  }

  function ensurePanel() {
    let panel = $('duplexUploadPanel');
    if (panel) return panel;
    const zone = $('uploadZone');
    if (!zone?.parentElement) return null;

    panel = document.createElement('div');
    panel.id = 'duplexUploadPanel';
    panel.className = 'pc-duplex-upload-panel';
    panel.innerHTML = `
      <div class="pc-duplex-mode" role="group" aria-label="인쇄 면 선택">
        <button type="button" data-mode="single" aria-pressed="false">단면</button>
        <button type="button" data-mode="duplex" aria-pressed="true">양면</button>
      </div>
      <div class="pc-duplex-slots">
        <label class="pc-duplex-slot" id="duplexFrontSlot" data-upload-side="front">
          <input type="file" id="duplexFrontInput" accept="${ACCEPT}">
          <span class="pc-duplex-slot-head"><strong class="pc-duplex-slot-side">앞면</strong><span class="pc-duplex-slot-state">파일 선택</span></span>
          <span class="pc-duplex-slot-name">PDF · PNG · JPEG · WEBP</span>
          <span class="pc-duplex-slot-help">2쪽짜리 PDF는 1쪽을 앞면, 2쪽을 뒷면으로 씁니다.</span>
        </label>
        <label class="pc-duplex-slot" id="duplexBackSlot" data-upload-side="back">
          <input type="file" id="duplexBackInput" accept="${ACCEPT}">
          <span class="pc-duplex-slot-head"><strong class="pc-duplex-slot-side">뒷면</strong><span class="pc-duplex-slot-state">파일 선택</span></span>
          <span class="pc-duplex-slot-name">PDF · PNG · JPEG · WEBP</span>
          <span class="pc-duplex-slot-help">앞면이 이미지나 1쪽 PDF라면 뒷면을 따로 올리세요.</span>
        </label>
      </div>
      <div class="pc-duplex-view-tabs" id="duplexViewTabs" role="group" aria-label="미리보기 면 전환">
        <button type="button" data-view-side="front" class="is-active">앞면 보기</button>
        <button type="button" data-view-side="back">뒷면 보기</button>
      </div>
      <div class="pc-duplex-message" id="duplexUploadMessage">2쪽 PDF 한 개, 또는 앞면과 뒷면 파일 두 개를 쓸 수 있습니다.</div>`;
    zone.insertAdjacentElement('beforebegin', panel);

    panel.querySelectorAll('[data-mode]').forEach((button) => {
      button.addEventListener('click', () => setMode(button.dataset.mode));
    });
    $('duplexFrontInput')?.addEventListener('change', (event) => void receiveFile('front', event.target.files?.[0]));
    $('duplexBackInput')?.addEventListener('change', (event) => void receiveFile('back', event.target.files?.[0]));
    panel.querySelectorAll('[data-view-side]').forEach((button) => {
      button.addEventListener('click', () => void activateSide(button.dataset.viewSide));
    });
    panel.querySelectorAll('[data-upload-side]').forEach(bindDropSlot);
    return panel;
  }

  function bindDropSlot(slot) {
    if (!slot || slot.dataset.dropBound === '1') return;
    slot.dataset.dropBound = '1';
    ['dragenter', 'dragover'].forEach((type) => slot.addEventListener(type, (event) => {
      if (slot.classList.contains('is-auto')) return;
      event.preventDefault();
      slot.classList.add('is-drag');
    }));
    ['dragleave', 'drop'].forEach((type) => slot.addEventListener(type, () => slot.classList.remove('is-drag')));
    slot.addEventListener('drop', (event) => {
      if (slot.classList.contains('is-auto')) return;
      event.preventDefault();
      const file = event.dataTransfer?.files?.[0];
      if (file) void receiveFile(slot.dataset.uploadSide, file);
    });
  }

  function setMode(mode) {
    if (!['single', 'duplex'].includes(mode) || !isSupportedProduct()) return;
    modes.set(currentProduct(), mode);
    activeSide = 'front';
    detectionSerial += 1;
    if (mode === 'single') autoPdfDuplex = false;
    syncUi();
    if (files.front) void activateSide('front', { redetect: mode === 'duplex' });
  }

  function setMessage(text, tone = '') {
    const node = $('duplexUploadMessage');
    if (!node) return;
    node.textContent = text;
    node.className = `pc-duplex-message${tone ? ` is-${tone}` : ''}`;
  }

  function resetSideInput(side) {
    const input = side === 'back' ? $('duplexBackInput') : $('duplexFrontInput');
    if (input) input.value = '';
  }

  async function receiveFile(side, file) {
    if (!file) return;
    if (!validFile(file)) {
      resetSideInput(side);
      setMessage('PDF 또는 이미지(PNG·JPEG·WEBP)만 사용할 수 있습니다.', 'error');
      return;
    }
    if (side === 'back' && autoPdfDuplex) return;

    files[side] = file;
    if (side === 'front') {
      autoPdfDuplex = false;
      activeSide = 'front';
      setMessage('앞면 파일을 확인하고 있습니다.');
      syncUi();
      await activateProcessingFile(file);
      if (currentMode() === 'duplex') void detectPdfDuplex(file);
      return;
    }

    activeSide = 'back';
    setMessage('뒷면 파일을 확인하고 있습니다.');
    syncUi();
    await activateProcessingFile(file);
    setMessage('앞면과 뒷면 파일이 준비되었습니다.', 'ok');
    announceSideChange('back', 'separate');
  }

  function assignMainInput(file) {
    const input = $('fileInput');
    if (!input || !file) return false;
    try {
      const transfer = new DataTransfer();
      transfer.items.add(file);
      input.files = transfer.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    } catch (error) {
      console.warn('[print-checker duplex] DataTransfer fallback', error);
      return false;
    }
  }

  async function activateProcessingFile(file) {
    if (!file) return false;
    if (assignMainInput(file)) return true;
    try {
      return Boolean(await checker()?.inspectFile?.(file));
    } catch (error) {
      console.error('[print-checker duplex] file activation failed', error);
      setMessage('파일 미리보기를 준비하지 못했습니다.', 'error');
      return false;
    }
  }

  async function detectPdfDuplex(file) {
    const serial = ++detectionSerial;
    if (!isPdf(file) || file !== files.front || currentMode() !== 'duplex') {
      autoPdfDuplex = false;
      syncUi();
      return false;
    }
    for (let attempt = 0; attempt < 60; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      if (serial !== detectionSerial || file !== files.front || currentMode() !== 'duplex') return false;
      const state = checker()?.getState?.() || {};
      if (state.fileKind !== 'pdf') continue;
      const pages = Number(state.pdfPageCount || 0);
      if (!pages) continue;
      autoPdfDuplex = pages >= 2 && !files.back;
      if (autoPdfDuplex) {
        activeSide = 'front';
        setMessage(pages === 2
          ? '2쪽짜리 PDF입니다. 1쪽을 앞면, 2쪽을 뒷면으로 씁니다.'
          : `${pages}쪽짜리 PDF입니다. 1쪽을 앞면, 2쪽을 뒷면으로 씁니다.`, 'ok');
      } else if (!files.back) {
        setMessage('1쪽짜리 PDF입니다. 뒷면 파일도 올려 주세요.');
      }
      syncUi();
      return autoPdfDuplex;
    }
    return false;
  }

  async function activateSide(side, options = {}) {
    if (!['front', 'back'].includes(side) || !isSupportedProduct()) return false;
    const mode = currentMode();
    if (mode === 'single') side = 'front';

    if (autoPdfDuplex) {
      activeSide = side;
      syncUi();
      try {
        await checker()?.setFileSide?.(side);
        setMessage(`${side === 'front' ? '앞면(PDF 1쪽)' : '뒷면(PDF 2쪽)'}을 보고 있습니다.`, 'ok');
        announceSideChange(side, 'pdf-2p');
        return true;
      } catch (error) {
        console.error('[print-checker duplex] PDF side switch failed', error);
        setMessage(`PDF ${side === 'front' ? '1' : '2'}페이지 미리보기를 전환하지 못했습니다.`, 'error');
        return false;
      }
    }

    const file = files[side];
    if (!file) {
      setMessage(side === 'back' ? '뒷면 파일을 먼저 올려주세요.' : '앞면 파일을 먼저 올려주세요.', 'error');
      return false;
    }
    activeSide = side;
    syncUi();
    const ok = await activateProcessingFile(file);
    if (ok && options.redetect && side === 'front' && mode === 'duplex') void detectPdfDuplex(file);
    if (ok) {
      setMessage(`${side === 'front' ? '앞면' : '뒷면'} 미리보기를 표시하고 있습니다.`, 'ok');
      announceSideChange(side, 'separate');
    }
    return ok;
  }

  function announceSideChange(side, source) {
    try {
      window.dispatchEvent(new CustomEvent('programstudio:print-checker-duplex-side-changed', {
        detail: { side, source, product: currentProduct() },
      }));
    } catch (_) {}
  }

  function syncSlot(side) {
    const slot = side === 'back' ? $('duplexBackSlot') : $('duplexFrontSlot');
    if (!slot) return;
    const file = files[side];
    const duplex = currentMode() === 'duplex';
    const automaticBack = side === 'back' && duplex && autoPdfDuplex;
    slot.hidden = side === 'back' && !duplex;
    slot.classList.toggle('is-filled', Boolean(file) || automaticBack);
    slot.classList.toggle('is-active', activeSide === side && (Boolean(file) || automaticBack));
    slot.classList.toggle('is-auto', automaticBack);

    const input = slot.querySelector('input');
    if (input) input.disabled = automaticBack;
    const state = slot.querySelector('.pc-duplex-slot-state');
    const name = slot.querySelector('.pc-duplex-slot-name');
    const help = slot.querySelector('.pc-duplex-slot-help');

    if (automaticBack) {
      if (state) state.textContent = '자동 적용';
      if (name) name.textContent = '앞면 PDF의 2쪽';
      if (help) help.textContent = '1쪽은 앞면, 2쪽은 뒷면으로 이었습니다.';
      return;
    }
    if (file) {
      if (state) state.textContent = '선택됨';
      if (name) name.textContent = file.name || `${side === 'front' ? '앞면' : '뒷면'} 파일`;
      if (help) help.textContent = `${isPdf(file) ? 'PDF' : '이미지'} · 누르면 다른 파일로 바꿉니다.`;
      return;
    }
    if (state) state.textContent = '파일 선택';
    if (name) name.textContent = 'PDF · PNG · JPEG · WEBP';
    if (help) help.textContent = side === 'front'
      ? '2쪽짜리 PDF는 1쪽을 앞면, 2쪽을 뒷면으로 씁니다.'
      : '앞면이 이미지나 1쪽 PDF라면 뒷면을 따로 올리세요.';
  }

  function syncUi() {
    const product = currentProduct();
    activeProduct = product;
    const supported = isSupportedProduct(product);
    const root = document.documentElement;
    root.dataset.pcDuplexUpload = supported ? 'active' : 'inactive';
    root.dataset.pcDuplexMode = supported ? currentMode(product) : '';
    root.dataset.pcDuplexSource = supported && currentMode(product) === 'duplex'
      ? (autoPdfDuplex ? 'pdf-2p' : (files.back ? 'separate' : 'pending'))
      : 'single';

    const panel = ensurePanel();
    if (panel) panel.hidden = !supported;
    if (!supported) return;

    panel.querySelectorAll('[data-mode]').forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.mode === currentMode(product)));
    });
    syncSlot('front');
    syncSlot('back');

    const tabs = $('duplexViewTabs');
    const canBack = currentMode(product) === 'duplex' && (autoPdfDuplex || Boolean(files.back));
    tabs?.classList.toggle('is-visible', Boolean(files.front) && canBack);
    tabs?.querySelectorAll('[data-view-side]').forEach((button) => {
      button.classList.toggle('is-active', button.dataset.viewSide === activeSide);
      button.disabled = button.dataset.viewSide === 'back' && !canBack;
    });

    const leafletDesc = document.querySelector('.product-card[data-product="leaflet"] .pc-desc');
    if (leafletDesc) leafletDesc.textContent = '2단, 3단, 4단으로 접는 인쇄물';
    const invitationDesc = document.querySelector('.product-card[data-product="invitation"] .pc-desc');
    if (invitationDesc) invitationDesc.textContent = '단면·양면, 접는 위치 확인';
  }

  function fileRelated(item) {
    const label = String(item?.label || '');
    return /^(PDF|이미지|업로드 파일|잘림 여분)/.test(label);
  }

  function fileItemsForSide(items, side) {
    return (items || []).filter((item) => {
      const label = String(item?.label || '');
      if (label === 'PDF 쪽수') return false;
      if (!fileRelated(item)) return false;
      if (side === 'front' && /\(2쪽\)/.test(label)) return false;
      return true;
    }).map((item) => ({ ...item, label: `${side === 'front' ? '앞면' : '뒷면'} · ${item.label.replace(/\s*\(1쪽\)$/, '')}` }));
  }

  function singleItems(items) {
    const output = [];
    for (const item of items || []) {
      const label = String(item?.label || '');
      if (label === 'PDF 쪽수') continue;
      if (/PDF 실제 크기 \(2쪽\)/.test(label)) continue;
      output.push({ ...item, label: label.replace(/PDF 실제 크기 \(1쪽\)/, 'PDF 실제 크기') });
    }
    if (files.front) {
      output.push({
        label: '파일 구성', status: 'pass', detail: '단면',
        guide: `${files.front.name || '앞면 파일'}의 첫 쪽을 기준으로 확인했습니다.`,
      });
    }
    return output;
  }

  function autoPdfItems(items) {
    const output = (items || []).filter((item) => String(item?.label || '') !== 'PDF 쪽수');
    output.push({
      label: '양면 파일 구성', status: 'pass', detail: '2쪽 PDF',
      guide: '1쪽을 앞면, 2쪽을 뒷면으로 보고 두 면을 모두 확인했습니다.',
    });
    return output;
  }

  // ‘파일 확인하기’를 눌렀을 때 앞면과 뒷면을 모두 확인한다.
  // 앞·뒷면이 없는 인쇄물이거나 여기서 올린 파일이 없으면 false를 돌려주어 보통 확인을 하게 한다.
  async function run() {
    const core = checker();
    if (busy || !isSupportedProduct() || !files.front || !core?.runCheck) return false;
    busy = true;
    try {
      const reportItems = () => core.getState().reportItems;
      if (currentMode() === 'single') {
        if (activeSide !== 'front') await activateSide('front');
        if (core.runCheck()) core.showReport(singleItems(reportItems()));
        return true;
      }

      if (!autoPdfDuplex && !files.back && isPdf(files.front) && Number(core.getState().pdfPageCount || 0) >= 2) {
        autoPdfDuplex = true;
        syncUi();
      }
      if (autoPdfDuplex) {
        if (activeSide !== 'front') await activateSide('front');
        if (!core.runCheck()) return true;
        core.showReport(autoPdfItems(reportItems()));
        setMessage('PDF 1쪽과 2쪽을 앞면과 뒷면으로 확인했습니다.', 'ok');
        return true;
      }

      const restoreSide = files[activeSide] ? activeSide : 'front';
      await core.inspectFile(files.front);
      if (!core.runCheck()) return true;
      const frontItems = reportItems();
      const combined = frontItems.filter((item) => !fileRelated(item));
      if (files.back) {
        await core.inspectFile(files.back);
        core.runCheck();
        combined.push({
          label: '양면 파일 구성', status: 'pass', detail: '앞면 + 뒷면',
          guide: `${files.front.name || '앞면'} / ${files.back.name || '뒷면'} 두 파일을 각각 확인했습니다.`,
        }, ...fileItemsForSide(frontItems, 'front'), ...fileItemsForSide(reportItems(), 'back'));
        // 보고 있던 면으로 되돌린 뒤에 결과를 그린다. 파일을 바꾸면 결과가 지워진다.
        await core.inspectFile(files[restoreSide]);
        activeSide = restoreSide;
        syncUi();
        announceSideChange(activeSide, 'separate');
        setMessage('앞면과 뒷면 파일을 각각 확인했습니다.', 'ok');
      } else {
        combined.push({
          label: '양면 파일 구성', status: 'warn', detail: '뒷면 없음',
          guide: '앞면만 확인했습니다. 뒷면 파일을 올리거나, 한 면만 인쇄하면 ‘단면’을 고르세요.',
        }, ...fileItemsForSide(frontItems, 'front'));
        setMessage('뒷면 파일이 없어 앞면만 확인했습니다.', 'error');
      }
      core.showReport(combined);
      return true;
    } finally {
      busy = false;
    }
  }

  // 저장해 둔 작업을 불러오면 그 파일을 앞면 자리에 놓는다.
  function adopt(file) {
    if (!isSupportedProduct() || !file) return;
    files.front = file;
    files.back = null;
    activeSide = 'front';
    autoPdfDuplex = false;
    syncUi();
    if (currentMode() === 'duplex') void detectPdfDuplex(file);
  }

  function resetManaged() {
    files.front = null;
    files.back = null;
    activeSide = 'front';
    autoPdfDuplex = false;
    detectionSerial += 1;
    modes.clear();
    resetSideInput('front');
    resetSideInput('back');
    setMessage('2쪽 PDF 한 개, 또는 앞면과 뒷면 파일 두 개를 쓸 수 있습니다.');
    syncUi();
  }

  function bindGlobalEvents() {
    $('resetBtn')?.addEventListener('click', () => setTimeout(resetManaged, 0));
    window.addEventListener('programstudio:print-checker-product-stable', () => setTimeout(syncProduct, 0));
    document.addEventListener('click', (event) => {
      if (event.target?.closest?.('.product-card')) setTimeout(syncProduct, 0);
    }, true);
  }

  function syncProduct() {
    const product = currentProduct();
    if (product !== activeProduct) {
      activeProduct = product;
      activeSide = 'front';
      autoPdfDuplex = false;
      detectionSerial += 1;
    }
    syncUi();
  }

  function boot() {

    ensurePanel();
    bindGlobalEvents();
    syncProduct();
  }

  window.PrintCheckerDuplexUpload = Object.freeze({
    sync: syncUi,
    activateSide,
    run,
    adopt,
    // 앞면과 뒷면을 다른 파일로 올렸을 때만 두 파일을 돌려준다.
    separateFiles: () => (isSupportedProduct() && currentMode() === 'duplex' && !autoPdfDuplex && files.front && files.back
      ? { front: files.front, back: files.back } : null),
    getState: () => ({
      product: currentProduct(), mode: currentMode(), activeSide, autoPdfDuplex,
      frontFile: files.front?.name || '', backFile: files.back?.name || '',
    }),
    stage: 'v1-duplex-file-slots',
    __test: { isSupportedProduct, isPdf, isImage, fileRelated, singleItems, autoPdfItems },
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
})();
