// PDF 유틸리티의 모든 도구가 함께 쓰는 작업 카드.
// 왼쪽은 파일·설정·실행 단추, 오른쪽은 진행 상황과 결과다. 파일을 처리하는 일은 각 도구가 맡는다.
(() => {
  'use strict';
  const MB = 1024 * 1024;
  const PDF = { accept: '.pdf,application/pdf', test: file => file.type === 'application/pdf' || /\.pdf$/i.test(file.name || ''), name: 'PDF' };
  const IMAGE = { accept: '.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp', test: file => /^image\/(jpeg|png|webp)$/.test(file.type) || /\.(jpe?g|png|webp)$/i.test(file.name || ''), name: 'JPG·PNG·WebP 이미지' };
  const BOTH = { accept: '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png', test: file => PDF.test(file) || /^image\/(jpeg|png)$/.test(file.type) || /\.(jpe?g|png)$/i.test(file.name || ''), name: 'PDF·JPG·PNG' };
  const KINDS = { pdf: PDF, image: IMAGE, both: BOTH };
  const LIBRARIES = {
    pdfLib: ['https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js', () => window.PDFLib?.PDFDocument && window.PDFLib],
    pdfjs: ['https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js', () => window.pdfjsLib?.getDocument && window.pdfjsLib],
    zip: ['https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js', () => window.JSZip],
    ocr: ['https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.min.js', () => window.Tesseract?.createWorker && window.Tesseract]
  };
  const PDF_WORKER = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
  const loading = new Map();

  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const size = bytes => (bytes >= MB ? `${(bytes / MB).toFixed(bytes >= 100 * MB ? 0 : 1)}MB` : `${Math.max(1, Math.round(bytes / 1024))}KB`);
  const baseName = file => String(file?.name || 'document').replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]+/g, '_').slice(0, 80) || 'document';

  // 처리 라이브러리는 그 도구를 처음 쓸 때 한 번만 내려받는다. 실패하면 다음에 다시 시도한다.
  function library(name) {
    const [src, ready] = LIBRARIES[name];
    const use = () => {
      const lib = ready();
      if (lib && name === 'pdfjs') lib.GlobalWorkerOptions.workerSrc = PDF_WORKER;
      return lib;
    };
    if (use()) return Promise.resolve(use());
    if (!loading.has(name)) {
      loading.set(name, new Promise((resolve, reject) => {
        const script = document.createElement('script');
        const fail = () => { clearTimeout(timer); script.remove(); loading.delete(name); reject(new Error('처리에 필요한 파일을 내려받지 못했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.')); };
        const timer = setTimeout(fail, 20000);
        script.src = src;
        script.async = true;
        script.crossOrigin = 'anonymous';
        script.referrerPolicy = 'no-referrer';
        script.onload = () => { clearTimeout(timer); const lib = use(); if (lib) resolve(lib); else fail(); };
        script.onerror = fail;
        document.head.append(script);
      }));
    }
    return loading.get(name);
  }

  async function openPdf(file) {
    const pdfjs = await library('pdfjs');
    try {
      return await pdfjs.getDocument({ isEvalSupported: false, data: await file.arrayBuffer(), ...window.PdfReadOptions }).promise;
    } catch (error) {
      if (/password/i.test(`${error?.name} ${error?.message}`)) throw new Error('암호가 걸린 PDF입니다. ‘암호 풀기’로 먼저 암호를 풀어 주세요.');
      throw new Error('PDF를 열 수 없습니다. 파일이 손상되었는지 확인해 주세요.');
    }
  }

  async function loadPdfLib(file) {
    const { PDFDocument } = await library('pdfLib');
    try {
      return await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: false, updateMetadata: false });
    } catch (error) {
      if (/encrypt/i.test(String(error?.message))) throw Object.assign(new Error(`${file.name}: 암호가 걸린 PDF입니다. ‘암호 풀기’로 먼저 암호를 풀어 주세요.`), { askAgain: true });
      throw new Error('PDF를 열 수 없습니다. 파일이 손상되었는지 확인해 주세요.');
    }
  }

  function create(host, options) {
    const kind = KINDS[options.kind || 'pdf'];
    const max = options.max || 1;
    const maxFile = (options.maxMB || 500) * MB;
    const maxTotal = (options.totalMB || 0) * MB;
    host.classList.add('pt-work');
    host.innerHTML = `
      <section class="pt-form ps-panel">
        <label class="upload-zone pt-drop"><span class="upload-icon" aria-hidden="true"></span><strong>${esc(options.drop || `${kind.name} 올리기`)}</strong><small>누르거나 끌어다 놓으세요. ${esc(options.limit || '')}</small><input class="pt-file" type="file" accept="${kind.accept}"${max > 1 ? ' multiple' : ''}></label>
        <ol class="pt-files" hidden></ol>
        <p class="pt-count" hidden></p>
        <div class="pt-fields">${options.fields || ''}</div>
        ${options.note ? `<p class="pt-note hint">${options.note}</p>` : ''}
        <div class="ps-panel-foot"><button type="button" class="pt-run ps-go" disabled>${esc(options.run)}</button><p class="pt-status" role="status" aria-live="polite"></p></div>
      </section>
      <section class="pt-result" aria-label="결과"></section>`;
    const $ = selector => host.querySelector(selector);
    const drop = $('.pt-drop');
    const input = $('.pt-file');
    const list = $('.pt-files');
    const runButton = $('.pt-run');
    const statusLine = $('.pt-status');
    const result = $('.pt-result');
    let files = [];
    let busy = false;
    let resultUrl = '';
    let dragFrom = -1;

    const panel = {
      root: host, form: $('.pt-form'), result, input, runButton,
      get files() { return files; },
      get file() { return files[0] || null; },
      get busy() { return busy; },
      field: name => $(`[data-opt="${name}"]`),
      value: name => { const node = $(`[data-opt="${name}"]`); return node?.type === 'checkbox' ? node.checked : String(node?.value ?? ''); },
      status, progress, show, done, empty, sync, setFiles
    };

    function status(text = '', error = false) {
      statusLine.textContent = text;
      statusLine.classList.toggle('error', error);
    }

    // 퍼센트를 모르는 동안에는 움직이는 막대만 보여 준다. 짐작한 숫자는 적지 않는다.
    function progress(percent, text) {
      let box = result.querySelector('.pt-progress');
      if (!box) {
        result.innerHTML = '<div class="pt-progress"><strong></strong><div class="pt-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100"><i></i></div><span></span></div>';
        box = result.firstChild;
      }
      const known = Number.isFinite(percent);
      const value = known ? Math.max(0, Math.min(100, Math.round(percent))) : 0;
      const bar = box.querySelector('.pt-bar');
      bar.classList.toggle('wait', !known);
      bar.firstChild.style.width = known ? `${value}%` : '';
      if (known) bar.setAttribute('aria-valuenow', String(value)); else bar.removeAttribute('aria-valuenow');
      box.querySelector('strong').textContent = text || '처리하고 있습니다.';
      box.querySelector('span').textContent = known ? `${value}%` : '큰 파일은 몇 분 걸릴 수 있습니다. 이 화면을 닫지 마세요.';
    }

    function show(content) {
      if (typeof content === 'string') result.innerHTML = content;
      else result.replaceChildren(content);
      return result;
    }

    const enough = () => files.length >= (options.min || 1) && options.ready?.(panel) !== false;

    function empty() {
      const [title, text] = enough() ? ['준비됐습니다', `‘${options.run}’ 단추를 누르면 시작합니다.`] : options.empty;
      show(`<div class="ps-empty"><strong>${esc(title)}</strong><span>${esc(text)}</span></div>`);
    }

    // 결과를 저장하고, 저장이 막혔을 때 누를 단추를 남긴다. output은 Blob이거나 {download_url, filename}이다.
    function done({ output, name, title = '저장했습니다', text = '' }) {
      const remote = Boolean(output?.download_url);
      const href = remote ? output.download_url : URL.createObjectURL(output);
      if (!remote) {
        if (resultUrl) URL.revokeObjectURL(resultUrl);
        resultUrl = href;
      }
      const filename = (remote && output.filename) || name;
      show(`<div class="pt-done"><span class="pt-tick" aria-hidden="true"></span><strong>${esc(title)}</strong><span>${esc(text)}</span><a class="ps-btn" rel="noopener">다시 내려받기</a><small></small></div>`);
      const link = result.querySelector('a');
      link.href = href;
      link.download = filename;
      result.querySelector('small').textContent = remote ? '이 단추의 주소는 잠시 뒤 만료됩니다.' : filename;
      link.click();
      return link;
    }

    function check(incoming) {
      const next = max > 1 ? [...files, ...incoming.filter(file => !files.some(old => old.name === file.name && old.size === file.size && old.lastModified === file.lastModified))] : incoming.slice(0, 1);
      const wrong = next.find(file => !kind.test(file));
      if (wrong) throw new Error(`${wrong.name}: ${kind.name} 파일만 쓸 수 있습니다.`);
      const large = next.find(file => file.size > maxFile);
      if (large) throw new Error(`${large.name}: 한 파일은 ${options.maxMB || 500}MB까지 됩니다.`);
      if (next.length > max) throw new Error(`한 번에 ${max}개까지 올릴 수 있습니다.`);
      if (maxTotal && next.reduce((sum, file) => sum + file.size, 0) > maxTotal) throw new Error(`모두 합쳐 ${options.totalMB}MB까지 됩니다.`);
      return next;
    }

    function accept(incoming) {
      if (!incoming.length || busy) return;
      try {
        setFiles(check(incoming));
      } catch (error) {
        status(error.message, true);
      }
    }

    function setFiles(next) {
      files = next;
      status();
      draw();
      empty();
      options.onFiles?.(panel);
      sync();
    }

    function sync() {
      runButton.disabled = busy || !enough();
      if (!busy && result.querySelector('.ps-empty')) empty();
      input.disabled = busy;
      host.classList.toggle('is-busy', busy);
    }

    function move(from, to) {
      if (busy || from === to || to < 0 || to >= files.length) return;
      const next = files.slice();
      next.splice(to, 0, next.splice(from, 1)[0]);
      setFiles(next);
    }

    function draw() {
      list.hidden = !files.length;
      list.classList.toggle('ordered', Boolean(options.order));
      list.replaceChildren(...files.map((file, index) => {
        const row = document.createElement('li');
        const order = options.order && files.length > 1;
        row.draggable = Boolean(order);
        row.innerHTML = `<span class="pt-name"><b></b><small>${size(file.size)}</small></span>${order ? '<button type="button" data-move="-1" aria-label="위로">↑</button><button type="button" data-move="1" aria-label="아래로">↓</button>' : ''}<button type="button" data-remove aria-label="빼기">×</button>`;
        row.querySelector('b').textContent = file.name;
        row.querySelectorAll('button').forEach(button => button.setAttribute('aria-label', `${file.name} ${button.getAttribute('aria-label')}`));
        row.querySelectorAll('[data-move]').forEach(button => {
          const to = index + Number(button.dataset.move);
          button.disabled = to < 0 || to >= files.length;
          button.addEventListener('click', () => move(index, to));
        });
        row.querySelector('[data-remove]').addEventListener('click', () => { if (!busy) setFiles(files.filter((_, at) => at !== index)); });
        row.addEventListener('dragstart', event => { dragFrom = index; event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', String(index)); });
        row.addEventListener('dragover', event => { if (dragFrom < 0) return; event.preventDefault(); event.stopPropagation(); row.classList.add('over'); });
        row.addEventListener('dragleave', () => row.classList.remove('over'));
        row.addEventListener('drop', event => { if (dragFrom < 0) return; event.preventDefault(); event.stopPropagation(); const from = dragFrom; dragFrom = -1; move(from, index); });
        row.addEventListener('dragend', () => { dragFrom = -1; row.classList.remove('over'); });
        return row;
      }));
      const count = $('.pt-count');
      count.hidden = files.length < 2;
      count.textContent = files.length > 1 ? `${files.length}개 · ${size(files.reduce((sum, file) => sum + file.size, 0))}${options.order ? ' · 끌어서 순서를 바꿀 수 있습니다.' : ''}` : '';
      drop.querySelector('strong').textContent = files.length ? (max > 1 ? '더 올리기' : '다른 파일로 바꾸기') : (options.drop || `${kind.name} 올리기`);
      drop.classList.toggle('compact', files.length > 0);
    }

    input.addEventListener('change', () => { accept([...input.files]); input.value = ''; });
    for (const type of ['dragenter', 'dragover']) host.addEventListener(type, event => { if (dragFrom < 0) { event.preventDefault(); drop.classList.add('drag'); } });
    host.addEventListener('dragleave', event => { if (!host.contains(event.relatedTarget)) drop.classList.remove('drag'); });
    host.addEventListener('drop', event => { event.preventDefault(); drop.classList.remove('drag'); if (dragFrom < 0) accept([...event.dataTransfer.files]); });
    panel.form.addEventListener('input', () => sync());

    runButton.addEventListener('click', () => work(options.onRun));

    // 실행 중에는 단추를 잠그고, 실패하면 이유를 남긴다.
    async function work(task) {
      if (busy) return;
      busy = true;
      sync();
      status();
      try {
        await task(panel);
      } catch (error) {
        console.error('[pdf-suite]', error);
        if (result.querySelector('.pt-progress')) empty();
        // 라이브러리가 낸 영어 오류는 그대로 보여 주지 않는다. 자세한 내용은 콘솔에 남는다.
        status(/[가-힣]/.test(error?.message || '') ? error.message : '처리하지 못했습니다. 파일을 확인하고 다시 시도해 주세요.', true);
      } finally {
        busy = false;
        sync();
      }
    }
    panel.work = work;

    empty();
    sync();
    return panel;
  }

  window.PdfToolPanel = Object.freeze({ create, library, openPdf, loadPdfLib, esc, size, baseName });
})();
