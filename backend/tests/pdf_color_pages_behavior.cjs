// 컬러·흑백 쪽 나누기: 색을 재고, 기준에 따라 판정하고, 양면이면 한 장씩 묶는 계산을 실제로 돌려 본다.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const window = { PdfToolPanel: { create() {}, openPdf() {}, esc: String, baseName: String } };
vm.runInNewContext(fs.readFileSync('js/pdf-suite/color-pages.js', 'utf8'), { window, console, Uint32Array, Float64Array, Math, Object, Number, String });
const { measure, judge, split, ranges, price } = window.PdfColorPagesTool;
const plain = value => JSON.parse(JSON.stringify(value));

// 200×300점짜리 쪽. 점 하나는 1mm²로 본다.
const TOTAL = 60000;
const sheet = (paper, ...spots) => {
  const pixels = new Uint8ClampedArray(TOTAL * 4).fill(255);
  let at = 0;
  for (const [count, color] of [...spots, [TOTAL, paper]]) for (let i = 0; i < count && at < TOTAL; i += 1, at += 1) pixels.set(color, at * 4);
  return { ...measure(pixels), dotArea: 1 };
};
const verdict = page => ['normal', 'fine', 'scan'].map(rule => (judge(page, rule).color ? '컬러' : '흑백')).join(' ');
const WHITE = [255, 255, 255];

assert.equal(verdict(sheet(WHITE)), '흑백 흑백 흑백');
assert.equal(sheet(WHITE).ink, 0, '빈 쪽');
assert.equal(verdict(sheet(WHITE, [9000, [0, 0, 0]], [9000, [128, 128, 128]])), '흑백 흑백 흑백', '검정과 회색');
// PDF.js가 먹 100%와 50%를 바꾼 값. 살짝 푸른 기가 돌지만 컬러가 아니다.
assert.equal(verdict(sheet(WHITE, [9000, [44, 46, 53]], [9000, [155, 156, 159]])), '흑백 흑백 흑백', '먹 단색');
assert.equal(verdict(sheet(WHITE, [3000, [226, 239, 218]])), '컬러 컬러 흑백', '옅은 연두 칸');
assert.equal(verdict(sheet(WHITE, [60, [5, 99, 193]])), '컬러 컬러 컬러', '파란 글자 한 줄');
assert.equal(verdict(sheet(WHITE, [1, [255, 0, 0]])), '흑백 컬러 흑백', '빨간 점 하나');
// 누런 종이: 보통 기준은 컬러, 스캔 기준은 종이 색을 빼고 본다. 붉은 도장은 스캔 기준에서도 컬러다.
const paper = [244, 236, 214];
assert.equal(verdict(sheet(paper, [9000, [50, 50, 50]])), '컬러 컬러 흑백', '누런 종이');
assert.equal(verdict(sheet(paper, [9000, [50, 50, 50]], [400, [200, 60, 60]])), '컬러 컬러 컬러', '누런 종이의 도장');
assert.equal(verdict(sheet([90, 40, 160])), '컬러 컬러 컬러', '종이가 보이지 않는 쪽');
assert.ok(Math.abs(judge(sheet(WHITE, [6000, [255, 0, 0]]), 'normal').share - 0.1) < 1e-9, '색이 있는 비율');

const pages = [false, true, false, false, true];
assert.deepEqual(plain(split(pages, false)), { withColor: pages, color: [1, 4], mono: [0, 2, 3] });
// 양면: 1쪽은 2쪽과 같은 종이라 컬러로 가고, 짝이 없는 마지막 쪽은 혼자 판정한다.
assert.deepEqual(plain(split(pages, true)), { withColor: [true, true, false, false, true], color: [0, 1, 4], mono: [2, 3] });
assert.deepEqual(plain(split([true, false], true)).color, [0, 1]);

assert.equal(ranges([0, 1, 2, 4, 8, 9]), '1-3, 5, 9-10');
assert.equal(ranges([0, 1, 4], '~'), '1~2, 5');
assert.equal(ranges([]), '');

assert.equal(price(2, 8, 0, 0, 3), null, '값을 적지 않으면 견적이 없다');
assert.deepEqual(plain(price(2, 8, 500, 50, 3)), { one: 1400, copies: 3, all: 4200 });
console.log('ok');
