// 모든 화면을 실제 Chrome에서 열어 배치·도구·설명서와 PDF 유틸리티·엑셀 명단·이미지 변환의 실제 결과를 확인합니다.
// 로그인 확인 같은 공통 코드는 배포본을 만들 때 들어가므로, 원본이 아니라 배포본을 엽니다.
// 사용: node scripts/run_studio_workspace_smoke.mjs [배포본 폴더]
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const site = path.resolve(root, process.argv[2] || '.firebase-hosting');
assert.ok(fs.existsSync(path.join(site, 'index.html')), '먼저 scripts/inject_boot_guard.py와 scripts/prepare_hosting_dist.py로 배포본을 만들어 주세요.');
const executablePath = process.env.CHROME_BIN || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(x => fs.existsSync(x));
const hosting = JSON.parse(fs.readFileSync(path.join(root, 'firebase.json'), 'utf8')).hosting;
const csp = hosting.headers.flatMap(rule => rule.headers).find(h => h.key === 'Content-Security-Policy').value;
const types = {'.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json'};

// 요청 주소로 경로를 만들지 않고, 미리 모은 파일만 내보냅니다.
const files = new Map();
(function collect(folder, prefix) {
  for (const entry of fs.readdirSync(folder, {withFileTypes: true})) {
    if (/^(\.|node_modules$)/.test(entry.name)) continue;
    if (entry.isDirectory()) collect(path.join(folder, entry.name), `${prefix}${entry.name}/`);
    else files.set(prefix + entry.name, path.join(folder, entry.name));
  }
})(site, '/');
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]).replace(/(.)\/$/, '$1');
  const name = files.get(url) || files.get(`${url === '/' ? '' : url}/index.html`) || files.get(`${url}.html`);
  if (!name) { res.writeHead(404); res.end(); return; }
  res.setHeader('Content-Type', types[path.extname(name)] || 'application/octet-stream');
  res.setHeader('Content-Security-Policy', csp);
  res.end(fs.readFileSync(name));
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;

const firebaseStub = member => `(() => {
  const user = ${member} ? {uid: 'u1', email: 'smoke@example.test', displayName: '시험', emailVerified: true, getIdToken: async () => 'token', getIdTokenResult: async () => ({claims: {}})} : null;
  const docs = {'user_permissions/u1': {status: 'approved'}};
  const auth = {currentUser: user, onAuthStateChanged(cb) { setTimeout(() => cb(user), 0); return () => {}; }, setPersistence: async () => {}, signOut: async () => {}, getRedirectResult: async () => ({})};
  const doc = p => ({id: p.split('/').pop(), collection: n => col(p + '/' + n), get: async () => ({exists: p in docs, data: () => docs[p]}), set: async d => { docs[p] = d; }, update: async () => {}, onSnapshot(...args) { const cb = args.find(arg => typeof arg === 'function'); setTimeout(() => cb?.({exists: p in docs, data: () => docs[p]}), 0); return () => {}; }});
  const col = p => { const list = {forEach() {}, docs: [], size: 0, empty: true}; const q = {doc: id => doc(p + '/' + id), orderBy: () => q, limit: () => q, where: () => q, get: async () => list, onSnapshot(...args) { const cb = args.find(arg => typeof arg === 'function'); setTimeout(() => cb?.(list), 0); return () => {}; }}; return q; };
  const authFactory = () => auth; authFactory.Auth = {Persistence: {LOCAL: 'local', SESSION: 'session'}}; authFactory.GoogleAuthProvider = class { setCustomParameters() {} };
  const store = () => ({collection: col, doc}); store.FieldValue = {serverTimestamp() {}}; store.Timestamp = {now: () => ({toDate: () => new Date()})};
  window.firebase = {apps: [], initializeApp() { this.apps.push(1); return {}; }, app: () => ({options: {}}), auth: authFactory, firestore: store, storage: () => ({ref: () => ({})})};
})();`;

const browser = await chromium.launch({executablePath, headless: true, args: ['--no-sandbox', '--disable-gpu']});
const problems = [];

async function open(url, {width = 1440, member = true} = {}) {
  const context = await browser.newContext({viewport: {width, height: width < 600 ? 844 : 900}, acceptDownloads: true});
  const page = await context.newPage();
  const calls = [];
  page.setDefaultTimeout(20000);
  page.on('pageerror', error => problems.push(`${url} (${width}): ${error.message}`));
  page.on('console', message => { if (message.type() === 'error' && /Content Security Policy/.test(message.text())) problems.push(`${url}: ${message.text().slice(0, 200)}`); });
  page.on('response', response => { if (response.status() === 404 && response.url().startsWith(base)) problems.push(`${url}: 없는 파일 ${response.url().slice(base.length)}`); });
  await context.route('**/firebase-app-compat.js', route => route.fulfill({contentType: 'text/javascript', body: firebaseStub(member)}));
  await context.route(at => at.hostname === 'www.gstatic.com' && /(auth|firestore|storage|functions)-compat/.test(at.pathname), route => route.fulfill({contentType: 'text/javascript', body: ''}));
  await context.route('**/api/**', route => { calls.push(new URL(route.request().url()).pathname); return route.fulfill({status: 503, json: {error: '시험에서는 서버를 쓰지 않습니다.'}}); });
  // 인터넷이 막힌 곳에서는 같은 파일을 담은 폴더로 대신할 수 있습니다.
  if (process.env.PRINT_VENDOR_DIR) await context.route(at => at.hostname === 'cdn.jsdelivr.net', route => {
    const file = path.join(process.env.PRINT_VENDOR_DIR, path.basename(new URL(route.request().url()).pathname));
    if (!fs.existsSync(file)) return route.fulfill({status: 200, contentType: 'text/css', body: ''});
    return route.fulfill({path: file, contentType: file.endsWith('.js') ? 'text/javascript' : 'font/woff', headers: {'access-control-allow-origin': '*'}});
  });
  await page.goto(base + url);
  return {page, calls, close: () => context.close()};
}

// 가로로 넘치는 곳과 12px보다 작은 글자를 찾습니다. 그림 안의 글자는 빼고 봅니다.
async function layout(page, name) {
  const {over, small} = await page.evaluate(() => {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), small = new Set();
    while (walker.nextNode()) {
      const node = walker.currentNode.parentElement;
      if (!walker.currentNode.nodeValue.trim() || node.closest('svg,script,style,noscript,option') || !node.checkVisibility({checkOpacity: true, checkVisibilityCSS: true}) || !node.getClientRects().length) continue;
      if (parseFloat(getComputedStyle(node).fontSize) < 12) small.add(`${node.tagName.toLowerCase()}.${node.className}: ${node.textContent.trim().slice(0, 30)}`);
    }
    return {over: document.documentElement.scrollWidth - innerWidth, small: [...small].slice(0, 5)};
  });
  assert.ok(over <= 0, `${name}: 화면이 가로로 ${over}px 넘칩니다`);
  assert.deepEqual(small, [], `${name}: 12px보다 작은 글자`);
}

const ready = page => page.waitForFunction(() => !document.documentElement.classList.contains('app-booting') && getComputedStyle(document.documentElement).visibility !== 'hidden' && document.body.innerText.trim().length > 40);

async function sitePages(width) {
  await Promise.all(['/', '/login.html', '/approval-waiting.html', '/guide.html', '/terms.html', '/privacy.html'].map(async url => {
    const {page, close} = await open(url, {width, member: url === '/'});
    await ready(page); await page.waitForTimeout(400);
    await layout(page, `${url} (${width})`);
    await close();
  }));
}

async function home() {
  const {page, close} = await open('/');
  await ready(page);
  await page.waitForSelector('#programGrid .card-name');
  const cards = await page.$$eval('#programGrid a', links => links.map(link => ({url: link.getAttribute('href'), name: link.querySelector('.card-name')?.textContent, text: link.querySelector('.card-desc')?.textContent, art: Boolean(link.querySelector('.card-art')), rest: link.querySelector('.card-tags,.card-footer,.card-manual-btn')})));
  assert.deepEqual(cards.map(card => card.name).sort(), ['PDF 소책자·중철 배치', 'PDF 유틸리티', 'PDF N-UP 배치', 'PDF편집', '스마트 인쇄배치', '표지 디자인 제작'].sort());
  for (const card of cards) {
    assert.ok(card.art && card.text && !card.rest, `${card.name}: 카드는 그림·이름·설명만`);
    assert.equal((await page.request.get(new URL(card.url, base + '/').href)).status(), 200, card.url);
  }
  await page.fill('#search', '소책자');
  await page.waitForFunction(() => document.querySelectorAll('#programGrid .card-name').length === 1);
  await page.fill('#search', '');
  await page.waitForFunction(() => document.querySelectorAll('#programGrid .card-name').length === 6);
  // 위쪽에는 빠른 실행만 있고, Ctrl+K로 여닫힙니다.
  await page.waitForSelector('.topbar-right .ps-home-quick-launch');
  assert.equal(await page.$eval('.topbar-right', node => node.children.length), 1);
  await page.keyboard.press('Control+k');
  await page.waitForSelector('#psCommandPalette.open');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('#psCommandPalette.open'));
  await close();
}

async function legal() {
  const {page, close} = await open('/terms.html', {member: false});
  await ready(page);
  const links = page.locator('.ps-legal-toc a');
  await links.first().waitFor();
  assert.equal(await links.count(), await page.locator('main .paper h2').count(), '이용약관 목차');
  await links.last().click();
  assert.ok(await page.evaluate(() => document.querySelector(location.hash)), '목차가 가리키는 제목');
  assert.equal(await page.locator('.ps-legal-print').count(), 1);
  await close();
}

async function login() {
  const {page, close} = await open('/login.html', {member: false});
  await ready(page);
  await page.waitForSelector('.tab[role="tab"][aria-selected="true"]');
  await page.locator('.tab', {hasText: '회원가입'}).click();
  assert.equal(await page.locator('.tab[aria-selected="true"]').innerText(), '회원가입');
  await page.locator('.tab', {hasText: '로그인'}).first().click();
  const input = page.locator('input[type="password"]:visible').first(), id = await input.getAttribute('id');
  await page.locator('.ps-password-toggle:visible').first().click();
  assert.equal(await page.getAttribute(`#${id}`, 'type'), 'text', '비밀번호 보기');
  await close();
  const guest = await open('/pdf-suite/', {member: false});
  await guest.page.waitForURL(/\/login(\.html)?/, {timeout: 20000});
  await guest.close();
}

const PROGRAMS = [
  ['/print-checker/', 3], ['/smart-print-layout/', 6], ['/ai-design-maker/bleed', 3], ['/pdf-editor/', 7],
  ['/pdf-editor/?app=booklet', 6], ['/pdf-editor-advanced/', 8], ['/pdf-suite/', 5]
];

async function program([url, count], width) {
  const {page, close} = await open(url, {width}), name = `${url} (${width})`;
  await ready(page);
  await page.waitForSelector('.ps-rail [data-ps-open]');
  await page.waitForTimeout(700);
  await layout(page, name);
  const tools = await page.$$eval('.ps-rail [data-ps-open]', nodes => nodes.filter(node => node.checkVisibility()).map(node => node.dataset.psOpen));
  assert.equal(tools.length, count, `${name}: 도구 수`);
  for (const id of tools) {
    await page.click(`.ps-rail [data-ps-open="${id}"]`);
    const state = await page.evaluate(id => ({
      pressed: [...document.querySelectorAll('.ps-rail [aria-pressed="true"]')].map(node => node.dataset.psOpen),
      others: [...document.querySelectorAll('.ps-panel [data-ps-tool]')].filter(node => node.dataset.psTool !== id && !node.querySelector('[data-ps-tool]') && node.checkVisibility()).map(node => node.dataset.psTool),
      title: document.querySelector('.ps-panel-head h2').textContent
    }), id);
    assert.deepEqual(state.pressed, [id], `${name}: 눌린 도구`);
    assert.deepEqual(state.others, [], `${name}: ${id}에서 다른 도구 설정이 보임`);
    if (id !== 'all') assert.ok(state.title, `${name}: ${id} 제목`);
    await layout(page, `${name} ${id}`);
  }
  await page.click('#studioHelpBtn');
  await page.waitForFunction(() => document.getElementById('programManualLayer')?.checkVisibility() && document.getElementById('programManualLayerTitle').textContent.trim() && document.getElementById('programManualLayer').innerText.length > 300);
  await layout(page, `${name} 설명서`);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.getElementById('programManualLayer')?.checkVisibility());
  await close();
}

// PDF 유틸리티: 합치기·골라 저장·이미지 변환은 서버를 부르지 않고 이 컴퓨터에서 끝나야 합니다.
async function pdfTools() {
  const {page, calls, close} = await open('/pdf-suite/?tool=merge');
  await ready(page);
  await page.waitForSelector('div[data-tool="merge"] .pt-file', {state: 'attached'});
  const make = await page.evaluate(async () => {
    await new Promise((resolve, reject) => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js'; s.onload = resolve; s.onerror = reject; document.head.append(s); });
    const base64 = bytes => btoa(Array.from(bytes, b => String.fromCharCode(b)).join(''));
    const pdf = async widths => { const doc = await PDFLib.PDFDocument.create(); for (const width of widths) doc.addPage([width, 300]); return base64(await doc.save()); };
    const canvas = document.createElement('canvas'); canvas.width = 300; canvas.height = 200;
    canvas.getContext('2d').fillRect(20, 20, 200, 100);
    const paint = await PDFLib.PDFDocument.create();
    for (const [index, color] of [[0, 0, 0], [0.9, 0.1, 0.1], null, [0.5, 0.5, 0.5], [0.89, 0.94, 0.86]].entries()) { const sheet = paint.addPage([301 + index, 300]); if (color) sheet.drawRectangle({x: 40, y: 40, width: 120, height: 60, color: PDFLib.rgb(...color)}); }
    return {color: base64(await paint.save()), a: await pdf([101, 102]), b: await pdf([201, 202, 203, 204]), webp: canvas.toDataURL('image/webp').split(',')[1]};
  });
  const file = (name, mimeType, data) => ({name, mimeType, buffer: Buffer.from(data, 'base64')});
  const a = file('가.pdf', 'application/pdf', make.a), b = file('나.pdf', 'application/pdf', make.b);
  const read = (data, value) => page.evaluate(async ([data, value]) => (await PDFLib.PDFDocument.load(data)).getPages().map(p => value === 'angle' ? p.getRotation().angle : Math.round(p.getWidth())), [data.toString('base64'), value]);
  const widths = data => read(data, 'width');
  const run = async (id, prepare) => {
    await page.evaluate(id => window.PdfSuite.open(id), id);
    const card = page.locator(`div[data-tool="${id}"]`);
    await prepare(card);
    const [download] = await Promise.all([page.waitForEvent('download'), card.locator('.pt-run').click()]);
    return fs.readFileSync(await download.path());
  };

  const merged = await run('merge', async card => {
    await card.locator('.pt-file').setInputFiles([a, b]);
    await card.locator('.pt-files li').nth(1).dragTo(card.locator('.pt-files li').nth(0));
    assert.match(await card.locator('.pt-files li').first().innerText(), /나\.pdf/, '끌어서 순서 바꾸기');
  });
  assert.deepEqual(await widths(merged), [201, 202, 203, 204, 101, 102], '합친 순서');
  const picked = await run('extract', async card => {
    await card.locator('.pt-file').setInputFiles([b]);
    await card.locator('[data-opt="pages"]').fill('1-2, 4');
  });
  assert.deepEqual(await widths(picked), [201, 202, 204], '골라낸 쪽');
  const reversed = await run('reverse', card => card.locator('.pt-file').setInputFiles([b]));
  assert.deepEqual(await widths(reversed), [204, 203, 202, 201], '거꾸로');
  const turned = await run('rotate', card => card.locator('.pt-file').setInputFiles([a]));
  assert.deepEqual(await read(turned, 'angle'), [90, 90], '모두 돌리기');
  const tidy = await run('organize', async card => {
    await card.locator('.pt-file').setInputFiles([b]);
    await card.locator('.pt-pages li').nth(3).waitFor();
    await card.locator('.pt-pages li').nth(0).locator('[data-act="right"]').click();
    await card.locator('.pt-pages li').nth(2).locator('[data-act="drop"]').click();
    await card.locator('.pt-pages li').nth(3).locator('[data-act="turn"]').click();
  });
  assert.deepEqual(await widths(tidy), [202, 201, 204], '보며 정리한 순서');
  assert.deepEqual(await read(tidy, 'angle'), [0, 0, 90], '보며 정리한 방향');
  const photo = await run('image-to-pdf', card => card.locator('.pt-file').setInputFiles([file('사진.webp', 'image/webp', make.webp)]));
  assert.equal((await widths(photo)).length, 1, 'WebP를 PDF로');
  // 컬러·흑백 쪽 나누기: 검정·빨강·빈 쪽·회색·옅은 연두 다섯 쪽을 단면과 양면으로 나눕니다.
  await page.evaluate(() => window.PdfSuite.open('color-pages'));
  const tones = page.locator('div[data-tool="color-pages"]');
  await tones.locator('.pt-file').setInputFiles([file('색.pdf', 'application/pdf', make.color)]);
  await tones.locator('.pt-run').click();
  await tones.locator('.pt-color').waitFor();
  const listed = () => tones.locator('[data-list]').allInnerTexts();
  const keep = async kind => { const [download] = await Promise.all([page.waitForEvent('download'), tones.locator(`[data-save="${kind}"]`).click()]); return widths(fs.readFileSync(await download.path())); };
  assert.deepEqual(await listed(), ['2, 5쪽', '1, 3~4쪽'], '단면으로 나누기');
  assert.deepEqual(await keep('mono'), [301, 303, 304], '흑백만 저장');
  await tones.locator('[data-opt="sides"]').selectOption('2');
  assert.deepEqual(await listed(), ['1~2, 5쪽', '3~4쪽'], '양면으로 나누기');
  assert.deepEqual(await keep('color'), [301, 302, 305], '컬러가 있는 장만 저장');
  await tones.locator('.pt-color-pages li').nth(4).locator('button').click();
  assert.deepEqual(await listed(), ['1~2쪽', '3~5쪽'], '눌러서 바꾸기');
  await tones.locator('[data-opt="colorPrice"]').fill('500');
  await tones.locator('[data-opt="monoPrice"]').fill('50');
  await tones.locator('[data-opt="copies"]').fill('10');
  assert.equal(await tones.locator('[data-price] dd').innerText(), '1부 1,150원, 10부 11,500원', '견적');
  await layout(page, '컬러·흑백 쪽 나누기');
  assert.deepEqual(calls.filter(call => /pdf-utility|preflight/.test(call)), [], '서버를 부르지 않음');

  // 잘못 적은 쪽 번호는 바로 알려 줍니다.
  await page.evaluate(() => window.PdfSuite.open('extract'));
  await page.fill('div[data-tool="extract"] [data-opt="pages"]', '9');
  await page.click('div[data-tool="extract"] .pt-run');
  await page.waitForSelector('div[data-tool="extract"] .pt-status.error');
  // 모든 도구가 열리고, 전에 쓰던 카드는 남아 있습니다.
  const ids = await page.$$eval('#suiteTools [data-pdf-tool]', nodes => nodes.map(node => node.dataset.pdfTool));
  assert.equal(ids.length, 20);
  for (const id of ids) {
    await page.evaluate(id => window.PdfSuite.open(id), id);
    assert.deepEqual(await page.$$eval('#suiteStage > [data-tool]', nodes => nodes.filter(node => node.checkVisibility()).map(node => node.dataset.tool)), [id]);
    assert.ok(await page.isDisabled(`div[data-tool="${id}"] .pt-run`) || /merge|extract|image-to-pdf|reverse|rotate|organize|color-pages/.test(id), `${id}: 파일 없이 시작할 수 없음`);
  }
  assert.ok(await page.$('div[data-tool="ocr"] option[value="kor+eng"]'), '한국어·영어 글자 읽기');
  await layout(page, 'PDF 유틸리티 도구');
  await close();
}

// 인터넷에서 받는 엑셀·PDF 라이브러리: 적어 둔 파일 지문이 맞아야 열리고, 결과도 맞아야 합니다.
async function sheetsAndImages() {
  const {page, close} = await open('/smart-print-layout/');
  await ready(page);
  await page.waitForFunction(() => window.PrintSpecialistUi && window.SmartPrintLayoutImageInput);
  const made = await page.evaluate(async () => {
    await PrintSpecialistUi.library('xlsx');
    const sheet = XLSX.utils.aoa_to_sheet([['이름', '생년월일', '번호', '주소'], ['홍길동', {t: 'n', v: 32933, z: 'yyyy-mm-dd'}, 1234567890123, ''], ['김철수', {t: 'n', v: 46380, z: 'yyyy-mm-dd'}, '0012', 'https://example.test/2']]);
    const book = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(book, sheet, '명단');
    const rows = await PrintSpecialistUi.readSheet(new File([XLSX.write(book, {type: 'array', bookType: 'xlsx'})], '명단.xlsx'));
    const canvas = document.createElement('canvas'); canvas.width = 1063; canvas.height = 591; canvas.getContext('2d').fillRect(40, 40, 400, 300);
    return {rows, xlsx: XLSX.write(book, {type: 'base64', bookType: 'xlsx'}), png: canvas.toDataURL('image/png').split(',')[1]};
  });
  assert.deepEqual(made.rows, [['이름', '생년월일', '번호', '주소'], ['홍길동', '1990-03-01', '1234567890123', ''], ['김철수', '2026-12-24', '0012', 'https://example.test/2']], '엑셀 명단 글자');
  await page.evaluate(() => PrintSpecialistUi.open('variable'));
  await page.setInputFiles('#pvFile', {name: '명단.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from(made.xlsx, 'base64')});
  await page.waitForFunction(() => /2명 불러왔습니다/.test(document.querySelector('#psBody .ps-status')?.textContent));
  await page.selectOption('#pvSub', '1');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#pvRun')]);
  assert.equal(fs.readFileSync(await download.path()).subarray(0, 5).toString(), '%PDF-', '명단 PDF');
  await page.evaluate(() => PrintSpecialistUi.close());
  await page.setInputFiles('#fileInput', {name: '명함.png', mimeType: 'image/png', buffer: Buffer.from(made.png, 'base64')});
  await page.waitForFunction(() => window.SmartPrintLayout.state.items.length === 1 && window.SmartPrintLayout.state.plan);
  const placed = await page.evaluate(() => { const [item] = SmartPrintLayout.state.items; return {type: item.file.type, size: [item.widthMm, item.heightMm].map(Math.round), pdf: jspdf.jsPDF.version}; });
  assert.deepEqual(placed, {type: 'application/pdf', size: [90, 50], pdf: '4.2.1'}, '이미지를 300dpi PDF로');
  await close();
  const editor = await open('/pdf-editor/');
  await ready(editor.page);
  assert.equal(await editor.page.evaluate(() => jspdf.jsPDF.version), '4.2.1', 'PDF 배치의 PDF 라이브러리');
  await editor.close();
}

const jobs = [['사이트 화면 1440', () => sitePages(1440)], ['사이트 화면 390', () => sitePages(390)], ['홈', home], ['로그인', login], ['이용약관', legal], ['PDF 유틸리티 처리', pdfTools], ['엑셀 명단과 이미지', sheetsAndImages],
  ...PROGRAMS.flatMap(item => [1440, 390].map(width => [`${item[0]} ${width}`, () => program(item, width)]))];
const failed = [];
await Promise.all(Array.from({length: 4}, async () => {
  while (jobs.length) {
    const [name, job] = jobs.shift();
    try { await job(); console.log(`통과 ${name}`); } catch (error) { failed.push(name); console.error(`실패 ${name}\n  ${String(error.message).split('\n').slice(0, 12).join('\n  ')}`); }
  }
}));
await browser.close(); server.close();
for (const problem of new Set(problems)) console.error(`화면 오류 ${problem}`);
if (failed.length || problems.length) process.exit(1);
console.log('모든 화면과 PDF 유틸리티 확인을 마쳤습니다.');
