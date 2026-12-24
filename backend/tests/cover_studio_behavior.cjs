// 표지 디자인 제작의 규격·면·확인 규칙과 AI 요청, 예전 보관함 변환을 화면 없이 검사합니다.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const sandbox = {
  window: {}, console, structuredClone, location: {hostname: 'localhost'}, URL, Blob, setTimeout, clearTimeout, AbortSignal,
  document: {createElement: () => ({})}
};
vm.createContext(sandbox);
for (const name of ['model', 'text', 'assets', 'ai', 'store']) vm.runInContext(fs.readFileSync(`js/cover-studio/${name}.js`, 'utf8'), sandbox, {filename: name});
const {model: M, ai: AI, store: S, text: T, assets: A} = sandbox.window.CoverStudio;
const near = (a, b, e = .01) => assert.ok(Math.abs(a - b) < e, `${a} ≠ ${b}`);
const plain = value => JSON.parse(JSON.stringify(value));

// 책등: 내지 장수 × 두께. 홀수 쪽은 한 장으로 올립니다.
const spec = extra => M.normalizeSpec({w: 210, h: 297, bleed: 3, safe: 10, ...extra});
assert.equal(M.spineWidth(spec({pages: 200, sheet: .1})), 10);
assert.equal(M.spineWidth(spec({pages: 201, sheet: .1, allow: .5})), 10.6);
assert.equal(M.spineWidth(spec({spineMode: 'manual', spine: 7.5})), 7.5);
assert.equal(M.spineWidth(spec({spineMode: 'none'})), 0);

// 펼침은 뒷표지 → 책등 → 앞표지. 책등이 없으면 두 면이 바로 이어집니다.
const geo = M.geometry(spec({pages: 200, sheet: .1}));
assert.deepEqual([geo.work.w, geo.work.h], [436, 303]);
assert.deepEqual([geo.faces.back.x, geo.faces.spine.x, geo.faces.front.x], [3, 213, 223]);
const saddle = M.geometry(spec({spineMode: 'none'}));
assert.equal(saddle.faces.spine, undefined);
assert.equal(saddle.faces.front.x, 213);
assert.deepEqual(plain(saddle.order), ['back', 'front']);
assert.equal(M.faceAt(geo, 212), 'back'); assert.equal(M.faceAt(geo, 215), 'spine'); assert.equal(M.faceAt(geo, 230), 'front');
// 맞닿는 면은 겹쳐 칠해 흰 실선을 막습니다.
assert.ok(geo.regions.back.x + geo.regions.back.w > geo.regions.spine.x);
assert.ok(geo.regions.spine.x + geo.regions.spine.w > geo.regions.front.x);

// 배경 그림은 비율을 지키며 영역을 빈틈없이 채웁니다.
for (const [face, scope, box] of [['front', 'face', M.viewRegion(geo, 'front')], ['spine', 'spread', geo.work]]) {
  const art = M.placeArt(geo, face, {scope, zoom: 1, dx: 1, dy: -1}, 1600, 2240);
  near(art.w / art.h, 1600 / 2240);
  assert.ok(art.x <= box.x + .001 && art.y <= box.y + .001 && art.x + art.w >= box.x + box.w - .001 && art.y + art.h >= box.y + box.h - .001);
}

// 크기 조절은 반대쪽 모서리를 고정합니다(돌린 요소 포함).
const rect = {x: 50, y: 60, w: 40, h: 20}, corner = (r, rot, hx, hy) => {
  const v = M.rotate(hx * r.w / 2, hy * r.h / 2, rot); return {x: r.x + r.w / 2 + v.x, y: r.y + r.h / 2 + v.y};
};
for (const rot of [0, 30, 90]) {
  const next = M.resize(rect, rot, 1, 1, {x: 130, y: 120}, true), a = corner(rect, rot, -1, -1), b = corner(next, rot, -1, -1);
  near(a.x, b.x); near(a.y, b.y); near(next.w / next.h, 2);
}

// 저장본은 항상 정리해서 엽니다.
const dirty = M.normalizeDoc({spec: {w: 'x', h: 99999}, faces: {front: {color: 'red', art: {asset: '../x'}}}, items: [{type: 'script'}, {type: 'text', text: 'a', size: 'big', face: 'inside'}]});
assert.equal(dirty.faces.front.art, null);
assert.equal(dirty.faces.front.color, '#ffffff');
assert.equal(dirty.items.length, 1);
assert.ok(M.FACES.includes(dirty.items[0].face) && Number.isFinite(dirty.items[0].size) && Number.isFinite(dirty.spec.w));

// 출력 전 확인
const doc = M.newDoc();
const put = item => { doc.items = [M.normalizeItem(item)]; return M.check(doc, () => null).map(r => r.level + ':' + r.message).join('\n'); };
assert.match(put({type: 'text', face: 'front', text: '제목', x: 250, y: 50, w: 50, h: 10}), /bad:.*재단선을 벗어났습니다/);
assert.match(put({type: 'text', face: 'front', text: '제목', x: 4, y: 50, w: 50, h: 10}), /warn:.*안전 영역을 벗어났습니다/);
assert.doesNotMatch(put({type: 'text', face: 'front', text: '제목', x: 20, y: 50, w: 50, h: 10}), /제목/);
assert.match(put({type: 'text', face: 'spine', text: '책등', x: 0, y: 50, w: 30, h: 10}), /책등 폭을 벗어났습니다/);
assert.match(put({type: 'image', face: 'back', asset: 'gone', x: 20, y: 20, w: 40, h: 40}), /이미지 파일을 찾지 못했습니다/);

// 줄바꿈은 낱말 단위, 칸보다 긴 낱말만 글자 단위
assert.deepEqual(plain(T.wrap('가나 다라 마바', 5, s => s.length)), ['가나 다라', '마바']);
assert.deepEqual(plain(T.wrap('가나다라마바사', 3, s => s.length)), ['가나다', '라마바', '사']);

(async () => {
  // AI 요청: 고른 면의 문구만 보내고, 파일이나 계정 정보는 보내지 않습니다.
  const cover = M.newDoc();
  cover.ai.target = 'front'; cover.ai.request = '산 능선';
  cover.items = [{type: 'text', face: 'front', text: '앞 제목'}, {type: 'text', face: 'back', text: '뒤 문구'}, {type: 'text', face: 'front', text: '숨긴 문구', hidden: true}].map(M.normalizeItem);
  const request = await AI.buildRequest(cover);
  assert.equal(request.cover_mode, 'front');
  assert.match(request.theme_context, /앞 제목/);
  assert.doesNotMatch(JSON.stringify(request), /뒤 문구|숨긴 문구|email|uid/);
  assert.deepEqual([request.trim_width_mm, request.trim_height_mm, request.spine_mm, request.bleed_mm], [210, 297, 10, 3]);
  cover.ai.target = 'spread'; cover.spec.spineMode = 'none';
  assert.equal((await AI.buildRequest(cover)).cover_mode, 'front_back');
  cover.spec.spineMode = 'auto';
  assert.equal((await AI.buildRequest(cover)).cover_mode, 'spread');
  assert.deepEqual(plain(AI.facesFor('spread')), ['back', 'spine', 'front']);
  assert.deepEqual(plain(AI.facesFor('back')), ['back']);

  // 예전 AI 표지 보관함
  const old = S.convertOld({title: '예전 보고서', coverMode: 'spread', trimWidth: 182, trimHeight: 257, stateJson: JSON.stringify({title: '연차보고서', backText: '소개', spineMiddle: '책등', spine: 12, bleed: 3, safeZone: 8})});
  assert.equal(old.scope, 'spread');
  assert.deepEqual([old.doc.spec.w, old.doc.spec.h, M.spineWidth(old.doc.spec)], [182, 257, 12]);
  assert.deepEqual(plain(old.doc.items.map(i => [i.face, i.text])), [['front', '연차보고서'], ['back', '소개'], ['spine', '책등']]);
  assert.deepEqual(plain(S.convertOld({coverMode: 'back', stateJson: '{깨진'}).faces), ['back']);
  assert.equal(typeof A.edgeColor, 'undefined');
  console.log('cover studio behavior passed');
})().catch(error => { console.error(error); process.exit(1); });
