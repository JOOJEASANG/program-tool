// PDF 유틸리티의 서버 전송을 실제로 돌려 본다: 크기에 따른 경로, 임시 원본 삭제, 권한 복구, 계정 변경.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const MB = 1024 * 1024;

function setup({ fail = {} } = {}) {
  const calls = { direct: [], posts: [], uploads: [], deleted: [] };
  const user = { uid: 'owner', getIdToken: async () => 'token' };
  const file = (name, size) => ({ name, size });
  const storage = { ref: path => ({ path, delete: async () => { calls.deleted.push(path); } }) };
  const window = {
    auth: { currentUser: user },
    _ensureStorage: async () => storage,
    _uploadStorageFile: async (ref, item) => {
      calls.uploads.push(ref.path);
      if (fail.upload) throw Object.assign(new Error('denied'), { code: 'storage/unauthorized' });
      if (fail.switchUser) window.auth.currentUser = { uid: 'other' };
    },
    recoverTemporaryPdfUpload: async (error, item, who, root) => {
      if (fail.recover) throw error;
      return `${root}/${who.uid}/recovered/source.pdf`;
    },
    apiPdfTool: async (tool, item, params) => { calls.direct.push([tool, params]); return { blob: 'blob' }; },
    _fetchLongPdfApi: async (url, options) => { calls.posts.push([url, JSON.parse(options.body)]); return { ok: !fail.server, status: 500 }; },
    _readApiError: async () => '서버가 처리하지 못한 까닭',
    _readPdfDelivery: async (response, options) => { calls.delivery = options; return 'stored'; }
  };
  const context = { window, crypto: globalThis.crypto, AbortController, setTimeout, clearTimeout, Blob, FormData, fetch: async (url, options) => { calls.fetch = [url, options]; return { ok: true }; } };
  vm.runInNewContext(fs.readFileSync('js/pdf-suite/server-jobs.js', 'utf8'), context);
  return { calls, file, run: window.PdfServerJobs.run };
}

(async () => {
  // 20MB까지는 바로 보내고 임시 저장소를 쓰지 않는다.
  let t = setup();
  assert.equal(await t.run('encrypt', t.file('a.pdf', 20 * MB), { password: 'abcd' }), 'blob');
  assert.equal(t.calls.direct[0][0], 'encrypt');
  assert.equal(t.calls.direct[0][1].password, 'abcd');
  assert.equal(t.calls.uploads.length, 0);

  // 더 크면 임시 저장소를 거치고, 끝나면 올린 원본을 지운다. 큰 결과는 브라우저가 바로 내려받는다.
  t = setup();
  assert.equal(await t.run('decrypt', t.file('b.pdf', 20 * MB + 1), { password: 'abcd' }), 'stored');
  assert.equal(t.calls.posts[0][0], '/api/pdf-utility/security-storage');
  assert.deepEqual({ ...t.calls.posts[0][1], storage_path: null }, { storage_path: null, filename: 'b.pdf', operation: 'decrypt', password: 'abcd' });
  assert.match(t.calls.uploads[0], /^pdf_temp\/owner\/[0-9a-f]{32}\/01_b\.pdf$/);
  assert.equal(t.calls.posts[0][1].storage_path, t.calls.uploads[0]);
  assert.equal(t.calls.delivery.browserDownload, true);
  await new Promise(setImmediate);
  assert.deepEqual(t.calls.deleted, t.calls.uploads);

  // 합치기는 언제나 임시 저장소를 거치고 순서를 지킨다. 한글 이름도 안전한 경로가 된다.
  t = setup();
  await t.run('merge', [t.file('둘째.pdf', 1), t.file('first page.pdf', 1)]);
  assert.deepEqual(t.calls.posts[0][1].filenames, ['둘째.pdf', 'first page.pdf']);
  assert.deepEqual(t.calls.posts[0][1].storage_paths.map(path => path.split('/').pop()), ['01__.pdf', '02_first_page.pdf']);

  // 화질 이름은 서버가 아는 값으로 바꾸고, 검사 계열은 자기 임시 폴더를 쓴다.
  t = setup();
  await t.run('compress', t.file('c.pdf', 21 * MB), { quality: 'medium' });
  assert.equal(t.calls.posts[0][1].params.quality, 'balanced');
  assert.match(t.calls.uploads[0], /^preflight_temp\//);

  // 저장소 권한이 막히면 서버가 준 주소로 다시 올리고, 그 경로로 처리한 뒤 지운다.
  t = setup({ fail: { upload: true } });
  await t.run('extract', t.file('d.pdf', 1), { pages: '1-3' });
  assert.equal(t.calls.posts[0][1].storage_path, 'pdf_temp/owner/recovered/source.pdf');
  assert.equal(t.calls.posts[0][1].page_selection, '1-3');
  await new Promise(setImmediate);
  assert.deepEqual(t.calls.deleted, ['pdf_temp/owner/recovered/source.pdf']);

  // 서버가 실패해도 원본을 지우고, 까닭을 알려 준다.
  t = setup({ fail: { server: true } });
  await assert.rejects(t.run('extract', t.file('e.pdf', 1), { pages: '1' }), /서버가 처리하지 못한 까닭/);
  await new Promise(setImmediate);
  assert.deepEqual(t.calls.deleted, t.calls.uploads);

  // 올리는 사이에 계정이 바뀌면 처리하지 않는다.
  t = setup({ fail: { switchUser: true } });
  await assert.rejects(t.run('extract', t.file('f.pdf', 1), { pages: '1' }), /계정이 바뀌었습니다/);
  assert.equal(t.calls.posts.length, 0);

  await assert.rejects(setup().run('없는 작업', {}), /알 수 없는 작업/);
  console.log('pdf suite server jobs behavior passed');
})().catch(error => { console.error(error); process.exitCode = 1; });
