/* invitation-duplex-fold.js — invitation/notice duplex preview and variable fold position */
(function () {
  'use strict';
  if (window.__printCheckerInvitationDuplexFoldV1) return;
  window.__printCheckerInvitationDuplexFoldV1 = true;

  const $ = (id) => document.getElementById(id);
  const GUIDE = Object.freeze({
    work: { stroke: '#2563eb', width: 1.2, dash: [4, 4] },
    trim: { stroke: '#dc2626', width: 1.2, dash: [4, 4] },
    safe: { stroke: '#16a34a', width: 1.2, dash: [4, 4] },
    fold: { stroke: '#d97706', width: 1.2, dash: [4, 4] },
  });
  const settings = { type: 'half', direction: 'auto', position: '' };
  let queued = false;
  let observer = null;

  function currentProduct() {
    return window.PrintChecker?.getState?.()?.product
      || document.querySelector('.product-card.selected')?.dataset?.product
      || new URL(location.href).searchParams.get('product')
      || 'cover';
  }

  function numberValue(id, fallback = 0) {
    const value = Number($(id)?.value);
    return Number.isFinite(value) ? value : fallback;
  }

  function specs() {
    return {
      trimW: Math.max(1, numberValue('trimW', 148)),
      trimH: Math.max(1, numberValue('trimH', 210)),
      bleed: Math.max(0, numberValue('bleed', 3)),
      safe: Math.max(0, numberValue('safeZone', 10)),
    };
  }

  function resolvedFold(current = specs()) {
    const type = $('invitationFoldType')?.value || settings.type || 'half';
    if (type === 'none') return { type: 'none', direction: 'none', position: 0, axis: 0, ratio: 0 };

    let direction = $('invitationFoldDirection')?.value || settings.direction || 'auto';
    if (direction === 'auto') direction = current.trimW >= current.trimH ? 'vertical' : 'horizontal';
    const axis = direction === 'vertical' ? current.trimW : current.trimH;
    const raw = Number($('invitationFoldPosition')?.value);
    const position = Number.isFinite(raw) && raw > 0
      ? Math.min(Math.max(raw, 0.1), Math.max(0.1, axis - 0.1))
      : axis / 2;
    return { type: 'half', direction, position, axis, ratio: axis > 0 ? position / axis : 0.5 };
  }

  function currentSide() {
    return window.PrintCheckerDuplexUpload?.getState?.().activeSide
      || window.PrintChecker?.getState?.()?.fileSide
      || 'front';
  }

  // 접는 위치는 앞면에서 잰 값이다. 종이를 뒤집으면 왼쪽과 오른쪽이 바뀌므로
  // 뒷면에서는 세로 접는 선이 반대편에 온다. 가로 접는 선은 그대로다.
  function foldOnSide(side, current = specs()) {
    const fold = resolvedFold(current);
    if (side !== 'back' || fold.direction !== 'vertical') return fold;
    const position = fold.axis - fold.position;
    return { ...fold, position, ratio: position / fold.axis };
  }

  function applySettings(saved = {}) {
    if (['half', 'none'].includes(saved.type)) settings.type = saved.type;
    if (['auto', 'vertical', 'horizontal'].includes(saved.direction)) settings.direction = saved.direction;
    settings.position = Number(saved.position) > 0 ? String(saved.position) : '';
    const values = { invitationFoldType: settings.type, invitationFoldDirection: settings.direction, invitationFoldPosition: settings.position };
    Object.entries(values).forEach(([id, value]) => { if ($(id)) $(id).value = value; });
    queue();
  }

  function rememberControls() {
    const type = $('invitationFoldType')?.value;
    const direction = $('invitationFoldDirection')?.value;
    const position = $('invitationFoldPosition')?.value;
    if (type) settings.type = type;
    if (direction) settings.direction = direction;
    if (position !== undefined) settings.position = position;
  }

  function updateControlHint() {
    const wrap = document.querySelector('.invitation-fold-field[data-variable-fold="1"]');
    if (!wrap) return;
    const type = $('invitationFoldType')?.value || 'half';
    wrap.dataset.foldDisabled = type === 'none' ? '1' : '0';
    const current = specs();
    const directionValue = $('invitationFoldDirection')?.value || 'auto';
    const resolved = resolvedFold(current);
    const input = $('invitationFoldPosition');
    if (input) {
      input.max = String(Math.max(0.1, resolved.axis - 0.1));
      input.placeholder = (resolved.axis / 2).toFixed(1);
      input.setAttribute('aria-label', resolved.direction === 'vertical' ? '왼쪽에서 접는 선 위치' : '위쪽에서 접는 선 위치');
    }
    const hint = $('invitationFoldPositionHint');
    if (hint && type !== 'none') {
      const basis = resolved.direction === 'vertical' ? '왼쪽' : '위쪽';
      const autoText = directionValue === 'auto' ? ' · 방향 자동' : '';
      const text = `${basis}에서 ${resolved.position.toFixed(1)}mm 위치${autoText} · 비워 두면 한가운데`;
      // 같은 문구를 다시 쓰면 아래의 변경 감시가 그것을 보고 끝없이 다시 그린다.
      if (hint.textContent !== text) hint.textContent = text;
    }
  }

  function ensureControls() {
    if (currentProduct() !== 'invitation') return false;
    const form = $('specForm');
    const safeField = $('safeZone')?.closest('.spec-field');
    if (!form || !safeField) return false;

    let wrap = form.querySelector('.invitation-fold-field');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.className = 'spec-field invitation-fold-field';
      safeField.insertAdjacentElement('afterend', wrap);
    }
    if (wrap.dataset.variableFold !== '1') {
      const previousType = $('invitationFoldType')?.value || settings.type;
      wrap.dataset.variableFold = '1';
      wrap.innerHTML = `
        <label class="spec-label" for="invitationFoldType">접는 선</label>
        <select class="spec-input" id="invitationFoldType">
          <option value="half">한 번 접기</option>
          <option value="none">접지 않음</option>
        </select>
        <div class="invitation-fold-grid">
          <select class="spec-input" id="invitationFoldDirection" aria-label="접는 선 방향">
            <option value="auto">방향 자동</option>
            <option value="vertical">세로로 접기</option>
            <option value="horizontal">가로로 접기</option>
          </select>
          <div class="spec-input-row invitation-fold-position">
            <input class="spec-input" id="invitationFoldPosition" type="number" min="0.1" step="0.1" inputmode="decimal">
            <span class="spec-unit">mm</span>
          </div>
        </div>
        <small class="invitation-fold-sub" id="invitationFoldPositionHint"></small>
        `;
      $('invitationFoldType').value = previousType || 'half';
      $('invitationFoldDirection').value = settings.direction || 'auto';
      $('invitationFoldPosition').value = settings.position || '';
    }
    updateControlHint();
    return true;
  }

  function decorateInvitationUi() {
    const invitationCard = document.querySelector('.product-card[data-product="invitation"]');
    const desc = invitationCard?.querySelector('.pc-desc');
    if (desc) desc.textContent = '단면·양면, 접는 위치 확인';

    const invitation = currentProduct() === 'invitation';
    const uploadSub = document.querySelector('#uploadZone .upload-sub');
    if (uploadSub) {
      uploadSub.textContent = invitation
        ? '앞면과 뒷면은 2쪽짜리 PDF 하나로 올리는 편이 좋습니다.'
        : '누르거나 끌어다 놓으세요. PDF는 500MB, 이미지는 200MB까지 됩니다.';
    }
    const sideLabel = document.querySelector('#sideSelectRow .side-label');
    if (sideLabel) sideLabel.textContent = '보는 면';

    if (invitation) {
      const state = window.PrintChecker?.getState?.();
      if ((state?.pdfPageCount || 0) >= 2 && $('sideSelectRow')) $('sideSelectRow').hidden = false;
    }
  }

  function line(ctx, x1, y1, x2, y2, style) {
    ctx.save();
    ctx.strokeStyle = style.stroke;
    ctx.lineWidth = style.width;
    ctx.setLineDash(style.dash);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.restore();
  }

  function rect(ctx, x, y, w, h, style) {
    if (w <= 0 || h <= 0) return;
    ctx.save();
    ctx.strokeStyle = style.stroke;
    ctx.lineWidth = style.width;
    ctx.setLineDash(style.dash);
    ctx.strokeRect(x, y, w, h);
    ctx.restore();
  }

  function label(ctx, text, x, y) {
    ctx.save();
    ctx.font = '800 15px Pretendard, "Noto Sans KR", sans-serif';
    ctx.textBaseline = 'middle';
    const width = ctx.measureText(text).width + 18;
    const height = 27;
    const left = Math.max(3, Math.min(x, ctx.canvas.width - width - 3));
    const top = Math.max(3, Math.min(y - height / 2, ctx.canvas.height - height - 3));
    ctx.fillStyle = 'rgba(255,247,237,.96)';
    ctx.fillRect(left, top, width, height);
    ctx.fillStyle = GUIDE.fold.stroke;
    ctx.fillText(text, left + 9, top + height / 2);
    ctx.restore();
  }

  function drawInvitationGuides() {
    if (currentProduct() !== 'invitation') return false;
    const canvas = $('productionGuideLayer');
    const stack = $('previewCanvas')?.closest('.preview-canvas-stack');
    if (!canvas || !stack) return false;

    const current = specs();
    const workW = current.trimW + current.bleed * 2;
    const workH = current.trimH + current.bleed * 2;
    if (workW <= 0 || workH <= 0) return false;

    stack.style.setProperty('--pc-work-ratio', `${workW} / ${workH}`);
    stack.dataset.productionProduct = 'invitation';
    const cssWidth = Math.max(320, Math.round(stack.getBoundingClientRect().width || 900));
    const internalWidth = Math.min(2200, Math.max(900, cssWidth * 2));
    const internalHeight = Math.max(300, Math.round(internalWidth * workH / workW));
    if (canvas.width !== internalWidth) canvas.width = internalWidth;
    if (canvas.height !== internalHeight) canvas.height = internalHeight;

    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const pad = 8;
    const work = { x: pad, y: pad, w: canvas.width - pad * 2, h: canvas.height - pad * 2 };
    const scaleX = work.w / workW;
    const scaleY = work.h / workH;
    const trim = {
      x: work.x + current.bleed * scaleX,
      y: work.y + current.bleed * scaleY,
      w: current.trimW * scaleX,
      h: current.trimH * scaleY,
    };
    rect(ctx, work.x, work.y, work.w, work.h, GUIDE.work);
    rect(ctx, trim.x, trim.y, trim.w, trim.h, GUIDE.trim);

    const fold = foldOnSide(currentSide(), current);
    const panels = [];
    if (fold.type === 'none') {
      panels.push({ x: trim.x, y: trim.y, w: trim.w, h: trim.h });
    } else if (fold.direction === 'vertical') {
      const split = trim.w * fold.ratio;
      panels.push(
        { x: trim.x, y: trim.y, w: split, h: trim.h },
        { x: trim.x + split, y: trim.y, w: trim.w - split, h: trim.h },
      );
      const x = trim.x + split;
      line(ctx, x, trim.y, x, trim.y + trim.h, GUIDE.fold);
      label(ctx, `접는 선 · 왼쪽 ${fold.position.toFixed(1)}mm`, x + 9, trim.y + 26);
    } else {
      const split = trim.h * fold.ratio;
      panels.push(
        { x: trim.x, y: trim.y, w: trim.w, h: split },
        { x: trim.x, y: trim.y + split, w: trim.w, h: trim.h - split },
      );
      const y = trim.y + split;
      line(ctx, trim.x, y, trim.x + trim.w, y, GUIDE.fold);
      label(ctx, `접는 선 · 위쪽 ${fold.position.toFixed(1)}mm`, trim.x + 9, y - 20);
    }

    const safeX = current.safe * scaleX;
    const safeY = current.safe * scaleY;
    panels.forEach((panel) => {
      const insetX = Math.min(safeX, Math.max(0, panel.w / 2 - 1));
      const insetY = Math.min(safeY, Math.max(0, panel.h / 2 - 1));
      rect(ctx, panel.x + insetX, panel.y + insetY, Math.max(0, panel.w - insetX * 2), Math.max(0, panel.h - insetY * 2), GUIDE.safe);
    });

    document.documentElement.dataset.printCheckerInvitationGuides = 'v1-duplex-variable-fold';
    return true;
  }

  function queue() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      queued = false;
      ensureControls();
      decorateInvitationUi();
      updateControlHint();
      drawInvitationGuides();
    }));
  }

  function bind() {

    ensureControls();
    decorateInvitationUi();
    queue();

    document.addEventListener('input', (event) => {
      if (!event.target?.closest?.('#specForm,#adjPanel')) return;
      rememberControls();
      queue();
    }, true);
    document.addEventListener('change', (event) => {
      if (!event.target?.closest?.('#specForm,#adjPanel')) return;
      rememberControls();
      queue();
    }, true);
    document.addEventListener('click', (event) => {
      if (event.target?.closest?.('.product-card,#resetBtn,.side-btn,#runBtn')) setTimeout(queue, 0);
    }, true);
    window.addEventListener('programstudio:print-checker-file-rendered', queue);
    // 입력 칸은 종류를 바꾸는 즉시 만든다. 안내선은 다음 그리기 때 그려도 된다.
    window.addEventListener('programstudio:print-checker-product-stable', () => { ensureControls(); queue(); });
    window.addEventListener('programstudio:print-checker-zoom-changed', queue);
    window.addEventListener('programstudio:print-checker-duplex-side-changed', queue);

    const form = $('specForm');
    if (form && typeof MutationObserver === 'function') {
      observer = new MutationObserver(() => { ensureControls(); queue(); });
      observer.observe(form, { childList: true, subtree: true });
    }
  }

  window.PrintCheckerInvitationDuplexFold = Object.freeze({
    currentProduct,
    resolvedFold,
    ensureControls,
    drawInvitationGuides,
    foldOnSide,
    getSettings: () => { rememberControls(); return { ...settings }; },
    applySettings,
    stage: 'v1-duplex-variable-fold',
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind, { once: true });
  else bind();
})();
