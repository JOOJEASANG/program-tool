// 크게 나눠 찍기: 큰 PDF나 이미지를 실제 크기 그대로 A4·A3 여러 장으로 나눈다.
(() => {
  'use strict';
  const { create, library, openPdf, baseName } = window.PdfToolPanel;
  const jobs = window.PdfServerJobs;
  const PAPER = { a4: [210, 297], a3: [297, 420], sra3: [320, 450], a3plus: [329, 483] };
  const MARK_SPACE = 3; // 재단선을 그릴 흰 자리(mm)
  const mmToPt = mm => mm * 72 / 25.4;
  const isPdf = file => file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  const paperOk = (width, height) => [width, height].every(value => Number.isFinite(value) && value >= 50 && value <= 2000);

  // 서버(services/pdf_tiling.py)와 같은 셈이라 미리 보여 준 장수가 결과와 같다.
  function count(length, usable, overlap) {
    if (length <= usable + 1e-6) return 1;
    const step = usable - overlap;
    return step > 0 ? Math.max(1, Math.ceil((length - overlap) / step)) : 999;
  }

  function mount(host) {
    let source = null;
    let turn = 0;
    const select = (name, label, items) => `<label class="pt-field"><span>${label}</span><select data-opt="${name}"${name === 'paper' ? ' id="tilingPaper"' : ''}>${items.map(([value, text, on]) => `<option value="${value}"${on ? ' selected' : ''}>${text}</option>`).join('')}</select></label>`;
    const number = (name, label, value, min, max, step = 0.5) => `<label class="pt-field"><span>${label}</span><input data-opt="${name}"${/^paper/.test(name) ? ` id="tiling${name[0].toUpperCase()}${name.slice(1)}"` : ''} type="number" min="${min}" max="${max}" step="${step}" value="${value}"></label>`;
    const panel = create(host, {
      kind: 'both', drop: '도면·포스터 올리기', limit: 'PDF 50쪽 또는 JPG·PNG, 500MB까지 됩니다.', run: '나눈 PDF 저장',
      fields: `<div data-image hidden><h3>이미지를 찍을 크기 (mm)</h3><div class="pt-row">${number('imageWidth', '가로', '', 10, 5000, 1)}${number('imageHeight', '세로', '', 10, 5000, 1)}</div><label class="pt-check"><input data-opt="ratio" type="checkbox" checked><span>가로세로 비율 지키기</span></label><p class="hint" data-quality></p></div>
        ${select('paper', '나눠 찍을 용지', [['a3', 'A3 297×420mm', true], ['a4', 'A4 210×297mm'], ['sra3', 'SRA3 320×450mm'], ['a3plus', 'A3+ 329×483mm'], ['custom', '직접 입력']])}
        <div class="pt-row" data-custom hidden>${number('paperWidth', '가로 (mm)', 305, 50, 2000, 0.1)}${number('paperHeight', '세로 (mm)', 457, 50, 2000, 0.1)}</div>
        ${select('orientation', '용지 방향', [['auto', '장수가 적은 쪽으로', true], ['portrait', '세로'], ['landscape', '가로']])}
        <div class="pt-row">${select('overlap', '겹치는 폭', [[0, '겹치지 않기'], [1, '1mm'], [2, '2mm (권장)', true], [3, '3mm'], [5, '5mm'], [10, '10mm']])}${number('margin', '인쇄 안 되는 여백', 3, 0, 20)}</div>
        <label class="pt-check"><input data-opt="marks" type="checkbox" checked><span>자를 자리에 재단선 그리기</span></label>
        <label class="pt-check"><input data-opt="labels" type="checkbox"><span>장마다 작은 번호 찍기</span></label>`,
      note: '인쇄할 때 배율을 ‘실제 크기(100%)’로 두세요. 재단선을 따라 자른 뒤 겹친 그림을 맞춰 붙입니다.',
      empty: ['몇 장으로 나뉘는지 미리 보여 드립니다', 'PDF는 원래 크기 그대로, 이미지는 정한 크기로 나눕니다.'],
      ready: () => Boolean(plan()),
      onFiles: inspect,
      onRun: run
    });
    const image = panel.form.querySelector('[data-image]');
    const custom = panel.form.querySelector('[data-custom]');

    panel.form.addEventListener('input', event => {
      if (source?.ratio && panel.value('ratio')) {
        if (event.target === panel.field('imageWidth')) panel.field('imageHeight').value = Math.round(Number(event.target.value) / source.ratio) || '';
        if (event.target === panel.field('imageHeight')) panel.field('imageWidth').value = Math.round(Number(event.target.value) * source.ratio) || '';
      }
      refresh();
    });

    function paperSize() {
      return PAPER[panel.value('paper')] || [Number(panel.value('paperWidth')), Number(panel.value('paperHeight'))];
    }

    async function inspect({ file }) {
      const mine = ++turn;
      source = null;
      image.hidden = true;
      if (!file) return;
      try {
        let next;
        if (isPdf(file)) {
          const doc = await openPdf(file);
          try {
            if (doc.numPages > 50) throw new Error('50쪽까지 나눌 수 있습니다. 파일을 나누어 올려 주세요.');
            const pages = [];
            for (let index = 1; index <= doc.numPages; index += 1) {
              const view = (await doc.getPage(index)).getViewport({ scale: 1 });
              pages.push([view.width * 25.4 / 72, view.height * 25.4 / 72]);
            }
            const first = await doc.getPage(1);
            const base = first.getViewport({ scale: 1 });
            const view = first.getViewport({ scale: 900 / Math.max(base.width, base.height) });
            const canvas = document.createElement('canvas');
            canvas.width = Math.round(view.width);
            canvas.height = Math.round(view.height);
            await first.render({ canvasContext: canvas.getContext('2d', { alpha: false }), viewport: view, background: '#fff' }).promise;
            next = { pages, picture: canvas };
          } finally {
            doc.destroy();
          }
        } else {
          const picture = new Image();
          const url = URL.createObjectURL(file);
          try {
            await new Promise((resolve, reject) => { picture.onload = resolve; picture.onerror = () => reject(new Error('이미지를 열 수 없습니다.')); picture.src = url; });
          } finally {
            URL.revokeObjectURL(url);
          }
          const { naturalWidth: width, naturalHeight: height } = picture;
          next = { picture, pixels: [width, height], ratio: width / height };
          panel.field('imageWidth').value = Math.max(10, Math.round(width / 300 * 25.4));
          panel.field('imageHeight').value = Math.max(10, Math.round(height / 300 * 25.4));
        }
        if (mine !== turn) return;
        source = next;
        image.hidden = !next.pixels;
        refresh();
        panel.sync();
      } catch (error) {
        if (mine === turn) panel.status(error.message, true);
      }
    }

    function pages() {
      if (!source) return [];
      if (source.pages) return source.pages;
      const size = [Number(panel.value('imageWidth')), Number(panel.value('imageHeight'))];
      return size.every(value => value >= 10 && value <= 5000) ? [size] : [];
    }

    function plan() {
      const paper = paperSize();
      const list = pages();
      if (!list.length || !paperOk(...paper)) return null;
      const edge = Math.max(0, Number(panel.value('margin')) || 0) + (panel.value('marks') ? MARK_SPACE : 0);
      const overlap = Number(panel.value('overlap')) || 0;
      const turned = [paper[1], paper[0]];
      const choice = panel.value('orientation');
      const sheets = choice === 'portrait' ? [paper] : choice === 'landscape' ? [turned] : [paper, turned];
      const best = ([width, height]) => sheets.map(([w, h]) => {
        const usable = [w - edge * 2, h - edge * 2];
        const columns = count(width, usable[0], overlap);
        const rows = count(height, usable[1], overlap);
        return { width, height, usable, columns, rows, overlap, total: columns * rows };
      }).sort((a, b) => a.total - b.total)[0];
      const all = list.map(best);
      const total = all.reduce((sum, item) => sum + item.total, 0);
      return all[0].columns < 999 && all[0].rows < 999 ? { first: all[0], total, pages: list.length } : null;
    }

    function refresh() {
      custom.hidden = panel.value('paper') !== 'custom';
      if (!source || panel.busy) return;
      if (source.pixels) {
        const [width, height] = pages()[0] || [];
        const dpi = width ? Math.round(Math.min(source.pixels[0] / width, source.pixels[1] / height) * 25.4) : 0;
        panel.form.querySelector('[data-quality]').textContent = !dpi ? '가로와 세로를 10~5,000mm로 적어 주세요.'
          : `${dpi}dpi로 찍힙니다. ${dpi >= 300 ? '가까이서 봐도 또렷합니다.' : dpi >= 150 ? '조금 떨어져서 보는 포스터에 알맞습니다.' : '그림이 거칠게 보일 수 있습니다. 크기를 줄이거나 더 큰 이미지를 쓰세요.'}`;
      }
      const now = plan();
      if (!now) {
        panel.empty();
        panel.status('용지와 크기를 확인해 주세요. 용지는 50~2,000mm까지 됩니다.', true);
        return;
      }
      panel.status();
      draw(now);
    }

    // 원본 위에 나뉘는 자리를 그려 보여 준다. 첫 쪽만 그린다.
    function draw({ first, total, pages: pageCount }) {
      const { width, height, usable, columns, rows, overlap } = first;
      const canvas = document.createElement('canvas');
      const scale = 900 / Math.max(width, height);
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      canvas.className = 'pt-sheet';
      const c = canvas.getContext('2d');
      c.drawImage(source.picture, 0, 0, canvas.width, canvas.height);
      c.strokeStyle = '#0f766e';
      c.lineWidth = 2.5;
      c.font = '700 20px Pretendard, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      for (let row = 0; row < rows; row += 1) {
        for (let column = 0; column < columns; column += 1) {
          const x = column * (usable[0] - overlap) * scale;
          const y = row * (usable[1] - overlap) * scale;
          const w = Math.min(usable[0] * scale, canvas.width - x);
          const h = Math.min(usable[1] * scale, canvas.height - y);
          c.strokeRect(x + 1.25, y + 1.25, w - 2.5, h - 2.5);
          if (rows * columns > 120) continue;
          c.fillStyle = 'rgba(12,27,44,.82)';
          c.beginPath();
          c.arc(x + w / 2, y + h / 2, 17, 0, Math.PI * 2);
          c.fill();
          c.fillStyle = '#fff';
          c.fillText(String(row * columns + column + 1), x + w / 2, y + h / 2 + 1);
        }
      }
      const box = document.createElement('div');
      box.className = 'pt-tiles';
      box.innerHTML = `<header><strong>모두 ${total}장</strong><span>${pageCount > 1 ? '첫 쪽 ' : ''}가로 ${columns}장 × 세로 ${rows}장 · ${Math.round(width)}×${Math.round(height)}mm</span></header>`;
      box.append(canvas);
      panel.show(box);
    }

    async function imageAsPdf(file) {
      const { PDFDocument } = await library('pdfLib');
      const doc = await PDFDocument.create();
      const bytes = await file.arrayBuffer();
      const picture = file.type === 'image/png' || /\.png$/i.test(file.name) ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
      const [width, height] = pages()[0].map(mmToPt);
      doc.addPage([width, height]).drawImage(picture, { x: 0, y: 0, width, height });
      return new File([await doc.save()], `${baseName(file)}.pdf`, { type: 'application/pdf' });
    }

    async function run() {
      const file = panel.file;
      const [paper_width_mm, paper_height_mm] = paperSize();
      const params = {
        paper_size: panel.value('paper').toUpperCase(), paper_width_mm, paper_height_mm, orientation: panel.value('orientation'),
        printer_margin_mm: Number(panel.value('margin')) || 0, overlap_mm: Number(panel.value('overlap')) || 0,
        add_sheet_labels: panel.value('labels'), add_crop_marks: panel.value('marks')
      };
      const { total } = plan();
      const upload = source.pixels ? await imageAsPdf(file) : file;
      const output = await jobs.run('tile', upload, params, panel.progress);
      panel.done({ output, name: `${baseName(file)}_나눠찍기.pdf`, text: `${total}장으로 나눴습니다. 인쇄할 때 배율을 100%로 두세요.` });
    }
  }

  window.PdfTilingTool = Object.freeze({ mount, count });
})();
