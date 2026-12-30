// 표지 디자인 제작을 실제 Chrome에서 조작하고, 저장된 PDF를 PyMuPDF로 검사합니다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'browser-smoke-artifacts'); fs.mkdirSync(out, {recursive: true});
const executablePath = process.env.CHROME_BIN || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(x => fs.existsSync(x));
const headers = JSON.parse(fs.readFileSync(path.join(root, 'firebase.json'), 'utf8')).hosting.headers.flatMap(rule => rule.headers);
const csp = headers.find(h => h.key === 'Content-Security-Policy').value;
const types = {'.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json'};
// 요청 주소로 경로를 만들지 않고, 저장소 파일 목록에 있는 것만 내보냅니다.
const files = new Map(execFileSync('git', ['ls-files', '-coz', '--exclude-standard'], {cwd: root, encoding: 'utf8', maxBuffer: 1 << 26})
  .split('\0').filter(Boolean).map(name => ['/' + name, path.join(root, name)]));
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]), name = files.get(url.endsWith('/') ? url + 'index.html' : url);
  if (!name) { res.writeHead(404); res.end(); return; }
  res.setHeader('Content-Type', types[path.extname(name)] || 'application/octet-stream');
  res.setHeader('Content-Security-Policy', csp);
  res.end(fs.readFileSync(name));
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));

const firebaseStub = `(() => {
  const user = {uid: 'u1', email: 'smoke@example.test', displayName: '시험', getIdToken: async () => 'token', getIdTokenResult: async () => ({claims: {}})};
  const docs = {'user_permissions/u1': {status: 'approved'}};
  const auth = {currentUser: user, onAuthStateChanged(cb) { setTimeout(() => cb(user), 0); return () => {}; }, setPersistence: async () => {}, signOut: async () => {}};
  const doc = p => ({id: p.split('/').pop(), collection: n => col(p + '/' + n), get: async () => ({exists: p in docs, data: () => docs[p]}), set: async d => { docs[p] = d; }, delete: async () => { delete docs[p]; }, onSnapshot: () => () => {}});
  const col = p => { const q = {doc: id => doc(p + '/' + id), orderBy: () => q, limit: () => q, where: () => q, get: async () => { const rows = Object.keys(docs).filter(k => k.startsWith(p + '/')).map(k => ({data: () => docs[k]})); return {forEach: f => rows.forEach(f), docs: rows, size: rows.length, empty: !rows.length}; }}; return q; };
  const authFactory = () => auth; authFactory.Auth = {Persistence: {LOCAL: 'local'}}; authFactory.GoogleAuthProvider = class { setCustomParameters() {} };
  const store = () => ({collection: col, doc}); store.FieldValue = {serverTimestamp() {}}; store.Timestamp = {now: () => ({toDate: () => new Date()})};
  window.firebase = {apps: [], initializeApp() { this.apps.push(1); return {}; }, app: () => ({options: {}}), auth: authFactory, firestore: store, storage: () => ({ref: () => ({})})};
})();`;

let browser;
try {
  browser = await chromium.launch({executablePath, headless: true, args: ['--no-sandbox', '--disable-gpu']});
  const context = await browser.newContext({viewport: {width: 1440, height: 900}, acceptDownloads: true});
  const page = await context.newPage(), problems = [], requests = [];
  page.setDefaultTimeout(20000);
  page.on('pageerror', error => problems.push(error.message));
  page.on('console', message => { if (message.type() === 'error') problems.push(message.text()); });
  await context.route('**/firebase-app-compat.js', route => route.fulfill({contentType: 'text/javascript', body: firebaseStub}));
  await context.route(url => url.hostname === 'www.gstatic.com' && /(auth|firestore|storage)-compat/.test(url.pathname), route => route.fulfill({contentType: 'text/javascript', body: ''}));
  // 인터넷이 막힌 곳에서는 같은 파일을 담은 폴더로 대신할 수 있습니다.
  if (process.env.PRINT_VENDOR_DIR) await context.route(url => url.hostname === 'cdn.jsdelivr.net', route => {
    const file = path.join(process.env.PRINT_VENDOR_DIR, path.basename(new URL(route.request().url()).pathname));
    if (!fs.existsSync(file)) return route.fulfill({status: 200, contentType: 'text/css', body: ''});
    return route.fulfill({path: file, contentType: file.endsWith('.js') ? 'text/javascript' : 'font/woff', headers: {'access-control-allow-origin': '*'}});
  });
  let art = '';
  await page.route('**/api/preflight/ai-design-maker/cover-background', route => {
    requests.push(route.request().postDataJSON());
    return route.fulfill({json: {image_base64: art, mime_type: 'image/png'}});
  });

  await page.goto(`http://127.0.0.1:${server.address().port}/ai-design-maker/`);
  await page.waitForSelector('#studio:not([hidden])');
  art = await page.evaluate(() => {
    const canvas = document.createElement('canvas'), pen = canvas.getContext('2d');
    canvas.width = 800; canvas.height = 1120;
    pen.fillStyle = '#20405c'; pen.fillRect(0, 0, 800, 1120); pen.fillStyle = '#e0a030'; pen.fillRect(0, 0, 400, 560);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  const doc = () => page.evaluate(() => structuredClone(window.CoverStudio.app.doc));
  const tool = name => page.click(`[data-tool="${name}"]`);

  // 고르는 창: 목록을 끝까지 내려도 제목부터 검색까지는 제자리에 보이고, 검색하면 목록이 처음부터 나옵니다.
  const pinned = async (dialog, scroller, search) => {
    const at = () => page.locator(search).boundingBox(), before = await at(), box = await page.locator(dialog).boundingBox();
    await page.locator(scroller).hover();
    await page.mouse.wheel(0, 1200);
    await page.waitForFunction(id => document.querySelector(id).scrollTop > 300, scroller);
    assert.deepEqual(await at(), before, search + ' 고정');
    assert.ok(before.y >= box.y && before.y + before.height < box.y + box.height, search + ' 창 안');
    assert.equal(await page.locator(dialog).evaluate(d => d.scrollTop), 0);
    assert.ok((await page.locator(scroller).boundingBox()).height > box.height * .4, scroller + ' 목록 높이');
    await page.fill(search, '교회');
    assert.equal(await page.locator(scroller).evaluate(d => d.scrollTop), 0);
    assert.deepEqual(await at(), before, search + ' 검색 뒤에도 고정');
    await page.fill(search, '');
  };

  // 문구를 놓고, 끌어 옮기고, 되돌립니다.
  await tool('text');
  await page.click('#textAdd button[value="title"]');
  await page.fill('#textValue', '연차 보고서');
  await page.locator('#textValue').blur();
  await page.waitForFunction(() => document.querySelector('.cs-item path')?.getAttribute('d')?.length > 200);
  const before = (await doc()).items[0], box = await page.locator('.cs-box').boundingBox();
  assert.equal(before.face, 'front');
  await page.mouse.move(box.x + 30, box.y + 20); await page.mouse.down();
  await page.mouse.move(box.x + 30, box.y + 160, {steps: 6}); await page.mouse.up();
  assert.ok((await doc()).items[0].y > before.y + 30, '끌어서 이동');
  await page.keyboard.press('Control+z');
  assert.ok(Math.abs((await doc()).items[0].y - before.y) < .01, '되돌리기');

  // 책등 문구
  await tool('text');
  await page.click('#textAdd button[value="spine"]');
  await page.fill('#textValue', '연차 보고서');
  await page.locator('#textValue').blur();

  // 앞표지만 AI로 채우면 뒷표지는 그대로입니다.
  await page.evaluate(() => { window.CoverStudio.app.doc.faces.back.color = '#ddeedd'; });
  await tool('ai');
  await page.fill('#aiRequest', '산 능선');
  await page.click('#aiGenerate');
  await page.waitForFunction(() => window.CoverStudio.app.doc.faces.front.art);
  let now = await doc();
  assert.equal(now.faces.back.art, null); assert.equal(now.faces.back.color, '#ddeedd');
  assert.equal(requests.length, 1); assert.equal(requests[0].cover_mode, 'front');
  assert.equal(now.faces.spine.color, '#ffffff', '앞표지만 만들면 책등 유지');

  // 잘 나온 디자인의 프롬프트를 저장하고, 다른 요청으로 바꾼 뒤 다시 불러옵니다.
  await page.click('.cs-made-more:not(.cs-made-delete)');
  await page.waitForSelector('#promptThumb:not([hidden])');
  await page.waitForFunction(() => document.getElementById('promptNote').textContent.includes('아직 저장한 프롬프트가 없습니다'));
  await page.fill('#promptName', '아침 산');
  await page.click('#promptSave');
  await page.waitForSelector('#promptList .cs-prompt');
  assert.match(await page.getAttribute('#promptList img', 'src'), /^data:image\/jpeg;base64,/, '작은 그림도 저장');
  await page.click('#promptClose');
  await page.fill('#aiRequest', '');
  await page.click('#aiPresets button[value="event"]');
  await page.click('[data-ai="target"] button[value="back"]');
  await page.click('#promptOpen');
  await page.locator('#promptList button', {hasText: '불러오기'}).click();
  now = await doc();
  assert.deepEqual([now.ai.request, now.ai.preset, now.ai.target], ['산 능선', 'report', 'back'], '프롬프트만 바뀌고 채울 면은 그대로');
  assert.equal(await page.inputValue('#aiRequest'), '산 능선');
  assert.equal(await page.locator('#promptDialog').evaluate(node => node.open), false);
  assert.equal(requests.length, 1, '불러오기만으로는 AI를 부르지 않음');

  // 면마다 보기
  for (const face of ['back', 'spine', 'front']) {
    await page.click(`#viewTabs button[value="${face}"]`);
    assert.equal(await page.evaluate(() => window.CoverStudio.app.view), face);
  }
  await page.click('#viewTabs button[value="spread"]');

  // 자동 저장 뒤 새로고침
  await page.waitForFunction(() => document.getElementById('saveState').textContent.includes('자동 저장됨'));
  now = await doc();
  await page.reload();
  await page.waitForFunction(() => window.CoverStudio?.app?.doc.items.length === 2);
  assert.deepEqual((await doc()).faces, now.faces, '새로고침 뒤 복원');

  // 현재 적용된 디자인을 삭제해도 배경은 유지되며 자동 저장과 새로고침에 반영됩니다.
  await tool('ai');
  const retained = (await doc()).faces.front.art;
  const initialMade = (await doc()).made.length;
  page.once('dialog', dialog => dialog.dismiss());
  await page.click('.cs-made-delete');
  assert.equal((await doc()).made.length, initialMade);
  page.once('dialog', dialog => dialog.accept());
  await page.click('.cs-made-delete');
  assert.equal((await doc()).made.length, initialMade - 1);
  assert.deepEqual((await doc()).faces.front.art, retained);
  await page.waitForFunction(() => document.getElementById('saveState').textContent.includes('자동 저장됨'));
  await page.reload();
  await page.waitForFunction(() => window.CoverStudio?.app?.doc.items.length === 2);
  assert.equal((await doc()).made.length, initialMade - 1);
  assert.deepEqual((await doc()).faces.front.art, retained);

  // PDF
  await page.click('#exportBtn');
  const files = [];
  for (const [layout, marks] of [['spread', false], ['faces', true]]) {
    await page.check(`input[name="layout"][value="${layout}"]`);
    await page.setChecked('#markOn', marks);
    const waiting = page.waitForEvent('download', {timeout: 60000});
    await page.click('#exportPdf');
    const file = path.join(out, `cover-${layout}.pdf`);
    await (await waiting).saveAs(file);
    files.push(file);
    await page.waitForFunction(() => !document.getElementById('exportPdf').disabled);
  }
  await page.screenshot({path: path.join(out, 'cover-studio.png')});
  await page.click('#exportClose');

  // 디자인을 골라 제목과 색만 바꿔 만듭니다. AI가 앞뒤 경계에 엉뚱한 띠를 그려도 책등은 규격 폭 그대로입니다.
  await page.evaluate(() => { window.CoverStudio.app.doc.items = []; });
  await tool('ai');
  await page.click('#designOpen');
  assert.ok(await page.locator('.cs-design').count() >= 20);
  assert.ok((await page.locator('#designDialog').boundingBox()).width >= 1300);
  await page.screenshot({path: path.join(out, 'cover-wide-gallery.png')});
  await pinned('#designDialog', '#designScroll', '#designSearch');
  // 하나를 골랐다가 돌아오면 보던 자리가 그대로입니다.
  await page.locator('#designScroll').evaluate(d => { d.scrollTop = 900; });
  await page.locator('.cs-design').nth(20).click();
  await page.click('#designBack');
  assert.ok(await page.locator('#designScroll').evaluate(d => d.scrollTop) >= 300);
  await page.click('#designTarget button[value="spread"]');
  await page.click('#designGroups button[value="report"]');
  await page.click('.cs-design[value="rp-window"]');
  await page.fill('#designName', '2027 연차보고서');
  await page.fill('#designOrg', '푸른문화재단');
  await page.locator('#designMain').fill('#205080');
  const request = await page.inputValue('#designRequest');
  assert.ok(request.includes('둥근 큰 세로 창') && request.includes('#205080') && !request.includes('#3b6ea5'), request);
  await page.waitForFunction(() => document.querySelector('#designPreview path[fill="#111827"]'));
  await page.screenshot({path: path.join(out, 'cover-studio-design.png')});
  art = await page.evaluate(() => {
    const canvas = document.createElement('canvas'), pen = canvas.getContext('2d'), k = 4, half = 218 * k;
    canvas.width = half * 2; canvas.height = 303 * k;
    pen.fillStyle = '#ddeedd'; pen.fillRect(0, 0, half, canvas.height); pen.fillStyle = '#f0e0c0'; pen.fillRect(half, 0, half, canvas.height);
    pen.fillStyle = '#235282'; pen.fillRect(0, 200 * k, half * 2, 103 * k);
    pen.fillStyle = '#ff0000'; pen.fillRect(half - 4 * k, 0, 8 * k, canvas.height);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await page.click('#designMake');
  await page.waitForFunction(() => window.CoverStudio.app.doc.faces.front.art?.scope === 'pair');
  now = await doc();
  assert.deepEqual([requests.length, requests[1].cover_mode, requests[1].spine_mm, requests[1].inner_bleed_mm], [2, 'front_back', 0, 5]);
  assert.deepEqual([now.faces.spine.art, now.faces.spine.color, now.items.map(i => i.role).join()], [null, '#235282', 'title,org,spineTitle,spineOrg'], '책등은 그림에서 가장 가까운 색');
  await page.click('#exportBtn');
  await page.check('input[name="layout"][value="spread"]'); await page.setChecked('#markOn', false);
  const last = page.waitForEvent('download', {timeout: 60000});
  await page.click('#exportPdf');
  files.push(path.join(out, 'cover-design.pdf'));
  await (await last).saveAs(files[2]);
  // 추천 프롬프트: 검색, 상세 확인, 적용. 현재 면/화질/배경을 유지하고 AI를 호출하지 않습니다.
  await page.waitForFunction(() => !document.getElementById('exportPdf').disabled);
  await page.click('#exportClose');
  await tool('ai');
  await page.fill('#aiRequest', '');
  await page.click('[data-ai="target"] button[value="front"]');
  await page.click('[data-ai="quality"] button[value="high"]');
  await page.click('#recommendOpen');
  assert.equal(await page.locator('#recommendList .cs-recommend-card').count(), 72);
  assert.ok((await page.locator('#recommendDialog').boundingBox()).width >= 1300);
  await page.screenshot({path: path.join(out, 'cover-wide-prompts.png')});
  await pinned('#recommendDialog', '#recommendScroll', '#recommendSearch');
  await page.click('#recommendGroups button[value="church"]');
  assert.equal(await page.locator('#recommendList .cs-recommend-card').count(), 6);
  await page.fill('#recommendSearch', '정기총회');
  assert.equal(await page.locator('#recommendList .cs-recommend-card').count(), 1);
  await page.click('#recommendList .cs-recommend-card');
  await page.waitForSelector('#recommendDetail:not([hidden])');
  assert.match(await page.textContent('#recommendText'), /앞표지:.*백색/);
  await page.click('#recommendTarget button[value="back"]');
  assert.match(await page.textContent('#recommendText'), /뒷표지:/);
  assert.doesNotMatch(await page.textContent('#recommendText'), /앞표지:/);
  await page.click('#recommendTarget button[value="front"]');
  await page.screenshot({path: path.join(out, 'cover-prompt-recommend.png')});
  const previousFaces = (await doc()).faces;
  await page.click('#recommendUse');
  assert.deepEqual([(await doc()).ai.target,(await doc()).ai.quality,(await doc()).ai.preset],['front','high','church']);
  assert.deepEqual((await doc()).faces, previousFaces);
  assert.equal(requests.length, 2);
  assert.match(await page.inputValue('#aiRequest'), /정기|백색/);

  // 벡터 디자인: 프롬프트를 직접 바꾸면 벡터 대신 AI를 안내하고, 초기 문장으로 돌아오면 다시 적용할 수 있습니다.
  await page.click('#designOpen');
  await page.click('#designTarget button[value="spread"]');
  await page.fill('#designSearch', '기본간호학');
  await page.click('.cs-design[value="md-pulse"]');
  await page.waitForSelector('#designVector:not([hidden])');
  await page.locator('.cs-design-prompt summary').click();
  await page.fill('#designRequest', '새로운 사진');
  assert.equal(await page.locator('#designVector').isVisible(), false);
  await page.click('#designReset');
  await page.waitForSelector('#designVector:not([hidden])');
  await page.click('#designVector');
  await page.waitForFunction(() => !document.getElementById('designDialog').open && window.CoverStudio.app.doc.faces.front.art?.scope === 'face', null, {timeout:60000});
  assert.equal(requests.length, 2, '벡터 적용은 AI 사용 횟수 차감 없음');
  assert.equal(await page.evaluate(() => window.CoverStudio.assets.get(window.CoverStudio.app.doc.faces.front.art.asset).kind), 'pdf');
  await page.click('#exportBtn');
  await page.check('input[name="layout"][value="spread"]'); await page.setChecked('#markOn', false);
  const vectorDownload = page.waitForEvent('download', {timeout:60000});
  await page.click('#exportPdf');
  const vectorPath = path.join(out, 'cover-vector.pdf');
  await (await vectorDownload).saveAs(vectorPath);
  await page.waitForFunction(() => !document.getElementById('exportPdf').disabled);
  const pngDownload = page.waitForEvent('download', {timeout:60000});
  await page.click('#exportPng');
  const pngPath = path.join(out, 'cover-300dpi.png');
  await (await pngDownload).saveAs(pngPath);
  await page.waitForFunction(() => !document.getElementById('exportPng').disabled);
  execFileSync(process.env.PYTHON || 'python', [path.join(root, 'scripts/verify_cover_studio_smoke.py'), ...files, vectorPath, pngPath], {stdio:'inherit'});
  await page.click('#exportClose');
  // 서로 다른 디자인을 앞/뒤에 독립 적용합니다.
  await tool('ai');
  const beforeFront = await doc();
  await page.click('#designOpen');
  await page.click('#designTarget button[value="front"]');
  assert.equal(await page.locator('.cs-design').count(), 96);
  assert.ok(await page.$$eval('#designList .cs-design', cards => cards.every(card => card.querySelectorAll('svg path, svg rect, svg circle').length > 4)));
  await page.click('#designGroups button[value="editorial"]');
  await page.click('.cs-design[value="ed-paper"]');
  await page.screenshot({path:path.join(out,'cover-editorial-preview.png')});
  await page.click('#designVector');
  await page.waitForFunction(() => !document.getElementById('designDialog').open);
  let split = await doc();
  assert.deepEqual(split.faces.back, beforeFront.faces.back);
  assert.deepEqual(split.faces.spine, beforeFront.faces.spine);
  assert.notEqual(split.faces.front.art.asset, beforeFront.faces.front.art.asset);
  assert.deepEqual(split.items.filter(i=>i.face==='spine'), beforeFront.items.filter(i=>i.face==='spine'));
  await page.click('#designOpen');
  await page.click('#designTarget button[value="back"]');
  await page.click('.cs-design[value="ar-arches"]');
  await page.click('#designVector');
  await page.waitForFunction(() => !document.getElementById('designDialog').open);
  const back = await doc();
  assert.deepEqual(back.faces.front,split.faces.front);
  assert.deepEqual(back.faces.spine,split.faces.spine);
  assert.notEqual(back.faces.back.art.asset,split.faces.back.art.asset);
  // 책등은 AI 호출 없이, 정확한 폭으로 적용하고 두 표지를 그대로 유지합니다.
  await page.click('[data-ai="target"] button[value="spine"]');
  await page.click('#aiGenerate');
  await page.click('.cs-design[value="bz-city"]');
  assert.equal(await page.locator('#designMake').isVisible(),false);
  await page.fill('#designMain','#364557');
  await page.click('#designVector');
  await page.waitForFunction(() => !document.getElementById('designDialog').open);
  const spineOnly = await doc();
  assert.deepEqual(spineOnly.faces.front,back.faces.front);
  assert.deepEqual(spineOnly.faces.back,back.faces.back);
  assert.equal(spineOnly.faces.spine.color,'#364557');
  assert.equal(spineOnly.faces.spine.auto,false);
  assert.equal(requests.length,2);
  await page.click('#exportBtn');
  const separate = [];
  for (const layout of ['front','back','spine']) {
    await page.check(`input[name="layout"][value="${layout}"]`);
    const waiting=page.waitForEvent('download',{timeout:60000});
    await page.click('#exportPdf');
    const file=path.join(out,`premium-${layout}.pdf`); await (await waiting).saveAs(file);
    separate.push(file);
    await page.waitForFunction(()=>!document.getElementById('exportPdf').disabled);
  }
  execFileSync(process.env.PYTHON || 'python',['-c', 'import fitz,sys; from pathlib import Path; paths=sys.argv[1:]; widths=[210,210,10]; docs=[fitz.open(p) for p in paths]; assert all(len(d)==1 and abs(d[0].trimbox.width/72*25.4-w)<.05 and not d[0].get_images() for d,w in zip(docs,widths)); assert all(any(item[0]=="c" for g in d[0].get_drawings() for item in g["items"]) for d in docs[:2])',...separate],{stdio:'inherit'});
  await page.click('#exportClose');
  await page.setViewportSize({width:390,height:844});
  await page.click('#designOpen');
  assert.ok((await page.locator('#designDialog').boundingBox()).width <= 390);
  assert.ok(await page.locator('#designDialog').evaluate(d=>d.scrollWidth<=d.clientWidth+2));
  await pinned('#designDialog', '#designScroll', '#designSearch');
  await page.screenshot({path: path.join(out, 'cover-phone-gallery.png')});
  await page.click('#designClose');
  await page.click('[data-ai="target"] button[value="spread"]');
  await page.click('#recommendOpen');
  assert.ok(await page.locator('#recommendDialog').evaluate(d=>d.scrollWidth<=d.clientWidth+2));
  await pinned('#recommendDialog', '#recommendScroll', '#recommendSearch');
  await page.screenshot({path: path.join(out, 'cover-phone-prompts.png')});
  await page.click('#recommendClose');
  assert.deepEqual(problems, []);
  console.log('PASS: 표지 디자인 제작 브라우저 시험');
} finally {
  if (browser) await browser.close();
  await new Promise(resolve => server.close(resolve));
}
