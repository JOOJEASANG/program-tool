import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// js/api.js가 완성 PDF를 전달하는 공통 통로다. PDF 유틸리티의 모든 도구가 이 함수를 쓴다.
function load(extra = {}) {
  const source = fs.readFileSync(new URL('../js/api.js', import.meta.url), 'utf8');
  const cut = (from, to) => source.slice(source.indexOf(from), source.indexOf(to));
  const context = { URL, console, fetch: () => { throw Error('cross-origin fetch must not be called'); }, ...extra };
  context.window = context;
  vm.createContext(context);
  vm.runInContext(cut('async function _ensureStorage', 'function _delayWithSignal') + cut('async function _readPdfDelivery', 'function _preparePdfSettings'), context);
  return context;
}

const stored = url => new Response(JSON.stringify({ delivery: 'storage', download_url: url, filename: 'output.pdf' }), { headers: { 'content-type': 'application/json' } });

test('큰 결과는 브라우저가 바로 내려받을 주소로 전달한다', async () => {
  const { _readPdfDelivery: read } = load();
  const result = await read(stored('https://storage.googleapis.com/bucket/result.pdf'), { browserDownload: true });
  assert.equal(result.download_url, 'https://storage.googleapis.com/bucket/result.pdf');
  for (const bad of ['https://example.com/result.pdf', 'http://storage.googleapis.com/a.pdf', 'https://storage.googleapis.com.evil.example/a.pdf', 'https://user:pw@storage.googleapis.com/a.pdf']) {
    await assert.rejects(() => read(stored(bad), { browserDownload: true }), /안전하지 않은/);
  }
  await assert.rejects(() => read(new Response(new Blob([]), { headers: { 'content-type': 'application/pdf' } })), /비어 있습니다/);
});

test('저장소 SDK는 처음 쓸 때 한 번만 불러온다', async () => {
  let loads = 0;
  const bucket = { ref: () => ({}) };
  const context = load({ firebase: {}, _loadScriptOnce: async (id, src) => { loads += 1; assert.match(src, /firebase-storage-compat\.js$/); context.firebase.storage = () => bucket; } });
  assert.equal(await context._ensureStorage(), bucket);
  assert.equal(await context._ensureStorage(), bucket);
  assert.equal(loads, 1);
});
