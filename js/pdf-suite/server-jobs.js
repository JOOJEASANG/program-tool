// 서버가 맡는 PDF 작업을 한곳에서 보낸다.
// 20MB까지는 바로 보내고, 더 큰 파일은 임시 저장소를 거친다. 임시로 올린 원본은 끝나면 지운다.
// 전송 공통 기능(_ensureStorage, _uploadStorageFile, _fetchLongPdfApi, _readPdfDelivery …)은 js/api.js에 있다.
(() => {
  'use strict';
  const DIRECT_LIMIT = 20 * 1024 * 1024;
  const TIMEOUT = 9 * 60 * 1000;

  // direct가 없으면 언제나 임시 저장소를 거친다. body는 저장소 방식에서 경로와 함께 보낼 값이다.
  const JOBS = {
    merge: { stored: '/api/pdf-utility/merge-storage', text: 'PDF를 합치고 있습니다.' },
    extract: { stored: '/api/pdf-utility/extract-storage', text: '고른 쪽을 새 파일로 옮기고 있습니다.', body: params => ({ page_selection: params.pages }) },
    'remove-blank': { direct: 'remove-blank', stored: '/api/pdf-utility/remove-blank-storage', text: '빈 페이지를 찾고 있습니다.' },
    compress: {
      direct: 'compress', stored: '/api/preflight/compress-storage', root: 'preflight_temp', text: '용량을 줄이고 있습니다.',
      body: params => ({ params: { quality: { low: 'small', medium: 'balanced', high: 'clear' }[params.quality] } })
    },
    encrypt: { direct: 'encrypt', stored: '/api/pdf-utility/security-storage', text: '암호를 걸고 있습니다.', body: params => ({ operation: 'encrypt', password: params.password }) },
    decrypt: { direct: 'decrypt', stored: '/api/pdf-utility/security-storage', text: '암호를 풀고 있습니다.', body: params => ({ operation: 'decrypt', password: params.password }) },
    'background-crop': { stored: '/api/pdf-utility/background-cleanup-crop-storage', text: '배경과 여백을 정리하고 있습니다.', body: params => params },
    'auto-fix': { direct: '/api/preflight/auto-fix', stored: '/api/preflight/auto-fix-storage', root: 'preflight_temp', text: '고른 항목을 고치고 있습니다.', body: params => ({ params }) },
    tile: { direct: '/api/pdf-utility/tile', stored: '/api/pdf-utility/tile-storage', text: '여러 장으로 나누고 있습니다.', body: params => ({ params }) }
  };

  function currentUser() {
    const user = window.auth?.currentUser;
    if (!user) throw new Error('로그인이 끊어졌습니다. 다시 로그인해 주세요.');
    return user;
  }

  function sameUser(user) {
    if (window.auth?.currentUser?.uid !== user.uid) throw new Error('로그인 계정이 바뀌었습니다. 다시 시도해 주세요.');
  }

  async function upload(files, root, user, report, onPath) {
    const storage = await window._ensureStorage();
    const folder = `${root}/${user.uid}/${crypto.randomUUID().replace(/-/g, '')}`;
    await user.getIdToken(true);
    for (const [index, file] of files.entries()) {
      sameUser(user);
      const safe = String(file.name || '').replace(/\.pdf$/i, '').replace(/[^A-Za-z0-9_-]+/g, '_').slice(0, 60) || 'document';
      const path = `${folder}/${String(index + 1).padStart(2, '0')}_${safe}.pdf`;
      try {
        onPath(path);
        await window._uploadStorageFile(storage.ref(path), file, {
          fileIndex: index, fileCount: files.length,
          onProgress: state => report(state.percent, files.length > 1 ? `${files.length}개 중 ${index + 1}번째 파일을 올리고 있습니다.` : '파일을 올리고 있습니다.')
        });
      } catch (error) {
        // 저장소 권한 확인이 늦게 반영된 계정은 서버가 발급한 주소로 한 번 더 올린다.
        onPath(await window.recoverTemporaryPdfUpload(error, file, user, root), path);
      }
    }
  }

  async function run(id, input, params = {}, report = () => {}) {
    const job = JOBS[id];
    if (!job) throw new Error('알 수 없는 작업입니다.');
    const files = [].concat(input);
    const user = currentUser();

    if (job.direct && files[0].size <= DIRECT_LIMIT) {
      report(null, job.text);
      // 암호·품질은 예전부터 따로 보내던 이름이라 그대로 둔다.
      if (!job.direct.startsWith('/')) return (await window.apiPdfTool(job.direct, files[0], { params: JSON.stringify(params), ...params })).blob;
      const form = new FormData();
      form.append('file', files[0]);
      form.append('params', JSON.stringify(params));
      return read(await fetch(job.direct, { method: 'POST', headers: { Authorization: `Bearer ${await user.getIdToken()}` }, body: form }));
    }

    const paths = [];
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT);
    try {
      await upload(files, job.root || 'pdf_temp', user, report, (path, failed) => {
        if (failed) paths[paths.indexOf(failed)] = path; else paths.push(path);
      });
      sameUser(user);
      report(null, job.text);
      const one = files.length === 1 && id !== 'merge';
      const where = one ? { storage_path: paths[0], filename: files[0].name } : { storage_paths: paths, filenames: files.map(file => file.name) };
      const response = await window._fetchLongPdfApi(job.stored, {
        method: 'POST',
        headers: { Authorization: `Bearer ${await user.getIdToken(true)}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...where, ...job.body?.(params) }),
        signal: controller.signal
      });
      return await read(response);
    } catch (error) {
      if (error?.name === 'AbortError') throw new Error('처리 시간이 너무 오래 걸려 멈췄습니다. 파일을 나누어 다시 시도해 주세요.');
      throw error;
    } finally {
      clearTimeout(timer);
      const storage = await window._ensureStorage().catch(() => null);
      if (storage) paths.forEach(path => storage.ref(path).delete().catch(() => {}));
    }
  }

  // 큰 결과는 브라우저가 바로 내려받도록 주소만 돌려준다.
  async function read(response) {
    if (!response.ok) throw new Error(await window._readApiError(response, `서버가 처리하지 못했습니다. (${response.status})`));
    return window._readPdfDelivery(response, { browserDownload: true });
  }

  // 결과를 화면에서 다시 열어야 하는 도구(고치기 전후 비교)는 파일로 받는다.
  async function toBlob(output) {
    if (output instanceof Blob) return output;
    return (await window._fetchPdfResult(output.download_url)).blob();
  }

  window.PdfServerJobs = Object.freeze({ run, toBlob, directLimit: DIRECT_LIMIT });
})();
