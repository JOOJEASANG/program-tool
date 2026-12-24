// 소책자 화면의 설정이 저장 요청과 미리보기에 그대로 들어가는지 실제 화면 코드로 확인한다.
const assert = require('node:assert/strict');
const { openBooklet, sourcePage } = require('./booklet_editor_dom.cjs');
const plain = value => JSON.parse(JSON.stringify(value));
const pages = (count, w = 148, h = 210) => Array.from({ length: count }, () => sourcePage(w, h));
const MARKS = { enabled: true, fold_line: true, bleed_mm: 3, mark_length_mm: 5, mark_offset_mm: 2 };

// 처음 상태: 원본 크기 그대로, 자르지 않고, 책 전체를 저장한다.
{
  const { api, controls } = openBooklet({ pages: pages(5) });
  api.restore(null);
  assert.deepEqual(plain(api.requestFields()), {
    booklet: true, nup_default: 2, gap_mm: 0, repeat_cell_overlays: false, placement_width_mm: null, placement_height_mm: null,
    booklet_spine_align: true, booklet_source_size: true, booklet_inner_shift_mm: 0, booklet_bleed_inner_mm: 0,
    booklet_source_trim_mm: null, booklet_page_width_mm: null, booklet_page_height_mm: null, booklet_page_fit: 'fit',
    booklet_blank_position: 'end', booklet_creep_mm_per_sheet: 0, booklet_page_numbers: { enabled: false }, booklet_output_part: 'all'
  });
  assert.equal(controls.get('bookSummary').textContent, '책 한 쪽 148×210mm · 모두 8쪽(빈 쪽 3쪽 포함) · 용지 457×305mm 2장');
  assert.equal(controls.get('bookPaperBtn').textContent, '추천 용지 A4 가로로 바꾸기');
  assert.equal(controls.get('bookletFlipName').textContent, '짧은 쪽 넘김');
  assert.equal(api.fileSuffix(), '');
}

// 책 크기를 고르면 원본을 그 크기로 줄이고, 용지에 안 들어가면 추천 용지로 바꿀 수 있다.
{
  const { api, set, controls } = openBooklet({ pages: pages(4, 210, 297), paper: { pw: 297, ph: 210 } });
  assert.match(api.fitProblem(), /책 한 쪽 210×297mm가 용지 반쪽 148\.5×210mm에 들어가지 않습니다/);
  api.refresh();
  assert.equal(controls.get('bookSummary').dataset.tone, 'error');
  assert.equal(controls.get('bookPaperBtn').textContent, '추천 용지 A3 가로로 바꾸기');
  set('bookSize', 'a5');
  assert.equal(api.fitProblem(), '');
  const fields = api.requestFields();
  assert.deepEqual([fields.booklet_page_width_mm, fields.booklet_page_height_mm], [148, 210]);
  const image = api.drawFace(pages(4, 210, 297).slice(0, 2), 0, 10, false).calls.images[1];
  assert(Math.abs(image[7] - 1480) <= 5 && Math.abs(image[8] - 2100) <= 10, String(image.slice(5)));
  set('bookSize', 'custom'); set('bookWidthMm', '');
  assert.match(api.inputProblem(), /20~1000mm/);
  set('bookSize', 'half');
  assert.deepEqual([api.requestFields().booklet_page_width_mm, api.requestFields().booklet_page_height_mm], [148.5, 210]);
}

// ‘올린 파일의 크기에 용지를 맞춤’은 펼친 두 쪽의 크기를 쓴다.
{
  const { api, controls } = openBooklet({ pages: pages(4) });
  assert.equal(api.applySpreadSheet(210, 297), true);
  assert.equal(controls.get('paperSize').value, 'a3');
  assert.equal(controls.get('orientLand').clicks, 1);
  api.applySpreadSheet(120, 180);
  assert.deepEqual(['paperSize', 'customW', 'customH'].map(id => controls.get(id).value), ['custom', '180', '240']);
}

// 재단선과 접는 선은 완성 크기에 맞고 용지 안에만 그린다.
{
  const { api, set } = openBooklet({ pages: pages(4, 154, 216), marks: MARKS });
  set('bookletCropMode', 'all'); set('bookletTrimEqual', '3');
  const canvas = api.drawFace(pages(4, 154, 216).slice(0, 2), 0, 10, false);
  assert.deepEqual([canvas.width, canvas.height], [4570, 3050], '재단선을 넣어도 용지는 그대로다');
  assert.equal(canvas.calls.lines.length, 8 + 2);
  const xs = [...new Set(canvas.calls.lines.filter(line => line[0] === line[2]).map(line => line[0]))].sort((a, b) => a - b);
  assert.deepEqual(xs, [2285 - 1480, 2285, 2285 + 1480], '세로선은 완성 폭과 접는 선에 있다');
  // 바깥 도련 3mm는 남기고 접는 선 쪽 도련은 남기지 않는다.
  const [left, right] = canvas.calls.images;
  assert.deepEqual([left[5], left[7], right[5], right[7]], [2285 - 1510, 1510, 2285, 1510]);
}

// 빈 쪽 자리와 저장할 부분.
{
  const { api, set } = openBooklet({ pages: pages(5) });
  const order = () => plain(api.plan().order);
  assert.deepEqual(order(), [0, 1, 2, 3, 4, null, null, null]);
  set('bookletBlankPosition', 'before_last'); assert.deepEqual(order(), [0, 1, 2, 3, null, null, null, 4]);
  set('bookletBlankPosition', 'inside_covers'); assert.deepEqual(order(), [0, null, 1, 2, 3, null, null, 4]);
  const shown = api.impose(['a', 'b', 'c', 'd', 'e']);
  assert.deepEqual([shown[0], shown[1], shown[2].pageType], ['e', 'a', 'blank']);
  set('bookletPart', 'inner');
  assert.deepEqual(plain(api.plan().faces.map(face => face.index)), [2, 3]);
  assert.equal(api.fileSuffix(), '-내지');
  set('bookletPart', 'cover');
  assert.equal(api.fileSuffix(), '-표지');
}

// 밀림 보정: 안쪽 종이일수록 접는 선 쪽으로 옮기고 바깥쪽이 줄어든다.
{
  const { api, set } = openBooklet({ pages: pages(16) });
  set('bookletCreepPaper', 'custom'); set('bookletCreepMm', '0.2');
  assert.equal(api.requestFields().booklet_creep_mm_per_sheet, 0.2);
  const width = index => JSON.parse(api.drawFace(pages(2), index, 10, false).dataset.actualTrimRects)[0].widthMm;
  assert.equal(width(0), 148);
  assert(Math.abs(width(6) - 147.4) < 1e-6, '네 번째 종이는 0.6mm');
  set('bookletCreepMm', '1.2'); assert.match(api.inputProblem(), /0~1mm/);
}

// 책 쪽번호: 표지를 빼면 두 번째 쪽부터 2로 시작하고 바깥쪽 아래에 찍는다.
{
  const { api, set, controls } = openBooklet({ pages: pages(8) });
  set('bookNumberEnabled', true);
  const texts = index => plain(api.drawFace(pages(2), index, 10, false).calls.texts);
  assert.deepEqual(texts(0), []);
  assert.deepEqual(texts(1).map(item => item[0]), ['2', '7']);
  assert.deepEqual(texts(1).map(item => item[1]), [2285 - 1480 + 100, 2285 + 1480 - 100]);
  set('bookNumberStart', '1'); api.refresh();
  assert.match(controls.get('bookNumberHint').textContent, /홀수 쪽이 왼쪽/);
  set('bookNumberSize', '99'); assert.match(api.inputProblem(), /쪽번호/);
}

// 저장한 작업을 다시 열면 같은 설정이 된다.
{
  const first = openBooklet({ pages: pages(8) });
  for (const [id, value] of [['bookSize', 'custom'], ['bookWidthMm', '130'], ['bookHeightMm', '190'], ['bookFit', 'fill'],
    ['bookletCropMode', 'inner'], ['bookletBleedMm', '2.5'], ['bookletBlankPosition', 'inside_covers'], ['bookletCreepPaper', 'custom'],
    ['bookletCreepMm', '0.15'], ['bookletPart', 'inner'], ['bookNumberEnabled', true], ['bookNumberPages', 'no_cover_sheet'], ['bookNumberStart', '3']]) first.set(id, value);
  const saved = plain({ booklet: true, ...first.api.collect() });
  const second = openBooklet({ pages: pages(8) });
  second.api.restore(saved);
  assert.deepEqual(plain(second.api.requestFields()), plain(first.api.requestFields()));
}

// 책 크기 칸이 없던 때 저장한 작업.
{
  const { api, controls } = openBooklet({ pages: pages(4) });
  const read = state => { api.restore({ booklet: true, ...state }); return [controls.get('bookSize').value, controls.get('bookletCropMode').value, plain(api.requestFields())]; };
  let [size, crop, fields] = read({ bookletSourceSize: true, bookletBleedEnabled: true, bookletBleedMm: 5 });
  assert.deepEqual([size, crop, fields.booklet_bleed_inner_mm], ['source', 'inner', 5]);
  [size, crop, fields] = read({ bookletSourceSize: true, bookletTrim: { enabled: true, mode: 'individual', top: 2, bottom: 4, left: 1, right: 3 } });
  assert.deepEqual([size, crop, fields.booklet_source_trim_mm], ['source', 'all', { left: 1, top: 2, right: 3, bottom: 4 }]);
  [size, crop, fields] = read({ bookletInnerShiftMm: 6 });
  assert.deepEqual([size, crop, fields.booklet_bleed_inner_mm], ['half', 'inner', 6]);
  [size, , fields] = read({ actualSizeEnabled: true, actualWidthMm: 150, actualHeightMm: 200 });
  assert.deepEqual([size, fields.booklet_page_width_mm, fields.booklet_page_height_mm], ['custom', 150, 200]);
}
console.log('booklet settings behavior passed');
