import { advancedState, isSheetLayoutMode } from './state.js';

const $ = id => document.getElementById(id);
let cropSyncFrame = 0;

function ensureTrimCropMarks() {
  const guide = $('advancedTrimGuide');
  if (!guide) return null;
  for (const name of ['tl-h','tr-h','bl-h','br-h','tl-v','tr-v','bl-v','br-v']) {
    if (guide.querySelector(`.advanced-trim-crop-mark.${name}`)) continue;
    const mark = document.createElement('i');
    mark.className = `advanced-trim-crop-mark ${name.endsWith('-h') ? 'h' : 'v'} ${name}`;
    mark.setAttribute('aria-hidden', 'true');
    guide.appendChild(mark);
  }
  return guide;
}

function syncCropMarksNow() {
  cropSyncFrame = 0;
  const guide = ensureTrimCropMarks();
  if (!guide) return;
  const width = Number(advancedState.paper.trimWidthMm || 0);
  const height = Number(advancedState.paper.trimHeightMm || 0);
  const visible = !!advancedState.paper?.cropMarks && isSheetLayoutMode()
    && advancedState.paper.trimMode === 'manual'
    && Number(advancedState.paper.trimWidthMm) > 0
    && Number(advancedState.paper.trimHeightMm) > 0
    && width > 0 && height > 0 && !guide.hidden;
  guide.classList.toggle('crop-marks-visible', visible);
  if (!visible) return;
  const pxPerMmX = guide.clientWidth / Math.max(1, width);
  const pxPerMmY = guide.clientHeight / Math.max(1, height);
  guide.style.setProperty('--crop-mark-gap-x', `${Math.max(2, pxPerMmX * 2)}px`);
  guide.style.setProperty('--crop-mark-gap-y', `${Math.max(2, pxPerMmY * 2)}px`);
  guide.style.setProperty('--crop-mark-length-x', `${Math.max(8, pxPerMmX * 5)}px`);
  guide.style.setProperty('--crop-mark-length-y', `${Math.max(8, pxPerMmY * 5)}px`);
}

function scheduleCropMarks() {
  if (cropSyncFrame) cancelAnimationFrame(cropSyncFrame);
  cropSyncFrame = requestAnimationFrame(() => requestAnimationFrame(syncCropMarksNow));
}

function install() {
  window.addEventListener('pdf-advanced-state-change', () => {
      scheduleCropMarks();
  });
  $('pageList')?.addEventListener('click', () => {
    scheduleCropMarks();
  });
  window.addEventListener('resize', scheduleCropMarks);
  document.documentElement.dataset.pdfAdvancedPageSidebar = 'workspace-v7';
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install, { once: true });
else install();
