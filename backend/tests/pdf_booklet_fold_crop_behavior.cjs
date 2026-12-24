// 미리보기 한 면이 접는 선에 붙고, 잘라 낸 변과 크기가 맞는지 실제 화면 코드로 확인한다.
const assert = require('node:assert/strict');
const { openBooklet, sourcePage } = require('./booklet_editor_dom.cjs');
const plain = value => JSON.parse(JSON.stringify(value));
const close = (actual, expected, limit = 1e-6) => {
  assert.equal(actual.length, expected.length);
  actual.forEach((value, i) => assert(Math.abs(value - expected[i]) <= limit, `${actual} != ${expected}`));
};
const four = (width, height) => Array.from({ length: 4 }, () => sourcePage(width, height));

// 원본 크기 그대로, 안쪽만 잘라 내기: 왼쪽 쪽은 오른쪽 변을, 오른쪽 쪽은 왼쪽 변을 자른다.
for (const [w, h] of [[210, 297], [182, 257], [148, 210], [176, 248], [216, 303]]) {
  for (const amount of [0, 1.5, 3, 5, 20]) {
    const { api, set } = openBooklet({ pages: four(w, h) });
    set('bookletCropMode', amount ? 'inner' : 'none'); set('bookletBleedMm', String(amount));
    const { images } = api.drawFace(four(w, h).slice(0, 2), 0, 10, false).calls;
    const seam = 2285, y0 = Math.round((305 - h) / 2 * 10), width = Math.round((w - amount) * 10);
    close(images[0].slice(1), [0, 0, (w - amount) * 10, h * 10, seam - width, y0, width, Math.round((305 + h) / 2 * 10) - y0]);
    close(images[1].slice(1), [amount * 10, 0, (w - amount) * 10, h * 10, seam, y0, width, Math.round((305 + h) / 2 * 10) - y0]);
  }
}

// 네 변을 따로 잘라 내기.
{
  const { api, set } = openBooklet({ pages: four(186, 261), paper: { pw: 400, ph: 280 } });
  set('bookletCropMode', 'all'); set('bookletTrimMode', 'individual');
  for (const [key, value] of [['Left', 1], ['Right', 3], ['Top', 2], ['Bottom', 4]]) set('bookletTrim' + key, String(value));
  const canvas = api.drawFace(four(186, 261).slice(0, 2), 0, 10, false);
  close(canvas.calls.images[0].slice(1), [10, 20, 1820, 2550, 180, 125, 1820, 2550]);
  assert.deepEqual(plain(api.requestFields().booklet_source_trim_mm), { left: 1, top: 2, right: 3, bottom: 4 });
  assert.equal(JSON.parse(canvas.dataset.actualTrimRects)[0].widthMm, 182);
}

// 화소 수가 홀수여도 두 쪽은 같은 자리에서 만난다.
{
  const { api } = openBooklet({ pages: four(216, 303) });
  const { images } = api.drawFace(four(216, 303).slice(0, 2), 0, 3.7795275591, false).calls;
  assert.equal(images[0][5] + images[0][7], images[1][5]);
  assert.equal(images[1][5], 864);
}

// 잘라낼 길이는 0.1mm 단위, 0~20mm만 받는다.
{
  const { api, set } = openBooklet({ pages: four(210, 297) });
  set('bookletCropMode', 'inner');
  for (const value of ['0', '1.5', '3', '5', '20']) {
    set('bookletBleedMm', value);
    assert.equal(api.inputProblem(), '');
    assert.equal(api.requestFields().booklet_bleed_inner_mm, Number(value));
  }
  for (const value of ['', '-1', '20.1', '1.55', 'NaN']) { set('bookletBleedMm', value); assert.match(api.inputProblem(), /0~20mm/); }
  set('bookletCropMode', 'none');
  assert.equal(api.requestFields().booklet_bleed_inner_mm, 0);
}
console.log('booklet fold crop preview behavior passed');
