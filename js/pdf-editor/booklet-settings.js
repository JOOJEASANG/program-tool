// 중철 소책자 설정과 미리보기. 화면의 소책자 칸을 읽고, 저장 요청에 넣을 값과 미리보기 한 면을 만든다.
// 자리 계산은 booklet-geometry.js(서버의 pdf_booklet.py와 같은 식)가 맡는다.
(() => {
  'use strict';
  if (window.PdfBooklet) return;

  const G = window.PdfBookletGeometry;
  const PT_TO_MM = 25.4 / 72;
  const TRIM_KEYS = ['Equal', 'Top', 'Bottom', 'Left', 'Right'];
  const NUMBER_START = { all: 1, no_covers: 2, no_cover_sheet: 1 };
  const $ = id => document.getElementById(id);

  // ── 화면 값 읽기 ──────────────────────────────────────────────
  function active() {
    try { return isBookletLayoutActive(nup); } catch (_) { return false; }
  }

  // 0.1mm(두께는 0.001mm) 단위의 숫자 칸. 비었거나 범위를 벗어나면 null.
  function readNumber(id, step = 0.1) {
    const input = $(id);
    const raw = String(input?.value ?? '').trim();
    const value = Number(raw);
    if (!raw || !Number.isFinite(value) || value < Number(input.min) || value > Number(input.max)) return null;
    return Math.abs(value / step - Math.round(value / step)) < 1e-6 ? value : null;
  }

  // 화면에 보이는 방향의 [왼쪽, 위, 오른쪽, 아래]를 돌려주는 함수. 칸이 잘못되면 null.
  function readTrim() {
    const mode = $('bookletCropMode').value;
    if (mode === 'inner') {
      const inner = readNumber('bookletBleedMm');
      return inner === null ? null : side => (side === 'left' ? [0, 0, inner, 0] : [inner, 0, 0, 0]);
    }
    if (mode === 'all') {
      const same = $('bookletTrimMode').value !== 'individual';
      const values = ['Left', 'Top', 'Right', 'Bottom'].map(key => readNumber('bookletTrim' + (same ? 'Equal' : key)));
      return values.includes(null) ? null : () => values;
    }
    return () => [0, 0, 0, 0];
  }

  function sheet() {
    const { pw, ph } = getSettings();
    return { width: pw, height: ph, fold: pw / 2 };
  }

  function cell(margins) {
    const paper = sheet();
    return {
      top: margins.top,
      height: paper.height - margins.top - margins.bottom,
      left: paper.fold - margins.left,
      right: paper.fold - margins.right
    };
  }

  function faceMargins(faceIndex) {
    const shared = window.PdfEditorLayoutExport?.layoutMargins?.(faceIndex);
    if (shared) return shared;
    const { mh, mv } = getSettings();
    return { left: mh, right: mh, top: mv, bottom: mv };
  }

  // 정해 둔 책 한 쪽 크기 [가로, 세로]. 원본 크기를 그대로 쓰면 null, 칸이 잘못되면 undefined.
  function bookSize() {
    const choice = $('bookSize').value;
    if (choice === 'source') return null;
    if (choice === 'half') {
      const area = cell(faceMargins(0));
      const size = [Math.min(area.left, area.right), area.height].map(value => Math.floor(value * 100 + 1e-6) / 100);
      return size[0] >= 20 && size[1] >= 20 ? size : undefined;
    }
    if (choice === 'custom') {
      const size = [readNumber('bookWidthMm'), readNumber('bookHeightMm')];
      return size.includes(null) ? undefined : size;
    }
    return G.BOOK_SIZES[choice];
  }

  function creep() {
    return $('bookletCreepPaper').value === 'custom'
      ? readNumber('bookletCreepMm', 0.001) : Number($('bookletCreepPaper').value);
  }

  function numbers() {
    return {
      enabled: $('bookNumberEnabled').checked,
      pages: $('bookNumberPages').value,
      start: readNumber('bookNumberStart', 1),
      position: $('bookNumberPosition').value,
      font_size: readNumber('bookNumberSize', 0.5),
      margin_mm: readNumber('bookNumberMargin', 0.5)
    };
  }

  // 잘못 적은 칸이 있으면 무엇을 고쳐야 하는지 알려 준다.
  function inputProblem() {
    const mode = $('bookletCropMode').value;
    if (!readTrim()) return `잘라낼 크기는 ${mode === 'inner' ? '0~20mm' : '0~80mm'} 범위에서 0.1mm 단위로 입력하세요.`;
    if (bookSize() === undefined) {
      return $('bookSize').value === 'half'
        ? '용지 여백이 커서 책 쪽이 들어갈 자리가 없습니다. 여백을 줄여 주세요.'
        : '책 한 쪽의 가로와 세로를 20~1000mm로 입력하세요.';
    }
    if (creep() === null) return '종이 한 장의 두께를 0~1mm로 입력하세요.';
    const n = numbers();
    if (n.enabled && [n.start, n.font_size, n.margin_mm].includes(null)) return '쪽번호의 시작 번호, 글자 크기, 자리를 확인하세요.';
    return '';
  }

  // ── 원본 크기와 책 구성 ─────────────────────────────────────────
  function activePages() {
    try { return parsedPages.filter(page => !page.excluded); } catch (_) { return []; }
  }

  // 원본 한 쪽의 실제 크기(mm), 화면에 보이는 방향. 아직 읽지 않은 원본이면 null.
  function pageSize(page) {
    const pdf = page?.pdfPage;
    if (page?.pageType !== 'pdf' || !pdf || pdf.__lightweightPdfPage || page.lazyPreviewError) return null;
    const rotation = (((Number(pdf.rotate || 0) + Number(page.rotation || 0)) % 360) + 360) % 360;
    if (rotation % 90) throw new Error('소책자는 90도 단위 회전만 지원합니다.');
    const view = pdf.getViewport({ scale: 1, rotation: 0 });
    const width = Number(view.width) * PT_TO_MM / (page.splitSide ? 2 : 1);
    const height = Number(view.height) * PT_TO_MM;
    if (!(width > 0 && height > 0)) return null;
    return rotation % 180 ? [height, width] : [width, height];
  }

  // 빈 쪽과 간지에 쓰는 책 쪽 크기. 책 크기를 정하지 않았으면 첫 원본을 따른다.
  function referenceSize() {
    const book = bookSize();
    if (book) return book;
    for (const page of activePages()) {
      const size = pageSize(page);
      if (size) return G.finishedSize(...size, readTrim()('left'));
    }
    const paper = sheet();
    return [paper.fold, paper.height];
  }

  // 간지 편집 창에 보일 책 한 쪽. 칸이 잘못 적혀 있으면 A5로 둔다.
  function leafSize() {
    const size = inputProblem() ? null : referenceSize();
    return size && size[0] > 0 && size[1] > 0 ? size : G.BOOK_SIZES.a5;
  }

  function plan(count = activePages().length) {
    const order = G.bookOrder(count, $('bookletBlankPosition').value);
    return { order, faces: G.outputFaces(order.length, $('bookletPart').value), blanks: order.length - count };
  }

  // 미리보기와 앞·뒷면 보기가 쓰는 순서. 출력면마다 왼쪽, 오른쪽 차례다.
  function impose(pages) {
    const { order, faces } = plan(pages.length);
    const blank = { pageType: 'blank', _bookletBlank: true };
    const at = slot => (order[slot] === null ? blank : pages[order[slot]]);
    return faces.flatMap(face => [at(face.left), at(face.right)]);
  }

  function markSettings() {
    return window.PdfPrintMarks?.settings?.() || { enabled: false, fold_line: false, bleed_mm: 0 };
  }

  // 모든 쪽이 용지에 들어가는지 본다. 문제가 없으면 빈 문자열.
  function fitProblem() {
    const trim = readTrim();
    const book = bookSize();
    const { faces, order } = plan();
    const pages = activePages();
    const reference = referenceSize();
    const step = creep();
    try {
      for (const face of faces) {
        const area = cell(faceMargins(face.index - faces[0].index));
        for (const side of ['left', 'right']) {
          const page = order[face[side]] === null ? null : pages[order[face[side]]];
          const size = page?.pageType === 'pdf' ? pageSize(page) : reference;
          if (!size) continue;
          const isPdf = page?.pageType === 'pdf';
          G.placePage({
            side, fold: sheet().fold, cellTop: area.top, cellWidth: area[side], cellHeight: area.height,
            pageW: size[0], pageH: size[1], trim: isPdf ? trim(side) : undefined,
            book: isPdf ? book : null, fit: $('bookFit').value, shift: face.sheet * step
          });
        }
      }
      return '';
    } catch (error) { return error.message; }
  }

  // 잘라 낸 뒤 가장 큰 쪽이 들어가는 추천 용지. 책 크기가 용지를 따르면 추천하지 않는다.
  function recommended() {
    if ($('bookSize').value === 'half' || inputProblem()) return null;
    const book = bookSize();
    let size = book;
    if (!size) {
      const trim = readTrim();
      const sizes = activePages().map(pageSize).filter(Boolean).map(page => G.finishedSize(...page, trim('left')));
      if (!sizes.length) return null;
      size = [Math.max(...sizes.map(item => item[0])), Math.max(...sizes.map(item => item[1]))];
    }
    if (!(size[0] > 0 && size[1] > 0)) return null;
    return G.recommendSheet(...size, markSettings().enabled || markSettings().fold_line);
  }

  // ── 용지 바꾸기 ───────────────────────────────────────────────
  function applySheet(target) {
    const wide = target.width >= target.height;
    $('paperSize').value = target.preset;
    if (target.preset === 'custom') {
      $('customW').value = String(Math.min(target.width, target.height));
      $('customH').value = String(Math.max(target.width, target.height));
    }
    for (const id of ['marginH', 'marginV', 'marginLeft', 'marginRight', 'marginTop', 'marginBottom']) {
      if ($(id)) $(id).value = '0';
    }
    $(wide ? 'orientLand' : 'orientPort').click();
    $('paperSize').dispatchEvent(new Event('change', { bubbles: true }));
  }

  // ‘올린 파일의 크기에 용지를 맞춤’은 한 쪽이 아니라 두 쪽을 펼친 크기를 쓴다.
  function applySpreadSheet(widthMm, heightMm) {
    const trim = readTrim();
    if (inputProblem() || $('bookSize').value === 'half') return false;
    const size = G.finishedSize(widthMm, heightMm, trim('left'), bookSize());
    const marks = markSettings();
    applySheet(marks.enabled || marks.fold_line ? G.recommendSheet(...size, true) : G.spreadSheet(...size));
    return true;
  }

  function sameSheet(target) {
    const paper = sheet();
    return Math.abs(paper.width - target.width) < 0.05 && Math.abs(paper.height - target.height) < 0.05;
  }

  const sheetName = target => target.name + (target.preset === 'custom' ? '' : ' 가로');

  // ── 저장 요청 ────────────────────────────────────────────────
  function requestFields() {
    const book = bookSize();
    const all = $('bookletCropMode').value === 'all';
    const trim = readTrim();
    const [left, top, right, bottom] = all ? trim('left') : [];
    return {
      booklet: true, nup_default: 2, gap_mm: 0, repeat_cell_overlays: false,
      placement_width_mm: null, placement_height_mm: null,
      booklet_spine_align: true, booklet_source_size: true, booklet_inner_shift_mm: 0,
      booklet_bleed_inner_mm: all ? 0 : trim('left')[2],
      booklet_source_trim_mm: all ? { left, top, right, bottom } : null,
      booklet_page_width_mm: book ? book[0] : null,
      booklet_page_height_mm: book ? book[1] : null,
      booklet_page_fit: $('bookFit').value,
      booklet_blank_position: $('bookletBlankPosition').value,
      booklet_creep_mm_per_sheet: creep(),
      booklet_page_numbers: numbers().enabled ? numbers() : { enabled: false },
      booklet_output_part: $('bookletPart').value
    };
  }

  const fileSuffix = () => ({ cover: '-표지', inner: '-내지' })[active() && $('bookletPart').value] || '';

  // ── 미리보기 한 면 ─────────────────────────────────────────────
  // pages는 [왼쪽, 오른쪽] 원본이고 outputIndex는 저장할 PDF에서 몇 번째 면인지(0부터)다.
  function drawFace(pages, outputIndex, ppm, useHi) {
    const problem = inputProblem();
    if (problem) throw new Error(problem);
    const paper = sheet();
    const margins = faceMargins(outputIndex);
    const area = cell(margins);
    if (Math.min(area.left, area.right) <= 1 || area.height <= 1) throw new Error('용지 여백이 커서 책 쪽이 들어갈 자리가 없습니다. 여백을 줄여 주세요.');
    const { order, faces } = plan();
    const face = faces[outputIndex];
    const marks = markSettings();
    const bleed = marks.enabled ? marks.bleed_mm : 0;
    const shift = face.sheet * creep();
    const trim = readTrim();
    const book = bookSize();

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(paper.width * ppm);
    canvas.height = Math.round(paper.height * ppm);
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    // 두 쪽이 같은 화소에서 만나도록 접는 선을 기준으로 자리를 잡는다.
    const seam = Math.round(canvas.width / 2);
    const px = x => seam + Math.round((x - paper.fold) * ppm);
    const py = y => Math.round(y * ppm);

    const leaves = {};
    const guides = [];
    ['left', 'right'].forEach((side, index) => {
      const page = pages[index];
      const pdf = page?.pageType === 'pdf';
      const size = pdf ? pageSize(page) : referenceSize();
      if (!size) throw new Error('원본 페이지의 실제 크기를 읽지 못했습니다. 원본을 다시 불러오세요.');
      const placed = G.placePage({
        side, fold: paper.fold, cellTop: area.top, cellWidth: area[side], cellHeight: area.height,
        pageW: size[0], pageH: size[1], trim: pdf ? trim(side) : undefined,
        book: pdf ? book : null, fit: $('bookFit').value, shift, bleed: pdf ? bleed : 0
      });
      const { leaf, visible, cut } = placed;
      leaves[side] = leaf;
      const box = { x: px(visible.x0), y: py(visible.y0), w: px(visible.x1) - px(visible.x0), h: py(visible.y1) - py(visible.y0) };
      const source = pdf ? getPageSrc(page, ppm, useHi)
        : page?.pageType === 'divider'
          ? renderDividerCanvas(page.dividerContent, Math.round(size[0] * ppm), Math.round(size[1] * ppm)) : null;
      if (source) {
        const sx = source.width / size[0], sy = source.height / size[1];
        context.drawImage(source, cut[0] * sx, cut[1] * sy,
          (size[0] - cut[0] - cut[2]) * sx, (size[1] - cut[1] - cut[3]) * sy, box.x, box.y, box.w, box.h);
      }
      const edge = { x: px(leaf.x0), y: py(leaf.y0), w: px(leaf.x1) - px(leaf.x0), h: py(leaf.y1) - py(leaf.y0) };
      if (pdf && showBorder) {
        context.strokeStyle = 'rgba(0,0,0,0.3)';
        context.lineWidth = Math.max(0.4, ppm * 0.18);
        context.strokeRect(edge.x, edge.y, edge.w, edge.h);
      }
      if (pdf) {
        drawNumber(context, leaf, side, face[side], order.length, px, py, ppm);
        guides.push({ ...edge, widthMm: leaf.x1 - leaf.x0, heightMm: leaf.y1 - leaf.y0 });
      }
    });
    drawMarks(context, marks, bleed, leaves, paper, px, py, ppm);
    canvas.dataset.actualTrimRects = JSON.stringify(guides);
    for (const side of ['Left', 'Right', 'Top', 'Bottom']) canvas.dataset[`margin${side}Mm`] = String(margins[side.toLowerCase()]);
    canvas.dataset.gapMm = '0';
    return canvas;
  }

  function drawNumber(context, leaf, side, slot, total, px, py, ppm) {
    const n = numbers();
    if (!n.enabled) return;
    const value = G.printedPageNumber(slot, total, n.pages, n.start);
    if (value === null) return;
    const outer = side === 'left' ? leaf.x0 + n.margin_mm : leaf.x1 - n.margin_mm;
    context.save();
    context.fillStyle = '#000';
    context.font = `${n.font_size * PT_TO_MM * ppm}px Helvetica, Arial, sans-serif`;
    context.textBaseline = 'alphabetic';
    context.textAlign = n.position === 'center' ? 'center' : side;
    context.fillText(String(value), px(n.position === 'center' ? (leaf.x0 + leaf.x1) / 2 : outer), py(leaf.y1 - n.margin_mm));
    context.restore();
  }

  function layMarks(marks, bleed, leaves, paper) {
    return G.printMarks(paper.width, paper.height, leaves.left, leaves.right, {
      bleed, offset: marks.mark_offset_mm, length: marks.mark_length_mm, crop: marks.enabled, fold: marks.fold_line
    });
  }

  function drawMarks(context, marks, bleed, leaves, paper, px, py, ppm) {
    if (!marks.enabled && !marks.fold_line) return;
    const lines = layMarks(marks, bleed, leaves, paper);
    context.save();
    context.strokeStyle = '#000';
    context.lineWidth = Math.max(0.8, 0.12 * ppm);
    for (const [list, dash] of [[lines.crop, []], [lines.fold, [0.7 * ppm, 0.5 * ppm]]]) {
      context.setLineDash(dash);
      context.beginPath();
      for (const [x0, y0, x1, y1] of list) { context.moveTo(px(x0), py(y0)); context.lineTo(px(x1), py(y1)); }
      context.stroke();
    }
    context.restore();
  }

  // ── 안내 글 ─────────────────────────────────────────────────
  function text(id, message, tone = '') {
    const node = $(id);
    if (!node) return;
    node.textContent = message;
    node.hidden = !message;
    if (tone) node.dataset.tone = tone; else delete node.dataset.tone;
  }

  function paintPaperAdvice(problem) {
    const target = recommended();
    const button = $('bookPaperBtn');
    const differs = Boolean(target) && !sameSheet(target);
    button.hidden = !differs;
    if (differs) button.textContent = `추천 용지 ${sheetName(target)}로 바꾸기`;
    button.classList.toggle('ps-go', Boolean(problem) && differs);
  }

  function paintSummary() {
    const pages = activePages();
    const problem = inputProblem() || (pages.length ? fitProblem() : '');
    paintPaperAdvice(problem);
    if (problem) { text('bookSummary', problem, 'error'); return; }
    const paper = sheet();
    const paperText = `용지 ${G.mm(paper.width)}×${G.mm(paper.height)}mm`;
    if (!pages.length) { text('bookSummary', `${paperText} · 접는 선은 왼쪽에서 ${G.mm(paper.fold)}mm`); return; }
    const { order, blanks, faces } = plan();
    const [width, height] = referenceSize();
    const blankText = blanks ? `(빈 쪽 ${blanks}쪽 포함)` : '';
    text('bookSummary', `책 한 쪽 ${G.mm(width)}×${G.mm(height)}mm · 모두 ${order.length}쪽${blankText} · ${paperText} ${faces.length / 2}장`, 'ok');
  }

  function paintCropHint() {
    const page = activePages().find(item => item.pageType === 'pdf' && !item.pdfPage?.__lightweightPdfPage);
    let size = null;
    try { size = page ? pageSize(page) : null; } catch (_) { size = null; }
    const found = size && $('bookletCropMode').value === 'none' ? G.detectBleed(...size) : null;
    $('bookletBleedHint').hidden = !found;
    if (found) {
      $('bookletBleedHintText').textContent = `원본이 ${found.name}보다 사방 ${found.bleed}mm씩 큽니다. 도련이 붙은 파일로 보입니다.`;
      $('bookletBleedApplyBtn').textContent = `사방 ${found.bleed}mm 잘라내기`;
      $('bookletBleedApplyBtn').dataset.bleed = String(found.bleed);
    }
  }

  function paintBinding() {
    const { blanks, faces, order } = plan();
    const pages = activePages().length;
    text('bookletBlankHint', !pages ? '쪽수가 4의 배수가 아니면 빈 쪽을 채웁니다.'
      : blanks ? `지금은 빈 쪽 ${blanks}쪽이 들어갑니다.` : '지금은 빈 쪽이 필요 없습니다.');
    const step = creep();
    const inner = faces.at(-1)?.sheet || 0;
    text('bookletCreepHint', step && pages
      ? `가장 안쪽 종이는 접는 선 쪽으로 ${G.mm(inner * step)}mm 옮깁니다.`
      : '접었을 때 안쪽 종이가 밀려 나온 만큼 그림을 접는 선 쪽으로 옮깁니다. 32쪽이 넘으면 쓰는 편이 좋습니다.');
    const innerOption = $('bookletPart').querySelector('[value="inner"]');
    innerOption.disabled = pages > 0 && order.length <= 4;
    $('bookletCreepCustom').hidden = $('bookletCreepPaper').value !== 'custom';
    const paper = sheet();
    $('bookletFlipName').textContent = paper.width >= paper.height ? '짧은 쪽 넘김' : '긴 쪽 넘김';
    $('bookletSheetCount').textContent = pages ? `용지 ${faces.length / 2}장 · 출력면 ${faces.length}면` : '';
  }

  function paintNumbers() {
    const n = numbers();
    $('bookNumberSettings').hidden = !n.enabled;
    const front = { all: 0, no_covers: 1, no_cover_sheet: 2 }[n.pages];
    text('bookNumberHint', n.start !== null && (n.start + front) % 2 === 0
      ? '홀수 쪽이 왼쪽에 놓입니다. 책은 보통 홀수 쪽이 오른쪽입니다.' : '');
  }

  function paintMarks() {
    const marks = markSettings();
    if (!activePages().length || inputProblem() || (!marks.enabled && !marks.fold_line)) { text('bookletMarkStatus', ''); return; }
    const paper = sheet();
    const area = cell(faceMargins(0));
    const [width, height] = referenceSize();
    const leaves = {
      left: G.leafBox('left', paper.fold, area.top, area.height, width, height),
      right: G.leafBox('right', paper.fold, area.top, area.height, width, height)
    };
    const laid = layMarks(marks, marks.enabled ? marks.bleed_mm : 0, leaves, paper);
    text('bookletMarkStatus', laid.missing ? '용지 둘레가 좁아 넣지 못한 선이 있습니다. 더 큰 용지를 고르세요.'
      : laid.shortened ? '용지 둘레가 좁아 선을 짧게 그렸습니다.' : '', 'warn');
  }

  function syncFields() {
    const size = $('bookSize').value, crop = $('bookletCropMode').value;
    $('bookCustomSize').hidden = size !== 'custom';
    $('bookFitRow').hidden = size === 'source';
    $('bookletInnerRow').hidden = crop !== 'inner';
    $('bookletTrimControls').hidden = crop !== 'all';
    const each = $('bookletTrimMode').value === 'individual';
    $('bookletTrimEqualRow').hidden = each;
    $('bookletTrimIndividualRow').hidden = !each;
  }

  function refresh() {
    if (!$('bookSummary')) return;
    syncFields();
    if (!active()) return;
    paintSummary();
    paintCropHint();
    paintBinding();
    paintNumbers();
    paintMarks();
  }

  // 미리보기를 만들지 못했을 때, 용지가 작아서라면 그 자리에서 바꿀 수 있게 한다.
  function offerSheet(host) {
    const target = active() && host && fitProblem() ? recommended() : null;
    if (!target || sameSheet(target)) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ps-go';
    button.textContent = `추천 용지 ${sheetName(target)}로 바꾸기`;
    button.addEventListener('click', () => applySheet(target));
    host.append(button);
  }

  // ── 저장한 작업 ───────────────────────────────────────────────
  function collect() {
    const trim = { enabled: $('bookletCropMode').value === 'all', mode: $('bookletTrimMode').value };
    for (const key of TRIM_KEYS) trim[key.toLowerCase()] = $('bookletTrim' + key).value;
    return {
      bookletSpineGather: true, bookletInnerShiftMm: 0, bookletSourceSize: true,
      bookletBleedEnabled: $('bookletCropMode').value === 'inner',
      bookletBleedMm: readNumber('bookletBleedMm') ?? 3,
      bookletTrim: trim,
      bookletBook: {
        size: $('bookSize').value, width: $('bookWidthMm').value, height: $('bookHeightMm').value, fit: $('bookFit').value,
        blank: $('bookletBlankPosition').value, creepPaper: $('bookletCreepPaper').value, creepMm: $('bookletCreepMm').value,
        part: $('bookletPart').value, numbers: numbers()
      }
    };
  }

  function choose(id, value, fallback) {
    const select = $(id);
    select.value = String(value ?? fallback);
    if (select.selectedIndex < 0) select.value = fallback;
  }

  function fill(id, value, fallback) {
    const input = $(id);
    const number = Number(value ?? fallback);
    input.value = String(Number.isFinite(number) && number >= Number(input.min) && number <= Number(input.max) ? number : fallback);
  }

  // 책 크기 칸이 없던 때의 작업은 예전에 저장되던 모양과 가장 가까운 설정으로 연다.
  function legacyBook(state) {
    if (!state?.booklet || state.bookletSourceSize || state.bookletBleedEnabled || state.bookletTrim?.enabled) return {};
    const sized = state.actualSizeEnabled && state.actualWidthMm && state.actualHeightMm;
    return sized ? { size: 'custom', width: state.actualWidthMm, height: state.actualHeightMm } : { size: 'half' };
  }

  function restore(state) {
    const book = state?.bookletBook || legacyBook(state);
    choose('bookSize', book.size, 'source');
    fill('bookWidthMm', book.width, 148);
    fill('bookHeightMm', book.height, 210);
    choose('bookFit', book.fit, 'fit');
    choose('bookletBlankPosition', book.blank, 'end');
    choose('bookletCreepPaper', book.creepPaper, '0');
    fill('bookletCreepMm', book.creepMm, 0.1);
    choose('bookletPart', book.part, 'all');
    const n = book.numbers || {};
    $('bookNumberEnabled').checked = !!n.enabled;
    choose('bookNumberPages', n.pages, 'no_covers');
    fill('bookNumberStart', n.start, NUMBER_START[$('bookNumberPages').value]);
    choose('bookNumberPosition', n.position, 'outer');
    fill('bookNumberSize', n.font_size, 9);
    fill('bookNumberMargin', n.margin_mm, 10);

    const trim = state?.bookletTrim;
    // 예전 ‘안쪽 흰 여백 보정’은 원본 안쪽을 그만큼 잘라낸 것과 결과가 같다.
    const oldShift = state?.bookletBook ? 0 : Math.round(Number(state?.bookletInnerShiftMm || 0) * 10) / 10;
    const inner = state?.bookletBleedEnabled ? state.bookletBleedMm : oldShift;
    $('bookletCropMode').value = trim?.enabled ? 'all' : inner > 0 || state?.bookletBleedEnabled ? 'inner' : 'none';
    fill('bookletBleedMm', inner > 0 || state?.bookletBleedEnabled ? inner : state?.bookletBleedMm, 3);
    choose('bookletTrimMode', trim?.mode, 'equal');
    for (const key of TRIM_KEYS) fill('bookletTrim' + key, trim?.[key.toLowerCase()], key === 'Equal' ? 3 : 0);
    refresh();
  }

  // ── 연결 ───────────────────────────────────────────────────
  function changed(delay) {
    invalidatePdfLayoutPreview();
    refresh();
    // 잘못 적은 칸이 있으면 고칠 때까지 지금 미리보기를 그대로 둔다.
    if (active() && !inputProblem()) schedulePreview(delay);
  }

  // 페이지 목록에서 고른 페이지의 바로 뒤. 고르지 않았으면 맨 끝.
  function insertIndex() {
    const chosen = window.PdfEditorPageSelection?.selectedIds;
    const last = parsedPages.reduce((found, page, index) => (chosen?.has(Number(page.id)) ? index : found), -1);
    return last < 0 ? parsedPages.length : last + 1;
  }

  function install() {
    const host = $('bookSummary');
    if (!host) return;
    for (const node of document.querySelectorAll('[data-booklet-setting] :is(select,input)')) {
      if (node.id === 'pdfBookletFoldGuide') continue; // 화면에만 보이는 선
      const typed = node.type === 'number';
      node.addEventListener(typed ? 'input' : 'change', () => {
        if (node.id === 'bookNumberPages') $('bookNumberStart').value = String(NUMBER_START[node.value]);
        changed(typed ? 250 : 60);
      });
    }
    $('bookPaperBtn').addEventListener('click', () => { const target = recommended(); if (target) applySheet(target); });
    $('bookletBleedApplyBtn').addEventListener('click', event => {
      $('bookletCropMode').value = 'all';
      $('bookletTrimMode').value = 'equal';
      $('bookletTrimEqual').value = event.currentTarget.dataset.bleed;
      changed(0);
    });
    $('bookletInsertBlankBtn').addEventListener('click', () => {
      parsedPages.splice(insertIndex(), 0, makeBlankPage());
      renderThumbs();
      schedulePreview(60);
    });
    $('bookletInsertDividerBtn').addEventListener('click', () => openDividerInsert(insertIndex()));
    // 쪽을 넣거나 빼고, 숨기고, 돌리면 책 구성이 달라진다.
    new MutationObserver(refresh).observe($('thumbArea'), { childList: true, subtree: true });
    window.addEventListener('pdf-print-marks-change', refresh);
    refresh();
  }

  window.PdfBooklet = Object.freeze({
    active, impose, plan, pageSize, leafSize, drawFace, requestFields, inputProblem, fitProblem,
    applySpreadSheet, offerSheet, fileSuffix, collect, restore, refresh, install
  });
})();
