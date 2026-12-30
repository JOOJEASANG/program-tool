// 표지 디자인 제작의 규격·면·확인 규칙과 AI 요청, 예전 보관함 변환을 화면 없이 검사합니다.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const sandbox = {
  window: {}, console, structuredClone, location: {hostname: 'localhost'}, URL, Blob, setTimeout, clearTimeout, AbortSignal,
  document: {createElement: () => ({})}
};
vm.createContext(sandbox);
for (const name of ['model', 'text', 'assets', 'ai', 'store', 'prompt-catalog', 'design-kit', 'design-work', 'design-study', 'design-calm', 'design-list', 'designs', 'export']) vm.runInContext(fs.readFileSync(`js/cover-studio/${name}.js`, 'utf8'), sandbox, {filename: name});
const {model: M, ai: AI, store: S, designs: D, text: T, assets: A, promptCatalog: P, exporter: E} = sandbox.window.CoverStudio;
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

// 앞뒤를 나란히 그린 그림: 반쪽씩 쓰고, 가운데 선은 책등 쪽으로 5mm 잘려 나갑니다. 책등 폭이 달라져도 표지 그림은 그대로입니다.
for (const pages of [60, 200, 640]) {
  const g = M.geometry(spec({pages, sheet: .1})), pair = {scope: 'pair', zoom: 1, dx: 0, dy: 0}, seam = face => { const p = M.placeArt(g, face, pair, 4360, 3030); return p.x + p.w / 2; };
  near(M.placeArt(g, 'front', pair, 4360, 3030).w, 436);
  near(g.faces.front.x - seam('front'), 5); near(seam('back') - (g.faces.back.x + 210), 5);
}
for (const zoomed of [{zoom: 2, dx: 1, dy: 1}, {zoom: 1.3, dx: -1, dy: 0}]) for (const face of ['front', 'back']) {
  const p = M.placeArt(geo, face, {scope: 'pair', ...zoomed}, 2000, 1400), box = M.viewRegion(geo, face), half = face === 'front' ? p.x + p.w / 2 : p.x;
  assert.ok(half <= box.x + .001 && half + p.w / 2 >= box.x + box.w - .001 && p.y <= box.y + .001 && p.y + p.h >= box.y + box.h - .001, '반대쪽 표지가 비치지 않음');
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
  const split = await AI.buildRequest(cover);
  assert.deepEqual([split.cover_mode, split.spine_mm, split.inner_bleed_mm], ['front_back', 0, 5]);
  cover.ai.spine = 'flow';
  const flow = await AI.buildRequest(cover);
  assert.deepEqual([flow.cover_mode, flow.spine_mm, flow.inner_bleed_mm], ['spread', 10, 0]);
  // 면 이름으로 시작하는 줄은 그 면을 만들 때만 보냅니다.
  Object.assign(cover.ai, {spine: 'solid', request: '앞표지: 원\n뒷표지: 빈 바탕\n책등: 검은 띠'});
  const sent = async target => { cover.ai.target = target; return (await AI.buildRequest(cover)).additional_prompt; };
  assert.equal(await sent('front'), '앞표지: 원'); assert.equal(await sent('back'), '뒷표지: 빈 바탕'); assert.equal(await sent('spread'), '앞표지: 원\n뒷표지: 빈 바탕');
  cover.ai.request = '책등: 검은 띠'; assert.equal(await sent('front'), '책등: 검은 띠');
  cover.ai.target = 'spread';

  // 추천 프롬프트는 사용자 계정 저장과 별개이며, 종류별로 검색할 수 있습니다.
  assert.equal(P.PROMPTS.length, 72);
  assert.equal(Object.keys(P.GROUPS).length, 12);
  assert.equal(new Set(P.PROMPTS.map(p => p.id)).size, P.PROMPTS.length);
  assert.equal(new Set(P.PROMPTS.map(p => p.request)).size, P.PROMPTS.length);
  for (const group of Object.keys(P.GROUPS)) assert.equal(P.search(group).length, 6);
  assert.equal(P.search('church', '정기총회').length, 1);
  assert.equal(P.search('medical', '없는검색어').length, 0);
  for (const p of P.PROMPTS) {
    assert.ok(AI.PRESETS[p.preset] && p.request.length < 2000 && /앞표지:.*\n뒷표지:.*\n공통:/.test(p.request));
    const recommended = M.newDoc(); Object.assign(recommended.ai, p, {target:'front'});
    const sent = await AI.buildRequest(recommended);
    assert.match(sent.additional_prompt, /공통:/);
    assert.doesNotMatch(sent.additional_prompt, /뒷표지:/);
  }
  // 표지 디자인: 용도마다 여섯 종 이상이고, 모두 세 색의 벡터 도형으로 앞뒤가 서로 다르게 그려집니다.
  assert.equal(D.DESIGNS.length, 96);
  for (const group of Object.keys(D.GROUPS)) assert.ok(D.DESIGNS.filter(d => d.group === group).length >= 6, group);
  const fronts = new Set();
  for (const d of D.DESIGNS) {
    assert.ok(AI.PRESETS[D.presetFor(d)] && d.colors.length === 3 && d.also.every(group => D.GROUPS[group] && group !== d.group), d.key);
    const [front, back] = ['front', 'back'].map(face => D.faceShapes(d, D.colorsOf(d, {}), face, {x: 0, y: 0, w: 216, h: 303}));
    assert.ok(front.length >= 5 && front.length < 1500 && back.length >= 3, `${d.key} ${front.length}/${back.length}`);
    assert.notEqual(JSON.stringify(front), JSON.stringify(back)); fronts.add(JSON.stringify(front));
    assert.ok([...front, ...back].every(i => ['r', 'c', 'p', 'l'].includes(i.kind) && /^#[\da-f]{6}$/i.test(i.color) && i.alpha >= 0 && i.alpha <= 1 && !/NaN|undefined/.test(JSON.stringify(i) + (i.d || '')) && Object.values(i).every(v => v !== null && !Number.isNaN(v))), d.key);
    const [sub, title] = ['sub', 'title'].map(role => D.textItems(d, {title: '제목', sub: '2027', org: '기관'}, spec({pages: 90}), {}).find(i => i.role === role));
    assert.ok(sub.y + sub.h <= title.y, d.key + ' 연도는 제목 위');
    // 바탕과 비슷한 강조색을 골라도 연도가 사라지지 않습니다.
    assert.notEqual(D.textItems(d, {title: '제목', sub: '2027', org: ''}, spec({pages: 90}), {paper: '#ffffff', main: '#fefefe', point: '#fdfdfd'}).find(i => i.role === 'sub').color, '#fefefe');
  }
  assert.equal(fronts.size, D.DESIGNS.length);
  // 가로로 긴 표지에서도 원과 곡선의 비율이 그대로이고, 땅이나 바탕 면은 폭 전체를 채웁니다.
  const wideBox = {x: 0, y: 0, w: 303, h: 216}, spread = d => { const v = d.match(/-?[\d.]+/g).map(Number), x = v.filter((_, i) => i % 2 === 0), y = v.filter((_, i) => i % 2); return [Math.max(...x) - Math.min(...x), Math.max(...y) - Math.min(...y)]; };
  for (const key of ['rp-field', 'bz-rings', 'md-heart', 'ed-ink']) {
    const design = D.find(key), tallShapes = D.faceShapes(design, D.colorsOf(design, {}), 'front', {x: 0, y: 0, w: 210, h: 297}).filter(i => i.kind === 'p' || i.kind === 'l');
    const wideShapes = D.faceShapes(design, D.colorsOf(design, {}), 'front', wideBox).filter(i => i.kind === 'p' || i.kind === 'l');
    assert.equal(wideShapes.length, tallShapes.length, key);
    tallShapes.forEach((shape, i) => { const [w, h] = spread(shape.d), [ww, wh] = spread(wideShapes[i].d); if (w > 5 && h > 5 && w < 205) assert.ok(Math.abs(ww / wh - w / h) < .02 * w / h + .01, key + ' 비율 ' + i); });
  }
  const ground = D.faceShapes(D.find('ar-shelf'), D.colorsOf(D.find('ar-shelf'), {}), 'front', wideBox).filter(i => i.kind === 'r' && i.y > 0);
  assert.ok(ground.some(i => i.x <= 0 && i.x + i.w >= 303), '선반은 폭 전체로 이어짐');
  for (const d of D.DESIGNS) for (const face of ['front', 'back']) {
    const shapes = D.faceShapes(d, D.colorsOf(d, {}), face, wideBox);
    assert.ok(shapes.length >= 3 && shapes.length < 3000 && shapes.every(i => !/NaN|undefined|Infinity/.test(JSON.stringify(i)) && (i.kind !== 'r' || i.w > 0 && i.h > 0)), d.key + ' 가로 ' + face);
  }
  assert.deepEqual(['ch-cross', 'md-pulse', 'rp-field', 'tx-pencil'].map(key => D.presetFor(D.find(key))), ['church', 'medical', 'report', 'workbook']);
  assert.equal(D.find('ridges'), undefined, '삭제한 디자인은 목록에 없음');

  // 재압축 없이 PNG의 pHYs를 올바른 위치에 단 한 번 기록하고 해상도를 갱신합니다.
  const png = new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l6AAAAAASUVORK5CYII=', 'base64')]);
  const adjusted = await E.withPngDpi(await E.withPngDpi(png, 96), 300);
  const data = Buffer.from(await adjusted.arrayBuffer());
  assert.equal(data.toString('ascii',37,41), 'pHYs');
  assert.equal(data.readUInt32BE(41),11811); assert.equal(data.readUInt32BE(45),11811); assert.equal(data[49],1);
  assert.equal(data.toString('latin1').split('pHYs').length,2);
  const qualityDoc = M.newDoc();
  qualityDoc.faces.front.art = {asset:'low',scope:'face',zoom:1,dx:0,dy:0};
  assert.match(M.check(qualityDoc, () => ({kind:'image',w:1600,h:2240})).map(r=>r.message).join(' '), /권장 300dpi/);

  // 디자인 고르기: 요청은 2,000자 안, 세 색이 모두 들어가고, 문구는 어떤 판형에서도 재단선과 책등 폭을 벗어나지 않습니다.
  assert.equal(new Set(D.DESIGNS.map(d => d.key)).size, D.DESIGNS.length);
  const longWords = {title: '2027 지역문화예술교육 활성화 지원사업 연차보고서', sub: '함께 만든 열두 달의 기록과 앞으로의 과제', org: '푸른지역문화재단'};
  for (const design of D.DESIGNS) {
    assert.ok(D.GROUPS[design.group], design.key);
    const raw = {paper: '#abcdef', main: '#123456', point: '#fedcba'}, text = D.requestOf(design, raw);
    assert.ok(text.length < 2000 && /^앞표지: /.test(text) && /\n뒷표지: /.test(text), design.key);
    ['#abcdef', '#123456', '#fedcba'].forEach(word => assert.ok(text.includes(word), design.key + ' ' + word));
    assert.doesNotMatch(text, /책등|undefined/);
    for (const size of [{w: 210, h: 297}, {w: 128, h: 182}, {w: 297, h: 210}]) for (const pages of [90, 200, 600]) {
      const at = spec({...size, pages}), placed = M.newDoc();
      placed.spec = at; placed.items = D.textItems(design, longWords, at, raw);
      assert.equal(placed.items.length, 5, design.key);
      assert.deepEqual(plain(M.check(placed, () => null)).filter(r => r.item).map(r => r.message), [], `${design.key} ${size.w}x${size.h} ${pages}쪽`);
      const [title, sub, org] = placed.items;
      const [upper, lower] = design.text.subFirst ? [sub, title] : [title, sub];
      assert.ok(upper.y + upper.h <= lower.y + .01 && lower.y + lower.h <= org.y + .01, design.key + ' 문구 겹침');
    }
    assert.ok(D.textItems(design, longWords, spec({pages: 40}), raw).every(i => i.face === 'front'), '좁은 책등에는 글자를 놓지 않음');
  }
  // 삭제한 옛 디자인을 쓴 저장본도 그대로 열립니다. 배경과 문구는 저장본에 들어 있습니다.
  const kept = M.normalizeDoc({design: {key: 'ridges', main: '#112233', subject: '섬', x: 1}, ai: {spine: 'flow', tone: '#ABCDEF'}, items: [{type: 'text', text: 'a', role: 'title'}, {type: 'text', text: 'b', role: 'x'}], made: [{asset: 'a1', target: 'spread', pair: true, tone: 'red'}], faces: {front: {art: {asset: 'a1', scope: 'pair'}}}});
  assert.deepEqual(plain(kept.design), {key: 'ridges', paper: '', main: '#112233', point: ''});
  assert.deepEqual([kept.ai.spine, kept.ai.tone, kept.items[0].role, kept.items[1].role, kept.made[0].pair, kept.made[0].tone, kept.faces.front.art.scope], ['flow', '#abcdef', 'title', undefined, true, undefined, 'pair']);
  assert.deepEqual(plain(AI.facesFor('spread')), ['back', 'spine', 'front']);
  assert.deepEqual(plain(AI.facesFor('back')), ['back']);
  const spineDoc = M.normalizeDoc({ai:{target:'spine'}});
  assert.equal(spineDoc.ai.target,'spine'); assert.equal(AI.supported(spineDoc),false);
  await assert.rejects(AI.buildRequest(spineDoc), /책등/);

  // 예전 AI 표지 보관함
  const old = S.convertOld({title: '예전 보고서', coverMode: 'spread', trimWidth: 182, trimHeight: 257, stateJson: JSON.stringify({title: '연차보고서', backText: '소개', spineMiddle: '책등', spine: 12, bleed: 3, safeZone: 8})});
  assert.equal(old.scope, 'spread');
  assert.deepEqual([old.doc.spec.w, old.doc.spec.h, M.spineWidth(old.doc.spec)], [182, 257, 12]);
  assert.deepEqual(plain(old.doc.items.map(i => [i.face, i.text])), [['front', '연차보고서'], ['back', '소개'], ['spine', '책등']]);
  assert.deepEqual(plain(S.convertOld({coverMode: 'back', stateJson: '{깨진'}).faces), ['back']);
  assert.equal(typeof A.edgeColor, 'undefined');

  // 예전 프롬프트: 직접 쓴 요청은 모두 옮기고, 편집기가 채워 두던 기본 문구만 뺍니다.
  const looks = {additionalPrompt: '매화 한 송이', theme: '전통', designMood: 'warm', visualMode: 'photo', titleSpace: 'bottom', primaryColor: '#AA3322'};
  const past = S.convertOldPrompt({prompt: '한지 질감', presetId: 'premium', qualityMode: 'high', stateJson: JSON.stringify(looks)});
  assert.deepEqual(plain(past), {preset: 'report', request: '한지 질감\n매화 한 송이\n주제: 전통\n사진, 따뜻한 분위기, 주조색 #AA3322', title: 'bottom', quality: 'high'});
  const filled = '행사·포럼·컨퍼런스용 표지를 만들어 주세요. 단순 보고서 도형에서 벗어나 포스터처럼 리듬감 있고 시선을 끄는 구성을 사용하세요. 블루·퍼플·코랄·오렌지 등 세련된 중채도 포인트와 빛·움직임·공간감·사진 또는 일러스트 요소를 활용할 수 있습니다. 단, 실제 글자나 로고는 생성하지 말고 제목 영역은 확보해 주세요.';
  assert.equal(S.convertOldPrompt({prompt: filled + ' 눈 내리는 밤', presetId: 'forum'}).request, filled + ' 눈 내리는 밤');
  assert.deepEqual(plain(S.convertOldPrompt({prompt: filled, presetId: 'forum', stateJson: '{깨진'})), {preset: 'event', request: '', title: 'auto', quality: 'standard'});
  const reopened = S.convertOld({coverMode: 'back', prompt: '한지 질감', presetId: 'report'}).doc.ai;
  assert.deepEqual([reopened.target, reopened.request], ['back', '한지 질감']);

  // 만든 디자인은 요청과 함께 종류·문구 자리·화질을 기억합니다. 예전 기록은 요청 문구만 남깁니다.
  const madeDoc = M.normalizeDoc({made: [{asset: 'a1', target: 'back', request: '산', preset: 'event', title: 'top', quality: 'high', extra: 1}, {asset: 'a2', request: '강'}]});
  assert.deepEqual(plain(madeDoc.made), [{asset: 'a1', target: 'back', preset: 'event', request: '산', title: 'top', quality: 'high'}, {asset: 'a2', target: 'front', request: '강'}]);

  // 내 프롬프트: 저장, 같은 내용은 한 번만, 이름 바꾸기, 30개 상한, 지운 자리 다시 쓰기
  const cloud = new Map(), at = path => ({get: async () => ({exists: cloud.has(path), data: () => cloud.get(path)}), set: async data => { cloud.set(path, plain(data)); }, delete: async () => { cloud.delete(path); }, collection: name => group(path + '/' + name)});
  const group = path => { const q = {doc: id => at(path + '/' + id), orderBy: () => q, limit: () => q, get: async () => ({forEach: f => [...cloud].filter(([key]) => key.startsWith(path + '/')).sort((a, b) => b[1].updatedAt - a[1].updatedAt).forEach(([, data]) => f({data: () => data}))})}; return q; };
  let clock = 0;
  Object.assign(sandbox.window, {auth: {currentUser: {uid: 'u1'}}, db: {collection: group}, storage: {}, firebase: {firestore: {Timestamp: {now: () => ++clock}}}});
  const sun = {name: '아침 산', preset: 'report', request: '해 뜨는 산', title: 'top', quality: 'standard', thumb: 'data:image/jpeg;base64,/9j/4AA='};
  assert.equal(await S.savePrompt(sun), 'p00');
  assert.deepEqual([...cloud.keys()], ['users/u1/cover_prompts/p00']);
  assert.equal(await S.savePrompt({...sun, name: '아침 산 표준', thumb: ''}), 'p00');
  assert.deepEqual(plain((await S.listPrompts()).map(p => [p.id, p.name, p.thumb, p.createdAt, p.updatedAt])), [['p00', '아침 산 표준', sun.thumb, 1, 2]]);
  assert.equal(await S.savePrompt({...sun, quality: 'high', thumb: 'data:text/html;base64,PHN2Zz4='}), 'p01');
  assert.equal(cloud.get('users/u1/cover_prompts/p01').thumb, '');
  for (let i = 2; i < 30; i++) await S.savePrompt({...sun, request: '요청 ' + i});
  await assert.rejects(S.savePrompt({...sun, request: '하나 더'}), /30개까지 저장합니다/);
  await S.removePrompt('p05');
  assert.equal(await S.savePrompt({...sun, request: '하나 더'}), 'p05');
  await S.removePrompt('p07');
  await assert.rejects(S.savePrompt({...sun, id: 'p07'}), /이미 지워졌습니다/);
  assert.equal(cloud.size, 29);

  // 계정·백업 파일에는 표지에 쓰고 있는 디자인의 프롬프트만 함께 넣습니다.
  sandbox.FileReader = class { readAsDataURL(blob) { blob.arrayBuffer().then(b => { this.result = 'data:x;base64,' + Buffer.from(b).toString('base64'); this.onload(); }); } };
  const packed = M.newDoc();
  ['use', 'old'].forEach(id => A.store.set(id, {id, name: id, blob: new Blob(['x'])}));
  packed.faces.front.art = {asset: 'use', scope: 'face', zoom: 1, dx: 0, dy: 0};
  packed.made = [{asset: 'old', target: 'front', request: '버린 그림'}, {asset: 'use', target: 'front', preset: 'event', request: '쓰는 그림', title: 'auto', quality: 'standard'}];
  const file = JSON.parse(await (await S.pack(packed)).text());
  assert.deepEqual([file.doc.made.map(m => m.request), file.assets.map(a => a.id)], [['쓰는 그림'], ['use']]);
  console.log('cover studio behavior passed');
})().catch(error => { console.error(error); process.exit(1); });
