// 스캔 깨끗하게: 얼룩·회색 바탕·검은 테두리·기울기를 고쳐 다시 인쇄할 PDF로 만든다. 브라우저 안에서만 처리한다.
(() => {
  'use strict';
  const { create, library, openPdf, baseName } = window.PdfToolPanel;
  const MAX_PAGES = 20;
  const PAPER = { A4: [210, 297], A3: [297, 420], B5: [182, 257] };
  const mmToPt = mm => mm * 72 / 25.4;
  const isPdf = file => /\.pdf$/i.test(file.name) || file.type === 'application/pdf';

  function mount(host) {
    let turn = 0;
    const panel = create(host, {
      kind: 'both', maxMB: 50, drop: '스캔 파일 올리기', limit: `PDF·JPG·PNG, 50MB와 ${MAX_PAGES}쪽까지 됩니다.`, run: '깨끗한 PDF 저장',
      fields: `<label class="pt-field"><span>원고 종류</span><select data-opt="mode"><option value="bw">글자 문서 (또렷한 흑백)</option><option value="gray">사진이 있는 문서 (회색 살리기)</option></select></label>
        <label class="pt-field"><span>바탕을 하얗게</span><input data-opt="white" type="range" min="110" max="245" value="150"></label>
        <label class="pt-field" data-gray hidden><span>농도</span><select data-opt="contrast"><option value="1">그대로</option><option value="1.3" selected>조금 진하게</option><option value="1.6">진하게</option></select></label>
        <div class="pt-row"><label class="pt-field"><span>기울기 (도)</span><input data-opt="degree" type="number" min="-5" max="5" step="0.1" value="0"></label><label class="pt-field"><span>테두리 지우기 (mm)</span><input data-opt="border" type="number" min="0" max="10" step="0.5" value="2"></label></div>
        <div class="pt-row"><label class="pt-field"><span>해상도</span><select data-opt="dpi"><option value="200">200dpi 빠르게</option><option value="300" selected>300dpi 인쇄용</option></select></label><label class="pt-field"><span>사진일 때 용지</span><select data-opt="paper"><option>A4</option><option>A3</option><option>B5</option></select></label></div>`,
      note: '결과는 이미지로 된 PDF라 글자를 고르거나 고칠 수 없습니다. 원본은 따로 보관해 주세요.',
      empty: ['첫 쪽을 고친 모습이 여기에 나옵니다', '왼쪽 설정을 바꾸면 바로 다시 그립니다.'],
      onFiles: current => { if (current.file) preview(); },
      onRun: run
    });
    let timer = 0;
    panel.form.addEventListener('input', event => {
      if (!event.target.matches('[data-opt]')) return;
      panel.form.querySelector('[data-gray]').hidden = panel.value('mode') !== 'gray';
      if (!panel.file) return;
      clearTimeout(timer);
      timer = setTimeout(preview, 250);
    });

    function options() {
      const number = name => Number(panel.value(name));
      const opt = { mode: panel.value('mode'), threshold: 355 - number('white'), contrast: number('contrast'), degree: number('degree'), border: number('border'), dpi: number('dpi'), paper: panel.value('paper') };
      if (!(Math.abs(opt.degree) <= 5)) throw new Error('기울기는 -5도에서 5도까지 적어 주세요.');
      if (!(opt.border >= 0 && opt.border <= 10)) throw new Error('테두리는 0~10mm로 적어 주세요.');
      return opt;
    }

    async function preview() {
      const mine = ++turn;
      let doc = null;
      try {
        const opt = options();
        const file = panel.file;
        doc = isPdf(file) ? await openPdf(file) : null;
        if (doc && doc.numPages > MAX_PAGES) throw new Error(`한 번에 ${MAX_PAGES}쪽까지 고칠 수 있습니다. 파일을 나누어 올려 주세요.`);
        const canvas = clean(await sourceAt(file, doc, 0, 110, opt.paper), opt);
        if (mine !== turn || panel.busy) return;
        canvas.className = 'pt-sheet';
        panel.show(canvas);
        panel.status(doc ? `${doc.numPages}쪽 가운데 첫 쪽입니다.` : '');
      } catch (error) {
        if (mine === turn) panel.status(error.message, true);
      } finally {
        doc?.destroy();
      }
    }

    async function run() {
      turn += 1;
      const opt = options();
      const file = panel.file;
      const { PDFDocument } = await library('pdfLib');
      const doc = isPdf(file) ? await openPdf(file) : null;
      try {
        const pages = doc?.numPages || 1;
        if (pages > MAX_PAGES) throw new Error(`한 번에 ${MAX_PAGES}쪽까지 고칠 수 있습니다. 파일을 나누어 올려 주세요.`);
        const output = await PDFDocument.create();
        for (let index = 0; index < pages; index += 1) {
          panel.progress(index / pages * 100, `${pages}쪽 중 ${index + 1}쪽을 고치고 있습니다.`);
          const source = await sourceAt(file, doc, index, opt.dpi, opt.paper);
          const image = await output.embedJpg(clean(source, opt).toDataURL('image/jpeg', opt.mode === 'bw' ? 0.94 : 0.91));
          const width = mmToPt(source.widthMm);
          const height = mmToPt(source.heightMm);
          output.addPage([width, height]).drawImage(image, { x: 0, y: 0, width, height });
        }
        panel.done({ output: new Blob([await output.save()], { type: 'application/pdf' }), name: `${baseName(file)}_깨끗하게.pdf`, text: `${pages}쪽을 고쳤습니다. 작은 글자가 사라지지 않았는지 확인해 주세요.` });
      } finally {
        doc?.destroy();
      }
    }
  }

  async function sourceAt(file, doc, index, dpi, paper) {
    const canvas = document.createElement('canvas');
    const context = () => {
      const c = canvas.getContext('2d', { alpha: false });
      c.fillStyle = '#fff';
      c.fillRect(0, 0, canvas.width, canvas.height);
      return c;
    };
    if (doc) {
      const page = await doc.getPage(index + 1);
      const view = page.getViewport({ scale: dpi / 72 });
      if (view.width * view.height > 24000000) throw new Error('쪽이 너무 큽니다. 해상도를 200dpi로 낮춰 주세요.');
      canvas.width = Math.round(view.width);
      canvas.height = Math.round(view.height);
      await page.render({ canvasContext: context(), viewport: view, background: '#fff' }).promise;
      return { canvas, widthMm: view.width * 25.4 / dpi, heightMm: view.height * 25.4 / dpi };
    }
    const image = await createImageBitmap(file);
    try {
      const [short, long] = PAPER[paper];
      const [widthMm, heightMm] = image.width > image.height ? [long, short] : [short, long];
      canvas.width = Math.round(widthMm * dpi / 25.4);
      canvas.height = Math.round(heightMm * dpi / 25.4);
      const scale = Math.min(canvas.width / image.width, canvas.height / image.height);
      context().drawImage(image, (canvas.width - image.width * scale) / 2, (canvas.height - image.height * scale) / 2, image.width * scale, image.height * scale);
      return { canvas, widthMm, heightMm };
    } finally {
      image.close();
    }
  }

  function clean({ canvas: source, widthMm }, opt) {
    const canvas = document.createElement('canvas');
    canvas.width = source.width;
    canvas.height = source.height;
    const c = canvas.getContext('2d', { willReadFrequently: true, alpha: false });
    c.fillStyle = '#fff';
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.save();
    c.translate(canvas.width / 2, canvas.height / 2);
    c.rotate(opt.degree * Math.PI / 180);
    c.drawImage(source, -source.width / 2, -source.height / 2);
    c.restore();
    const data = c.getImageData(0, 0, canvas.width, canvas.height);
    const pixels = data.data;
    for (let i = 0; i < pixels.length; i += 4) {
      const gray = Math.round(0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2]);
      // 흑백은 기준보다 어두운 점만 검게 남긴다. 회색 살리기는 바탕만 하얗게 올리고 연필·사진의 농도는 남긴다.
      const adjusted = 255 - (255 - gray) * opt.contrast;
      const value = opt.mode === 'bw' ? (gray < opt.threshold ? 0 : 255) : adjusted > opt.threshold ? 255 : Math.max(0, Math.round(adjusted));
      pixels[i] = pixels[i + 1] = pixels[i + 2] = value;
      pixels[i + 3] = 255;
    }
    c.putImageData(data, 0, 0);
    const edge = Math.round(opt.border * canvas.width / widthMm);
    if (edge > 0) {
      c.fillStyle = '#fff';
      c.fillRect(0, 0, canvas.width, edge);
      c.fillRect(0, canvas.height - edge, canvas.width, edge);
      c.fillRect(0, 0, edge, canvas.height);
      c.fillRect(canvas.width - edge, 0, edge, canvas.height);
    }
    return canvas;
  }

  window.PdfScanTool = Object.freeze({ mount });
})();
