// 스캔 글자 읽기(OCR). 인식은 브라우저 안의 Tesseract가 하고, 파일은 서버로 보내지 않는다.
(() => {
  'use strict';
  const { create, library, openPdf, loadPdfLib, baseName, esc } = window.PdfToolPanel;
  const MAX_MB = 40;
  const MAX_PAGES = 30;
  const OCR_DPI = 180;
  const MAX_PIXELS = 16000000;
  // 한 쪽에 이만큼 글자가 있으면 스캔이 아니라 글자가 살아 있는 쪽으로 본다.
  const NATIVE_TEXT = 30;

  function pageScale(viewport) {
    const scale = OCR_DPI / 72;
    const pixels = viewport.width * viewport.height * scale * scale;
    return Math.max(1, pixels > MAX_PIXELS ? scale * Math.sqrt(MAX_PIXELS / pixels) : scale);
  }

  async function bytesOf(value) {
    if (value instanceof Uint8Array) return value;
    if (value instanceof ArrayBuffer) return new Uint8Array(value);
    if (value?.arrayBuffer) return new Uint8Array(await value.arrayBuffer());
    if (Array.isArray(value)) return new Uint8Array(value);
    throw new Error('검색되는 PDF를 만들지 못했습니다. ‘글자만 저장’을 골라 다시 시도해 주세요.');
  }

  function mount(host) {
    let session = null;
    const panel = create(host, {
      maxMB: MAX_MB, limit: `${MAX_MB}MB, ${MAX_PAGES}쪽까지 됩니다.`, run: '글자 읽기',
      fields: `<label class="pt-field"><span>저장할 형식</span><select data-opt="mode"><option value="pdf">검색되는 PDF와 글자 파일</option><option value="txt">글자 파일(TXT)만</option></select></label>
        <label class="pt-field"><span>문서의 글자</span><select data-opt="language"><option value="kor+eng">한국어와 영어</option><option value="kor">한국어</option><option value="eng">영어</option></select></label>
        <label class="pt-check"><input data-opt="native" type="checkbox" checked><span>글자가 살아 있는 쪽은 그대로 두기</span></label>`,
      note: '파일은 이 컴퓨터 안에서만 처리합니다. 처음 쓸 때 글자 읽기에 필요한 자료를 내려받습니다.',
      empty: ['스캔한 글자를 읽어 검색할 수 있게 합니다', '흐리거나 기울어진 원고는 잘못 읽을 수 있으니 결과를 확인해 주세요.'],
      onRun: read
    });
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'pt-cancel';
    cancel.textContent = '멈추기';
    cancel.hidden = true;
    cancel.addEventListener('click', () => {
      if (!session) return;
      session.cancelled = true;
      cancel.disabled = true;
      session.worker?.terminate().catch(() => {});
      session.stop?.(new Error('글자 읽기를 멈췄습니다.'));
    });
    panel.runButton.after(cancel);

    async function read() {
      const file = panel.file;
      const mode = panel.value('mode');
      const keep = panel.value('native');
      session = { cancelled: false, worker: null, stop: null };
      const stopped = new Promise((_, reject) => { session.stop = reject; });
      stopped.catch(() => {});
      cancel.hidden = false;
      cancel.disabled = false;
      let pdf = null;
      try {
        await Promise.race([stopped, run()]);
      } finally {
        cancel.hidden = true;
        await session.worker?.terminate().catch(() => {});
        pdf?.destroy();
        session = null;
      }

      async function run() {
        const mine = session;
        panel.progress(null, '글자 읽기를 준비하고 있습니다.');
        const [tesseract, { PDFDocument }] = await Promise.all([library('ocr'), library('pdfLib')]);
        pdf = await openPdf(file);
        const pages = pdf.numPages;
        if (pages > MAX_PAGES) throw new Error(`한 번에 ${MAX_PAGES}쪽까지 읽을 수 있습니다. 파일을 나누어 올려 주세요.`);
        const source = mode === 'pdf' ? await loadPdfLib(file) : null;
        const output = mode === 'pdf' ? await PDFDocument.create() : null;
        const texts = [];
        let number = 0;
        const report = ratio => panel.progress((number - 1 + ratio) / pages * 100, `${pages}쪽 중 ${number}쪽을 읽고 있습니다.`);
        mine.worker = await tesseract.createWorker(panel.value('language'), 1, {
          logger: message => { if (number && !mine.cancelled && message?.status === 'recognizing text') report(Number(message.progress) || 0); }
        });
        for (number = 1; number <= pages; number += 1) {
          if (mine.cancelled) return;
          report(0);
          const page = await pdf.getPage(number);
          const base = page.getViewport({ scale: 1 });
          const native = ((await page.getTextContent().catch(() => null))?.items || []).map(item => item.str || '').join(' ').replace(/\s+/g, ' ').trim();
          if (keep && native.length >= NATIVE_TEXT) {
            texts.push(`===== ${number} / ${pages}쪽 (원래 글자) =====\n${native}`);
            if (output) output.addPage((await output.copyPages(source, [number - 1]))[0]);
            continue;
          }
          const view = page.getViewport({ scale: pageScale(base) });
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(view.width));
          canvas.height = Math.max(1, Math.round(view.height));
          await page.render({ canvasContext: canvas.getContext('2d', { alpha: false }), viewport: view, background: '#fff' }).promise;
          const result = await mine.worker.recognize(canvas, { pdfTitle: `${file.name} ${number}` }, { text: true, pdf: mode === 'pdf' });
          texts.push(`===== ${number} / ${pages}쪽 =====\n${String(result?.data?.text || '').trim()}`);
          if (output) {
            const recognized = await PDFDocument.load(await bytesOf(result?.data?.pdf), { updateMetadata: false });
            const embedded = await output.embedPage(recognized.getPage(0));
            output.addPage([base.width, base.height]).drawPage(embedded, { x: 0, y: 0, width: base.width, height: base.height });
          }
          canvas.width = canvas.height = 1;
        }
        if (mine.cancelled) return;
        const text = texts.join('\n\n');
        if (output) {
          output.setTitle(baseName(file));
          window.PdfSuiteTools.save(new Blob([await output.save({ addDefaultPage: false })], { type: 'application/pdf' }), `${baseName(file)}_글자읽기.pdf`);
        }
        window.PdfSuiteTools.save(new Blob(['\uFEFF', text], { type: 'text/plain;charset=utf-8' }), `${baseName(file)}_글자읽기.txt`);
        panel.show(`<pre class="pt-text" tabindex="0" aria-label="읽은 글자">${esc(text.slice(0, 200000))}</pre>`);
        panel.status(`${pages}쪽을 읽어 ${output ? '검색되는 PDF와 글자 파일을' : '글자 파일을'} 저장했습니다.`);
      }
    }
  }

  window.PdfOcrTool = Object.freeze({ mount, maxMegabytes: MAX_MB, maxPages: MAX_PAGES });
})();
