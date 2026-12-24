// 중철 소책자의 쪽 순서와 자리 계산. 단위는 모두 mm다.
// 저장할 PDF는 서버의 backend/services/pdf_booklet.py가 같은 계산으로 그린다. 두 파일은 항상
// 같은 결과를 내야 하며 backend/tests/test_booklet_geometry_parity.py가 확인한다.
(function (root) {
  'use strict';

  const COVER_FACES = 2; // 가장 바깥 종이 한 장의 앞면과 뒷면
  const FIT_TOLERANCE_MM = 0.05;
  const SHORT_MARK_MM = 3;
  const MIN_MARK_MM = 2;
  const MIN_MARK_GAP_MM = 1;
  const BOOK_SIZES = Object.freeze({ a5: [148, 210], b5: [182, 257], a4: [210, 297] });
  // 추천 용지 후보. 작은 것부터. preset은 편집기의 용지 크기 목록 값이다.
  const SHEETS = Object.freeze([
    { preset: 'a4', name: 'A4', width: 297, height: 210 },
    { preset: 'b4', name: 'B4', width: 364, height: 257 },
    { preset: 'a3', name: 'A3', width: 420, height: 297 },
    { preset: 'custom', name: '457×305mm', width: 457, height: 305 }
  ]);

  const mm = value => String(Number(Number(value).toFixed(2)));

  function paddedCount(count) {
    return Math.max(1, Math.ceil(count / 4)) * 4;
  }

  // 원본 쪽 번호(0부터)를 책 순서로 늘어놓는다. null은 자동으로 채운 빈 쪽이다.
  function bookOrder(count, blankPosition = 'end') {
    const pages = Array.from({ length: count }, (_, index) => index);
    const blanks = paddedCount(count) - count;
    const empty = size => Array(size).fill(null);
    if (!blanks) return pages;
    if (blankPosition === 'before_last' && count > 1) {
      return [...pages.slice(0, -1), ...empty(blanks), ...pages.slice(-1)];
    }
    if (blankPosition === 'inside_covers' && count > 1) {
      const front = Math.floor(blanks / 2);
      return [...pages.slice(0, 1), ...empty(front), ...pages.slice(1, -1), ...empty(blanks - front), ...pages.slice(-1)];
    }
    return [...pages, ...empty(blanks)];
  }

  // 책 쪽 수(4의 배수)로 출력면 순서를 만든다. part는 all, cover, inner.
  function outputFaces(total, part = 'all') {
    const faces = [];
    for (let index = 0; index < total / 2; index += 1) {
      const near = index, far = total - 1 - index;
      const [left, right] = index % 2 === 0 ? [far, near] : [near, far];
      faces.push({ index, left, right, sheet: Math.floor(index / 2) });
    }
    if (part === 'cover') return faces.slice(0, COVER_FACES);
    if (part === 'inner') {
      if (faces.length <= COVER_FACES) throw new Error('책이 4쪽이라 내지가 없습니다. 저장 범위를 ‘책 전체’로 바꿔 주세요.');
      return faces.slice(COVER_FACES);
    }
    return faces;
  }

  // 잘라 낸 뒤의 책 한 쪽 크기.
  function finishedSize(pageW, pageH, trim, book = null) {
    return book ? [book[0], book[1]] : [pageW - trim[0] - trim[2], pageH - trim[1] - trim[3]];
  }

  // 접는 선에 붙인 책 쪽. shift는 밀림 보정으로 바깥쪽을 줄이는 길이다.
  function leafBox(side, fold, cellTop, cellHeight, width, height, shift = 0) {
    const y0 = cellTop + (cellHeight - height) / 2;
    return side === 'left'
      ? { x0: fold - width + shift, y0, x1: fold, y1: y0 + height }
      : { x0: fold, y0, x1: fold + width - shift, y1: y0 + height };
  }

  // 원본 한 쪽을 접는 선에 붙여 놓는다. trim은 화면에 보이는 방향의 [왼쪽, 위, 오른쪽, 아래].
  // bleed는 책 쪽 바깥에 남겨 둘 도련이며 접는 선 쪽으로는 남기지 않는다.
  function placePage(options) {
    const {
      side, fold, cellTop, cellWidth, cellHeight, pageW, pageH,
      trim = [0, 0, 0, 0], book = null, fit = 'fit', shift = 0, bleed = 0
    } = options;
    const [left, top, right, bottom] = trim;
    const artW = pageW - left - right;
    const artH = pageH - top - bottom;
    if (artW <= 0 || artH <= 0) throw new Error('잘라낼 길이의 합계가 원본 페이지 크기 이상입니다. 잘라낼 크기를 줄여 주세요.');
    const [width, height] = finishedSize(pageW, pageH, trim, book);
    if (width > cellWidth + FIT_TOLERANCE_MM || height > cellHeight + FIT_TOLERANCE_MM) {
      throw new Error(`책 한 쪽 ${mm(width)}×${mm(height)}mm가 용지 반쪽 ${mm(cellWidth)}×${mm(cellHeight)}mm에 들어가지 않습니다. 더 큰 용지를 고르거나 책 크기를 줄여 주세요.`);
    }
    if (shift < 0 || shift >= width / 2) throw new Error('밀림 보정이 책 크기보다 큽니다. 종이 두께를 확인해 주세요.');
    const leaf = leafBox(side, fold, cellTop, cellHeight, width, height, shift);
    let scale = 1;
    if (book) scale = Math[fit === 'fill' ? 'max' : 'min'](width / artW, height / artH);
    const inward = side === 'left' ? shift : -shift;
    const drawnW = artW * scale, drawnH = artH * scale;
    const outer = side === 'left' ? fold - width : fold;
    let x0 = side === 'left' ? fold - drawnW : fold;
    if (book && fit === 'fill') x0 = outer + (width - drawnW) / 2;
    x0 += inward;
    const y0 = leaf.y0 + (height - drawnH) / 2;
    const full = {
      x0: x0 - left * scale, y0: y0 - top * scale,
      x1: x0 + (pageW - left) * scale, y1: y0 + (pageH - top) * scale
    };
    const visible = {
      x0: Math.max(full.x0, x0 - bleed, leaf.x0 - (side === 'left' ? bleed : 0)),
      y0: Math.max(full.y0, y0 - bleed, leaf.y0 - bleed),
      x1: Math.min(full.x1, x0 + drawnW + bleed, leaf.x1 + (side === 'right' ? bleed : 0)),
      y1: Math.min(full.y1, y0 + drawnH + bleed, leaf.y1 + bleed)
    };
    if (visible.x1 <= visible.x0 || visible.y1 <= visible.y0) throw new Error('책 쪽에 보이는 그림이 없습니다. 잘라낼 크기를 확인해 주세요.');
    const cut = [
      (visible.x0 - full.x0) / scale, (visible.y0 - full.y0) / scale,
      (full.x1 - visible.x1) / scale, (full.y1 - visible.y1) / scale
    ];
    return { leaf, visible, cut, scale };
  }

  // 완성 크기 바깥으로 재단선이 시작하고 끝나는 거리. 자리가 모자라면 짧게 그린다.
  function markSpan(space, start, length) {
    if (space >= start + length) return [start, start + length];
    if (space - start >= SHORT_MARK_MM) return [start, space];
    const near = Math.max(MIN_MARK_GAP_MM, space - SHORT_MARK_MM);
    return space - near >= MIN_MARK_MM ? [near, space] : null;
  }

  // 펼친 면 둘레의 재단선과 접는 선 표시. 용지 크기는 늘리지 않는다.
  function printMarks(paperW, paperH, left, right, options = {}) {
    const { bleed = 3, offset = 2, length = 5, crop = true, fold = true } = options;
    const result = { crop: [], fold: [], shortened: false, missing: false };
    const span = space => {
      const found = markSpan(space, bleed + offset, length);
      if (!found) result.missing = true;
      else if (found[0] !== bleed + offset || found[1] !== bleed + offset + length) result.shortened = true;
      return found;
    };
    if (crop) {
      for (const [leaf, outer, outward, space] of [
        [left, left.x0, -1, left.x0], [right, right.x1, 1, paperW - right.x1]
      ]) {
        const side = span(space);
        if (side) {
          const [near, far] = side.map(value => outer + outward * value);
          for (const y of [leaf.y0, leaf.y1]) result.crop.push([Math.min(near, far), y, Math.max(near, far), y]);
        }
        const above = span(leaf.y0);
        if (above) result.crop.push([outer, leaf.y0 - above[1], outer, leaf.y0 - above[0]]);
        const below = span(paperH - leaf.y1);
        if (below) result.crop.push([outer, leaf.y1 + below[0], outer, leaf.y1 + below[1]]);
      }
    }
    if (fold) {
      const x = left.x1;
      const top = Math.min(left.y0, right.y0), bottom = Math.max(left.y1, right.y1);
      const above = span(top);
      if (above) result.fold.push([x, top - above[1], x, top - above[0]]);
      const below = span(paperH - bottom);
      if (below) result.fold.push([x, bottom + below[0], x, bottom + below[1]]);
    }
    return result;
  }

  // 책 쪽 자리(0부터)에 찍을 번호. 번호를 넣지 않는 쪽이면 null.
  function printedPageNumber(slot, total, pages = 'no_covers', start = 2) {
    const [front, back] = pages === 'all' ? [0, 0] : pages === 'no_cover_sheet' ? [2, 2] : [1, 1];
    return slot < front || slot >= total - back ? null : start + slot - front;
  }

  // 책 한 쪽 크기로 펼친 면이 들어가는 가장 작은 용지(가로). 재단선을 넣으면 둘레에 자리를 둔다.
  function recommendSheet(width, height, marks = false) {
    const room = marks ? 2 * (MIN_MARK_GAP_MM + SHORT_MARK_MM) : 0;
    const needW = width * 2 + room, needH = height + room;
    const found = SHEETS.find(sheet => needW <= sheet.width + FIT_TOLERANCE_MM && needH <= sheet.height + FIT_TOLERANCE_MM);
    if (found) return { ...found };
    const w = Math.ceil(needW), h = Math.ceil(needH);
    return { preset: 'custom', name: `${w}×${h}mm`, width: w, height: h };
  }

  // 올린 파일에 맞춘 용지. 규격 용지와 3mm 안쪽으로 같으면 규격으로, 아니면 펼친 크기 그대로.
  function spreadSheet(width, height) {
    const w = width * 2;
    const near = SHEETS.find(sheet => sheet.width + FIT_TOLERANCE_MM >= w && sheet.width - w <= 3
      && sheet.height + FIT_TOLERANCE_MM >= height && sheet.height - height <= 3);
    if (near) return { ...near };
    const round = value => Math.ceil(value * 10 - 1e-6) / 10;
    return { preset: 'custom', name: `${mm(round(w))}×${mm(round(height))}mm`, width: round(w), height: round(height) };
  }

  // 규격 크기에 도련 2mm나 3mm가 사방으로 붙은 원본인지.
  function detectBleed(width, height) {
    for (const [name, [w, h]] of Object.entries(BOOK_SIZES)) {
      for (const bleed of [3, 2]) {
        if (Math.abs(width - w - bleed * 2) <= 0.3 && Math.abs(height - h - bleed * 2) <= 0.3) {
          return { name: name.toUpperCase(), bleed };
        }
      }
    }
    return null;
  }

  root.PdfBookletGeometry = Object.freeze({
    COVER_FACES, BOOK_SIZES, mm, paddedCount, bookOrder, outputFaces, finishedSize, leafBox, placePage,
    printMarks, printedPageNumber, recommendSheet, spreadSheet, detectBleed
  });
})(typeof window === 'undefined' ? globalThis : window);
