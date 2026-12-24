// Crop marks, reserved bleed workspace, and bounded PDF editor refinements.
(function () {
  'use strict';
  if (window.__pdfCropMarksV3) return;
  window.__pdfCropMarksV3 = true;

  const $ = (id) => document.getElementById(id);
  let buildPatched = false;
  let sessionPatched = false;
  let overlayPatched = false;
  let attempts = 0;

  function numberValue(id, fallback, min, max) {
    const value = Number($(id)?.value);
    return Math.max(min, Math.min(max, Number.isFinite(value) ? value : fallback));
  }

  function enabled() { return !!$('cropMarksEnabled')?.checked; }

  function settings() {
    return {
      enabled: enabled(),
      bleed_mm: numberValue('printBleedMm', 3, 0, 15),
      mark_length_mm: numberValue('cropMarkLengthMm', 5, 2, 15),
      mark_offset_mm: numberValue('cropMarkOffsetMm', 2, 0, 10),
      edge_padding_mm: 2,
      fold_line: booklet() && !!$('foldLineEnabled')?.checked,
    };
  }

  // 소책자의 재단선과 접는 선은 책 크기에 맞춰 소책자 미리보기가 직접 그린다.
  function booklet() { return !!window.PdfBooklet?.active(); }

  function requestPreview() {
    window.dispatchEvent(new Event('pdf-print-marks-change'));
    try {
      if (window.PdfLivePreview?.request) window.PdfLivePreview.request(180, false);
      else if (typeof schedulePreview === 'function') schedulePreview(180);
    } catch (_) {}
  }

  function facingEnabled() {
    try { return !!facingPages; }
    catch (_) { return !!$('facingPages')?.checked; }
  }

  function horizontalMargins(outputIndex) {
    let left = numberValue('marginLeft', numberValue('marginH', 10, 0, 80), 0, 80);
    let right = numberValue('marginRight', numberValue('marginH', 10, 0, 80), 0, 80);
    if (facingEnabled() && Number(outputIndex) % 2 === 1) [left, right] = [right, left];
    return { left, right };
  }

  function syncMarginFacingControl() {
    const row = $('marginFacingPagesRowV2');
    const mirror = $('marginFacingPagesV2');
    if (!row || !mirror) return;
    const left = numberValue('marginLeft', 10, 0, 80);
    const right = numberValue('marginRight', 10, 0, 80);
    const different = Math.abs(left - right) > 0.001;
    row.hidden = !different;
    mirror.checked = !!$('facingPages')?.checked || facingEnabled();
    const note = $('marginFacingPagesNoteV2');
    if (note) note.textContent = different
      ? `홀수면 ${left} / ${right}mm · 짝수면 ${right} / ${left}mm로 교환합니다.`
      : '좌·우 여백이 다를 때 짝수 출력면에서 자동 교환합니다.';
  }

  function installMarginFacingControl() {
    const panel = $('individualPaperMarginsV2');
    const original = $('facingPages');
    if (!panel || !original) return false;

    if (!$('marginFacingPagesRowV2')) {
      const row = document.createElement('label');
      row.id = 'marginFacingPagesRowV2';
      row.className = 'pdf-margin-facing-row-v2';
      row.hidden = true;
      row.innerHTML = `
        <input type="checkbox" id="marginFacingPagesV2">
        <span><strong>좌·우 여백 마주보기</strong><small id="marginFacingPagesNoteV2"></small></span>`;
      panel.appendChild(row);
    }

    const mirror = $('marginFacingPagesV2');
    if (mirror && !mirror.dataset.boundV2) {
      mirror.dataset.boundV2 = '1';
      mirror.addEventListener('change', () => {
        original.checked = mirror.checked;
        try { facingPages = mirror.checked; } catch (_) {}
        original.dispatchEvent(new Event('change', { bubbles: true }));
        syncMarginFacingControl();
        requestPreview();
      });
    }

    if (!original.dataset.marginMirrorBoundV2) {
      original.dataset.marginMirrorBoundV2 = '1';
      original.addEventListener('change', syncMarginFacingControl);
    }

    ['marginLeft', 'marginRight'].forEach((id) => {
      const input = $(id);
      if (!input || input.dataset.marginFacingBoundV2) return;
      input.dataset.marginFacingBoundV2 = '1';
      input.addEventListener('input', syncMarginFacingControl);
      input.addEventListener('change', syncMarginFacingControl);
    });

    syncMarginFacingControl();
    return true;
  }

  function patchDocumentOverlays() {
    if (overlayPatched) return true;
    if (typeof applyDocEdits !== 'function') return false;
    const original = applyDocEdits;
    if (original.__paperMarginOverlayV2) {
      overlayPatched = true;
      return true;
    }

    const wrapped = function paperMarginAwareOverlays(canvas, outputIndex, totalPages, mm2px) {
      const context = canvas?.getContext?.('2d');
      if (!context) return original.apply(this, arguments);
      const originalFillText = context.fillText;
      const margins = horizontalMargins(outputIndex);
      const leftPx = margins.left * mm2px;
      const rightPx = margins.right * mm2px;
      const centerPx = (leftPx + canvas.width - rightPx) / 2;

      context.fillText = function marginAwareFillText(text, x, y, maxWidth) {
        let adjustedX = Number(x) || 0;
        const isDocumentOverlay = this.globalAlpha >= 0.999 && this.textBaseline === 'middle';
        if (isDocumentOverlay) {
          if (this.textAlign === 'left') adjustedX = Math.max(adjustedX, leftPx);
          else if (this.textAlign === 'right') adjustedX = Math.min(adjustedX, canvas.width - rightPx);
          else if (this.textAlign === 'center') adjustedX = centerPx;
        }
        return arguments.length >= 4
          ? originalFillText.call(this, text, adjustedX, y, maxWidth)
          : originalFillText.call(this, text, adjustedX, y);
      };

      try { return original.apply(this, arguments); }
      finally { context.fillText = originalFillText; }
    };
    wrapped.__paperMarginOverlayV2 = true;
    applyDocEdits = wrapped;
    window.applyDocEdits = wrapped;
    overlayPatched = true;
    return true;
  }

  function installCropMarkUi() {
    const trimBody = $('sb-trim');
    if (!trimBody) return false;
    if (!$('cropMarksPanel')) {
      const panel = document.createElement('div');
      panel.id = 'cropMarksPanel';
      panel.innerHTML = `
        <label class="checkline">
          <input type="checkbox" id="cropMarksEnabled">
          <span>재단선과 도련 넣기<small class="only-layout">완성 크기 바깥에 재단선을 그리고 도련 자리를 둡니다.</small><small class="only-booklet">책을 펼친 크기에 맞춰 그립니다. 용지 크기는 바뀌지 않습니다.</small></span>
        </label>
        <div id="cropMarksSettings" style="display:none">
          <div class="field"><label for="printBleedMm">도련 mm</label><input id="printBleedMm" type="number" value="3" min="0" max="15" step="0.5"></div>
          <div class="grid2">
            <div class="field"><label for="cropMarkLengthMm">재단선 길이 mm</label><input id="cropMarkLengthMm" type="number" value="5" min="2" max="15" step="0.5"></div>
            <div class="field"><label for="cropMarkOffsetMm">도련과의 간격 mm</label><input id="cropMarkOffsetMm" type="number" value="2" min="0" max="10" step="0.5"></div>
          </div>
          <p class="note only-layout">자리만 비워 둡니다. 원본에 도련 그림이 없으면 그 자리는 흰색으로 남습니다.</p>
          <p class="hint only-booklet">‘책 크기’에서 네 가장자리를 잘라내면, 잘라 낸 그림을 이 길이만큼 재단선 바깥에 남겨 인쇄합니다.</p>
        </div>
        <label class="checkline only-booklet">
          <input type="checkbox" id="foldLineEnabled">
          <span>접는 선 표시 인쇄<small>책 위아래 바깥의 접는 자리에 짧은 점선을 찍습니다.</small></span>
        </label>
        <p class="note only-booklet" id="bookletMarkStatus" role="status" hidden></p>`;
      trimBody.appendChild(panel);
    }
    const toggle = $('cropMarksEnabled');
    if (toggle && !toggle.dataset.bound) {
      toggle.dataset.bound = '1';
      toggle.addEventListener('change', () => {
        $('cropMarksSettings').style.display = toggle.checked ? 'block' : 'none';
        requestPreview();
      });
    }
    ['printBleedMm', 'cropMarkLengthMm', 'cropMarkOffsetMm', 'foldLineEnabled'].forEach((id) => {
      const input = $(id);
      if (!input || input.dataset.bound) return;
      input.dataset.bound = '1';
      input.addEventListener('input', requestPreview);
      input.addEventListener('change', requestPreview);
    });
    return true;
  }

  function addMarks(source, mm2px, outputIndex = 0) {
    if (!enabled() || booklet()) return source;
    const config = settings();
    const bleed = config.bleed_mm * mm2px;
    const length = config.mark_length_mm * mm2px;
    const offset = config.mark_offset_mm * mm2px;
    const padding = config.edge_padding_mm * mm2px;
    const outer = bleed + length + offset + padding;
    const output = document.createElement('canvas');
    output.width = Math.max(1, Math.round(source.width + outer * 2));
    output.height = Math.max(1, Math.round(source.height + outer * 2));
    const ctx = output.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, output.width, output.height);
    ctx.drawImage(source, outer, outer);
    const x0 = outer, y0 = outer, x1 = outer + source.width, y1 = outer + source.height;
    ctx.save();
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = Math.max(0.7, length * 0.035);
    ctx.beginPath();
    const left = x0 - bleed - offset;
    const right = x1 + bleed + offset;
    const top = y0 - bleed - offset;
    const bottom = y1 + bleed + offset;
    [[left-length,y0,left,y0],[right,y0,right+length,y0],[left-length,y1,left,y1],[right,y1,right+length,y1],
     [x0,top-length,x0,top],[x1,top-length,x1,top],[x0,bottom,x0,bottom+length],[x1,bottom,x1,bottom+length]]
      .forEach(([ax,ay,bx,by]) => { ctx.moveTo(ax,ay); ctx.lineTo(bx,by); });
    ctx.stroke();
    ctx.restore();
    if(source.dataset.actualTrimRects){
      const rects=JSON.parse(source.dataset.actualTrimRects);
      output.dataset.actualTrimRects=JSON.stringify(rects.map(rect=>({...rect,x:rect.x+outer,y:rect.y+outer})));
    }
    output.dataset.cropMarksPreview = '1';
    output.dataset.bleedMm = String(config.bleed_mm);
    // The actual exported sheet expands beyond the requested trim sheet.
    // Carry that output geometry forward so screen-only preview guides draw
    // relative to its real physical edge, not the original A4/A3 edge.
    const outerMm = config.bleed_mm + config.mark_length_mm
      + config.mark_offset_mm + config.edge_padding_mm;
    const pxPerMm = Number(mm2px) > 0 ? Number(mm2px) : 96/25.4;
    output.dataset.paperWidthMm = String(output.width / pxPerMm);
    output.dataset.paperHeightMm = String(output.height / pxPerMm);
    output.dataset.trimPaperWidthMm = String(source.width / pxPerMm);
    output.dataset.trimPaperHeightMm = String(source.height / pxPerMm);
    let globalMargins = {};
    try { globalMargins = window.PdfEditorLayoutExport?.layoutMargins?.(outputIndex) || {}; }
    catch (_) {}
    for (const edge of ['Left','Right','Top','Bottom']) {
      const key = edge.toLowerCase();
      const raw = source.dataset['margin'+edge+'Mm'];
      const original = Number(raw === undefined ? globalMargins[key] : raw);
      output.dataset['margin'+edge+'Mm'] =
        String(outerMm + (Number.isFinite(original) ? original : 0));
    }
    return output;
  }

  function patchBuild() {
    if (buildPatched) return true;
    if (typeof buildAllPages !== 'function') return false;
    const original = buildAllPages;
    if (original.__cropMarksV2) { buildPatched = true; return true; }
    const wrapped = async function cropMarkedPages(mm2px) {
      const pages = await original.apply(this, arguments);
      return enabled() ? pages.map((canvas,index) => addMarks(canvas, mm2px, index)) : pages;
    };
    wrapped.__cropMarksV2 = true;
    buildAllPages = wrapped;
    window.buildAllPages = wrapped;
    buildPatched = true;
    return true;
  }

  function patchSession() {
    if (sessionPatched) return true;
    if (typeof collectEditorState !== 'function' || typeof loadEditorSession !== 'function') return false;
    const collect = collectEditorState;
    const load = loadEditorSession;
    collectEditorState = function () {
      const state = collect.apply(this, arguments);
      state.cropMarks = settings();
      return state;
    };
    loadEditorSession = async function (data) {
      const result = await load.apply(this, arguments);
      try {
        const state = typeof data?.state === 'string' ? JSON.parse(data.state) : (data?.state || {});
        const config = state.cropMarks || {};
        $('cropMarksEnabled').checked = !!config.enabled;
        if (Number.isFinite(Number(config.bleed_mm))) $('printBleedMm').value = String(config.bleed_mm);
        if (Number.isFinite(Number(config.mark_length_mm))) $('cropMarkLengthMm').value = String(config.mark_length_mm);
        if (Number.isFinite(Number(config.mark_offset_mm))) $('cropMarkOffsetMm').value = String(config.mark_offset_mm);
        $('cropMarksSettings').style.display = config.enabled ? 'block' : 'none';
        $('foldLineEnabled').checked = !!config.fold_line;
      } catch (_) {}
      syncMarginFacingControl();
      requestPreview();
      return result;
    };
    window.collectEditorState = collectEditorState;
    window.loadEditorSession = loadEditorSession;
    sessionPatched = true;
    return true;
  }

  function boot() {

    const margins = installMarginFacingControl();
    const overlay = patchDocumentOverlays();
    const ui = installCropMarkUi();
    const build = patchBuild();
    const session = patchSession();
    if ((!margins || !overlay || !ui || !build || !session) && attempts < 16) {
      attempts += 1;
      setTimeout(boot, 180 + attempts * 60);
    }
  }

  window.PdfPrintMarks = {
    settings,
    enabled,
    addMarksToCanvas: addMarks,
    refresh: requestPreview,
    horizontalMargins,
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
})();