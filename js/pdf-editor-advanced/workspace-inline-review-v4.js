import { advancedState, selectedPage, isSheetLayoutMode, paperSizeMmForPage, checkpoint, emitStateChange, commitManualTrimDimensions } from './state.js';
import { currentLayout, outputPagePoints, renderThumbnail } from './preview.js';

const $ = id => document.getElementById(id);
const MM_PER_PT = 25.4 / 72;
const STANDARD_TRIMS = [
  { name: 'A5', width: 148, height: 210 },
  { name: 'B5', width: 182, height: 257 },
  { name: 'A4', width: 210, height: 297 },
  { name: 'B4', width: 257, height: 364 },
  { name: 'A3', width: 297, height: 420 },
];

let trimMode = 'auto';
let trimWidthMm = 0;
let trimHeightMm = 0;
let guideFrame = 0;
let thumbnailObserver = null;
let pageListObserver = null;

function actualSizeMm(page) {
  if (!page) return null;
  const out = outputPagePoints(page);
  return {
    width: Math.max(0, Number(out.width || 0) * MM_PER_PT),
    height: Math.max(0, Number(out.height || 0) * MM_PER_PT),
  };
}

function detectTrim(actual) {
  if (!actual?.width || !actual?.height) return { width: 0, height: 0, name: '' };
  const candidates = [];
  for (const preset of STANDARD_TRIMS) {
    for (const rotated of [false, true]) {
      const width = rotated ? preset.height : preset.width;
      const height = rotated ? preset.width : preset.height;
      const dw = actual.width - width;
      const dh = actual.height - height;
      if (dw < -0.6 || dh < -0.6) continue;
      if (dw / 2 > 10.5 || dh / 2 > 10.5) continue;
      candidates.push({
        width,
        height,
        name: preset.name,
        score: Math.abs(dw) + Math.abs(dh) + Math.abs(dw - dh) * 0.25,
      });
    }
  }
  candidates.sort((a, b) => a.score - b.score);
  return candidates[0] || { width: actual.width, height: actual.height, name: '파일크기' };
}

function activeTrim(actual) {
  if (!actual) return { width: 0, height: 0, name: '' };
  if (trimMode === 'manual' && trimWidthMm > 0 && trimHeightMm > 0) {
    return { width: trimWidthMm, height: trimHeightMm, name: '직접입력' };
  }
  // Inferred source formats must never become a printed trim boundary.
  return { width: 0, height: 0, name: '미입력' };
}

function renderSidebarThumb(canvas) {
  if (!canvas || canvas.dataset.rendering === '1' || canvas.dataset.rendered === '1') return;
  const item = canvas.closest('.page-item');
  const page = advancedState.pages.find(entry => String(entry.id) === String(item?.dataset.pageId));
  if (!page) return;
  canvas.dataset.rendering = '1';
  renderThumbnail(page, canvas)
    .then(() => { canvas.dataset.rendered = '1'; })
    .catch(error => console.warn('[pdf-advanced] page thumbnail failed', error))
    .finally(() => { canvas.dataset.rendering = '0'; });
}

function observeThumb(canvas) {
  if (!canvas) return;
  if (!('IntersectionObserver' in window)) return renderSidebarThumb(canvas);
  if (!thumbnailObserver) {
    thumbnailObserver = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        renderSidebarThumb(entry.target);
      }
    }, { root: $('pageList'), rootMargin: '220px 0px' });
  }
  thumbnailObserver.observe(canvas);
}

function enhancePageItems() {
  const list = $('pageList');
  if (!list) return;
  for (const item of list.querySelectorAll('.page-item')) {
    const page = advancedState.pages.find(entry => String(entry.id) === String(item.dataset.pageId));
    if (!page) continue;
    let canvas = item.querySelector('canvas.page-sidebar-thumb');
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.className = 'page-sidebar-thumb';
      canvas.setAttribute('aria-hidden', 'true');
      item.insertBefore(canvas, item.firstChild);
      observeThumb(canvas);
    }
    const info = item.querySelector('.page-item-info');
    if (info && !info.querySelector('span')) {
      const source = document.createElement('span');
      source.textContent = page.sourceName || 'PDF';
      info.appendChild(source);
    }
  }
}

function watchPageList() {
  const list = $('pageList');
  if (!list || pageListObserver) return;
  enhancePageItems();
  pageListObserver = new MutationObserver(() => enhancePageItems());
  pageListObserver.observe(list, { childList: true, subtree: false });
  list.addEventListener('click', () => {
    setTimeout(() => {
      list.querySelector('.page-item.selected')?.scrollIntoView({ block: 'nearest' });
      scheduleGuide();
    }, 40);
  });
}

function bindTrimSize() {
  const applyManual = () => {
    const width = $('advancedTrimWidth').value;
    const height = $('advancedTrimHeight').value;
    commitManualTrimDimensions(width, height);
    trimMode = advancedState.paper.trimMode;
    trimWidthMm = advancedState.paper.trimWidthMm;
    trimHeightMm = advancedState.paper.trimHeightMm;
    emitStateChange('trim-size');
    syncSizeInspector();
    scheduleGuide();
    window.dispatchEvent(new Event('resize'));
  };
  for (const id of ['advancedTrimWidth','advancedTrimHeight']) {
    $(id).addEventListener('change', () => {
      applyManual();
    });
  }
  $('advancedTrimAuto').addEventListener('click', () => {
    if (advancedState.pages.length) checkpoint('재단 크기 지우기');
    trimMode = 'auto';
    trimWidthMm = 0;
    trimHeightMm = 0;
    advancedState.paper.trimMode = 'auto';
    advancedState.paper.trimWidthMm = 0;
    advancedState.paper.trimHeightMm = 0;
    advancedState.paper.cropMarks = false;
    emitStateChange('trim-auto');
    window.dispatchEvent(new Event('resize'));
    syncSizeInspector();
    scheduleGuide();
  });
}

function ensureGuides() {
  const stage = $('pageStage');
  const layer = $('interactionLayer');
  if (!stage || !layer) return null;
  let actual = $('advancedActualGuide');
  if (!actual) {
    actual = document.createElement('div');
    actual.id = 'advancedActualGuide';
    actual.className = 'advanced-size-guide actual';
    actual.innerHTML = '<span class="advanced-size-guide-label">파일 실제</span>';
    stage.insertBefore(actual, layer);
  }
  let trim = $('advancedTrimGuide');
  if (!trim) {
    trim = document.createElement('div');
    trim.id = 'advancedTrimGuide';
    trim.className = 'advanced-size-guide trim';
    trim.innerHTML = '<span class="advanced-size-guide-label">재단</span>';
    stage.insertBefore(trim, layer);
  }
  return { actual, trim };
}

function originalBoxFromLayout(page, layout) {
  const canvas = $('previewCanvas');
  if (!canvas || !layout) return null;
  if (!isSheetLayoutMode()) {
    return { x: 0, y: 0, width: canvas.width, height: canvas.height };
  }
  const rotation = ((Number(page.rotation || 0) % 360) + 360) % 360;
  const cropX = Math.max(.05, 1 - Number(page.crop?.left || 0) - Number(page.crop?.right || 0));
  const cropY = Math.max(.05, 1 - Number(page.crop?.top || 0) - Number(page.crop?.bottom || 0));
  const ratioX = rotation === 90 || rotation === 270 ? cropY : cropX;
  const ratioY = rotation === 90 || rotation === 270 ? cropX : cropY;
  const width = layout.dest.width / ratioX;
  const height = layout.dest.height / ratioY;
  return {
    x: layout.dest.x + layout.dest.width / 2 - width / 2,
    y: layout.dest.y + layout.dest.height / 2 - height / 2,
    width,
    height,
  };
}

function placeGuideNode(node, box, canvas) {
  if (!node || !box || !canvas) return;
  const sx = canvas.clientWidth / Math.max(1, canvas.width);
  const sy = canvas.clientHeight / Math.max(1, canvas.height);
  node.style.left = `${box.x * sx}px`;
  node.style.top = `${box.y * sy}px`;
  node.style.width = `${Math.max(2, box.width * sx)}px`;
  node.style.height = `${Math.max(2, box.height * sy)}px`;
}

function syncSizeInspector() {
  const page = selectedPage();
  const actualText = $('advancedActualSizeText');
  const presetText = $('advancedTrimPresetText');
  const status = $('advancedTrimStatus');
  const paperText = $('advancedCanvasPaperText');
  const widthInput = $('advancedTrimWidth');
  const heightInput = $('advancedTrimHeight');
  if (!actualText || !presetText || !status || !widthInput || !heightInput) return;
  if (!page) {
    actualText.textContent = '-';
    if (paperText) paperText.textContent = '-';
    presetText.textContent = '미입력';
    widthInput.value = '';
    heightInput.value = '';
    widthInput.disabled = true;
    heightInput.disabled = true;
    $('advancedTrimAuto').disabled = true;
    status.classList.remove('warn');
    status.textContent = 'PDF를 불러와 주세요';
    return;
  }
  const paper = isSheetLayoutMode() ? paperSizeMmForPage(page) : null;
  if (paperText) paperText.textContent = paper ? `${paper.width.toFixed(1)} × ${paper.height.toFixed(1)} mm` : '원본 크기';
  const actual = actualSizeMm(page);
  const trim = activeTrim(actual);
  widthInput.disabled = false;
  heightInput.disabled = false;
  $('advancedTrimAuto').disabled = false;
  if (document.activeElement !== widthInput) widthInput.value = trimMode === 'manual' && trimWidthMm > 0 ? trimWidthMm.toFixed(1) : '';
  if (document.activeElement !== heightInput) heightInput.value = trimMode === 'manual' && trimHeightMm > 0 ? trimHeightMm.toFixed(1) : '';
  actualText.textContent = `${actual.width.toFixed(1)} × ${actual.height.toFixed(1)} mm`;
  presetText.textContent = trim.width > 0 && trim.height > 0
    ? `${trim.width.toFixed(1)} × ${trim.height.toFixed(1)} mm`
    : '미입력';
  const bleedX = (actual.width - trim.width) / 2;
  const bleedY = (actual.height - trim.height) / 2;
  const invalid = bleedX < -0.25 || bleedY < -0.25;
  status.classList.toggle('warn', invalid);
  if (!trim.width || !trim.height) status.textContent = '재단 미설정';
  else if (invalid) status.textContent = '재단 크기가 파일보다 큽니다';
  else if (Math.abs(bleedX - bleedY) < 0.15) status.textContent = `재단 여유 사방 ${Math.max(0, bleedX).toFixed(1)} mm`;
  else status.textContent = `재단 여유 좌우 ${Math.max(0, bleedX).toFixed(1)} · 상하 ${Math.max(0, bleedY).toFixed(1)} mm`;
}

function updateGuides() {
  guideFrame = 0;
  syncSizeInspector();
  const page = selectedPage();
  const canvas = $('previewCanvas');
  const layout = currentLayout();
  const guides = ensureGuides();
  if (!page || !canvas || !layout || !guides || $('pageStage')?.hidden) {
    if (guides?.actual) guides.actual.hidden = true;
    if (guides?.trim) guides.trim.hidden = true;
    return;
  }
  const actual = actualSizeMm(page);
  const trim = activeTrim(actual);
  const base = originalBoxFromLayout(page, layout);
  if (!base || !actual?.width || !actual?.height) return;
  guides.actual.hidden = false;
  guides.trim.hidden = !(trim.width > 0 && trim.height > 0);
  guides.actual.querySelector('.advanced-size-guide-label').textContent = `파일 실제 ${actual.width.toFixed(1)}×${actual.height.toFixed(1)}mm`;
  placeGuideNode(guides.actual, base, canvas);

  if (guides.trim.hidden) return;
  // The preview canvas and the PDF exporter both center the manually entered
  // physical trim dimensions on the placed content, without scaling the trim
  // to the original file bounds.
  const output = outputPagePoints(page);
  const trimWidthPx = trim.width / MM_PER_PT * (canvas.width / output.width);
  const trimHeightPx = trim.height / MM_PER_PT * (canvas.height / output.height);
  const trimBox = {
    x: layout.dest.x + (layout.dest.width - trimWidthPx) / 2,
    y: layout.dest.y + (layout.dest.height - trimHeightPx) / 2,
    width: trimWidthPx,
    height: trimHeightPx,
  };
  guides.trim.classList.toggle('warn', trim.width > actual.width + .2 || trim.height > actual.height + .2);
  guides.trim.querySelector('.advanced-size-guide-label').textContent = `재단 ${trim.width.toFixed(1)}×${trim.height.toFixed(1)}mm`;
  placeGuideNode(guides.trim, trimBox, canvas);
}

function scheduleGuide() {
  if (guideFrame) cancelAnimationFrame(guideFrame);
  guideFrame = requestAnimationFrame(() => {
    requestAnimationFrame(updateGuides);
  });
}

function installObservers() {
  const canvas = $('previewCanvas');
  if (canvas && 'ResizeObserver' in window) new ResizeObserver(scheduleGuide).observe(canvas);
  window.addEventListener('resize', scheduleGuide);
  window.addEventListener('pdf-advanced-state-change', event => {
    const reason = String(event?.detail?.reason || '');
    trimMode = advancedState.paper.trimMode === 'manual' ? 'manual' : 'auto';
    trimWidthMm = Number(advancedState.paper.trimWidthMm || 0);
    trimHeightMm = Number(advancedState.paper.trimHeightMm || 0);
    if (/upload|rotate|orientation|reset|history|paper|crop|fine/.test(reason)) {
      document.querySelectorAll('canvas.page-sidebar-thumb').forEach(canvasNode => {
        canvasNode.dataset.rendered = '0';
        observeThumb(canvasNode);
      });
    }
    scheduleGuide();
  });
  document.querySelector('.toolbar-actions')?.addEventListener('click', () => setTimeout(scheduleGuide, 50), true);
}

function install() {
  watchPageList();
  bindTrimSize();
  ensureGuides();
  installObservers();
  syncSizeInspector();
  scheduleGuide();
  document.documentElement.dataset.pdfAdvancedInlineReview = 'workspace-v4';
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install, { once: true });
else install();
