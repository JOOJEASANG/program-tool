import {
  advancedState,
  selectedPage,
  checkpoint,
  emitStateChange,
  paperSizeMmForPage,
  isSheetLayoutMode,
} from './state.js';

const $ = id => document.getElementById(id);
const PT_PER_MM = 72 / 25.4;
const PRESETS = new Set(['original', 'a5', 'b5', 'a4', 'b4', 'a3', 'custom']);

const clamp = (value, min, max) => Math.max(min, Math.min(max, Number(value) || 0));

function ensurePaperState() {
  if (!advancedState.paper || typeof advancedState.paper !== 'object') advancedState.paper = {};
  if (!PRESETS.has(String(advancedState.paper.preset || ''))) advancedState.paper.preset = 'original';
  advancedState.paper.customWidthMm = clamp(advancedState.paper.customWidthMm || 210, 20, 1200);
  advancedState.paper.customHeightMm = clamp(advancedState.paper.customHeightMm || 297, 20, 1200);
  advancedState.paper.landscape = !!advancedState.paper.landscape;
  advancedState.paper.cropMarks = !!advancedState.paper.cropMarks;
}

function ensureSourceSize(page) {
  if (!Number.isFinite(Number(page.sourceWidthPt)) || Number(page.sourceWidthPt) <= 0) page.sourceWidthPt = Number(page.widthPt || 0);
  if (!Number.isFinite(Number(page.sourceHeightPt)) || Number(page.sourceHeightPt) <= 0) page.sourceHeightPt = Number(page.heightPt || 0);
}

function visibleSourceMm(page) {
  if (!page) return null;
  ensureSourceSize(page);
  const rotation = ((Number(page.rotation || 0) % 360) + 360) % 360;
  let widthPt = Number(page.sourceWidthPt || page.widthPt || 0);
  let heightPt = Number(page.sourceHeightPt || page.heightPt || 0);
  if (rotation === 90 || rotation === 270) [widthPt, heightPt] = [heightPt, widthPt];
  widthPt *= Math.max(.05, 1 - Number(page.crop?.left || 0) - Number(page.crop?.right || 0));
  heightPt *= Math.max(.05, 1 - Number(page.crop?.top || 0) - Number(page.crop?.bottom || 0));
  return { width: widthPt / PT_PER_MM, height: heightPt / PT_PER_MM };
}

function render(reason = 'paper-layout') {
  emitStateChange(reason);
  window.dispatchEvent(new Event('resize'));
  syncUi();
}

function installSection() {
  if ($('advancedPaperSize')) return;
  const trimSection = $('advancedTrimSection');
  if (!trimSection) return;
  const section = document.createElement('section');
  section.className = 'tool-section';
  section.id = 'advancedPaperSizeSection';
  section.dataset.psTool = 'paper';
  section.innerHTML = `
    <div class="sub-title">출력 용지</div>
    <select id="advancedPaperSize" class="advanced-paper-size-select" aria-label="출력 용지 크기">
      <option value="original">원본 크기로 편집 · 출력</option>
      <option value="a5">A5 (148×210mm)</option>
      <option value="b5">B5 (182×257mm)</option>
      <option value="a4">A4 (210×297mm)</option>
      <option value="b4">B4 (257×364mm)</option>
      <option value="a3">A3 (297×420mm)</option>
      <option value="custom">직접 입력...</option>
    </select>
    <div id="advancedPaperCustomRow" class="advanced-paper-custom" hidden>
      <label>너비(mm)<input id="advancedPaperCustomW" type="number" min="20" max="1200" step="0.1" value="210"></label>
      <label>높이(mm)<input id="advancedPaperCustomH" type="number" min="20" max="1200" step="0.1" value="297"></label>
    </div>
    <div class="advanced-paper-options">
      <label class="advanced-paper-check"><input id="advancedPaperLandscape" type="checkbox"> 출력 용지 가로 방향</label>
      <label class="advanced-paper-check"><input id="advancedPaperCropMarks" type="checkbox"> 재단표시 넣기 (입력한 재단 크기 기준)</label>
    </div>
    <button id="advancedPaperCenter" class="advanced-paper-center" type="button">선택 페이지 용지 가운데 배치</button>
    <div id="advancedPaperSummary" class="advanced-paper-summary"></div>
    <p class="hint">인쇄용지를 선택하면 <strong>100%가 원본 실제 mm 크기</strong>입니다. <strong>재단표시는 아래 ‘재단 크기’에 가로·세로를 직접 입력한 경우에만</strong> 켤 수 있습니다.</p>
  `;
  trimSection.before(section);

  $('advancedPaperSize').addEventListener('change', () => {
    ensurePaperState();
    if (advancedState.pages.length) checkpoint('출력 용지');
    advancedState.paper.preset = $('advancedPaperSize').value;
    if (advancedState.paper.preset === 'original') advancedState.paper.cropMarks = false;
    render('paper-size');
  });

  const applyCustom = () => {
    if (advancedState.paper.preset !== 'custom') return;
    if (advancedState.pages.length) checkpoint('출력 용지 직접 입력');
    advancedState.paper.customWidthMm = clamp($('advancedPaperCustomW').value, 20, 1200);
    advancedState.paper.customHeightMm = clamp($('advancedPaperCustomH').value, 20, 1200);
    render('paper-custom-size');
  };
  $('advancedPaperCustomW').addEventListener('change', applyCustom);
  $('advancedPaperCustomH').addEventListener('change', applyCustom);
  $('advancedPaperLandscape').addEventListener('change', () => {
    if (advancedState.pages.length) checkpoint('출력 용지 방향');
    advancedState.paper.landscape = $('advancedPaperLandscape').checked;
    render('paper-orientation');
  });
  $('advancedPaperCropMarks').addEventListener('change', () => {
    if (advancedState.pages.length) checkpoint('재단표시');
    const trimReady = advancedState.paper.trimMode === 'manual'
      && Number(advancedState.paper.trimWidthMm) > 0
      && Number(advancedState.paper.trimHeightMm) > 0;
    advancedState.paper.cropMarks = $('advancedPaperCropMarks').checked && isSheetLayoutMode() && trimReady;
    render('crop-marks');
  });
  $('advancedPaperCenter').addEventListener('click', () => {
    const page = selectedPage();
    if (!page || !isSheetLayoutMode()) return;
    checkpoint('용지 가운데 배치');
    page.offsetX = 0;
    page.offsetY = 0;
    $('offsetXRange').value = '0';
    $('offsetYRange').value = '0';
    $('offsetXValue').textContent = '0.0 mm';
    $('offsetYValue').textContent = '0.0 mm';
    render('paper-center');
  });
}

function syncUi() {
  ensurePaperState();
  installSection();
  const select = $('advancedPaperSize');
  if (!select) return;
  select.value = PRESETS.has(advancedState.paper.preset) ? advancedState.paper.preset : 'original';
  const custom = advancedState.paper.preset === 'custom';
  $('advancedPaperCustomRow').hidden = !custom;
  $('advancedPaperCustomW').value = String(advancedState.paper.customWidthMm);
  $('advancedPaperCustomH').value = String(advancedState.paper.customHeightMm);
  $('advancedPaperLandscape').checked = !!advancedState.paper.landscape;
  $('advancedPaperLandscape').disabled = !isSheetLayoutMode();
  const trimReady = advancedState.paper.trimMode === 'manual'
    && Number(advancedState.paper.trimWidthMm) > 0
    && Number(advancedState.paper.trimHeightMm) > 0;
  $('advancedPaperCropMarks').checked = !!advancedState.paper.cropMarks && isSheetLayoutMode() && trimReady;
  $('advancedPaperCropMarks').disabled = !isSheetLayoutMode() || !trimReady;
  $('advancedPaperCropMarks').title = trimReady
    ? '입력한 재단사이즈의 경계에만 재단표시를 넣습니다.'
    : '재단 가로·세로 사이즈를 먼저 입력해 주세요.';
  $('advancedPaperCenter').disabled = !selectedPage() || !isSheetLayoutMode();

  const summary = $('advancedPaperSummary');
  const page = selectedPage();
  if (!page) {
    summary.innerHTML = 'PDF를 불러오면 원본 실제 크기와 출력 용지를 비교합니다.';
    return;
  }
  const source = visibleSourceMm(page);
  const paper = paperSizeMmForPage(page);
  if (!isSheetLayoutMode()) {
    summary.innerHTML = `<strong>원본 실사이즈</strong> ${source.width.toFixed(1)} × ${source.height.toFixed(1)} mm · 출력도 원본 크기 유지`;
  } else {
    summary.innerHTML = `<strong>원본</strong> ${source.width.toFixed(1)} × ${source.height.toFixed(1)} mm<br><strong>출력 용지</strong> ${paper.width.toFixed(1)} × ${paper.height.toFixed(1)} mm · 100% 실사이즈 배치`;
  }
}

function handleStateChange(event) {
  if (event?.detail?.reason === 'upload') advancedState.pages.forEach(ensureSourceSize);
  syncUi();
}

installSection();
ensurePaperState();
advancedState.pages.forEach(ensureSourceSize);
syncUi();
window.addEventListener('pdf-advanced-state-change', handleStateChange);
$('pageList')?.addEventListener('click', () => setTimeout(syncUi, 0));
document.documentElement.dataset.pdfAdvancedPaperSize = 'actual-size-sheet-v2';
