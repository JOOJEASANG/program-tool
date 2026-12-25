// PDF 유틸리티의 도구 목록과 각 도구의 설정·처리.
// 글자 읽기는 ocr-tools.js, 컬러·흑백 쪽 나누기는 color-pages.js, 스캔 정리는 print-specialists/scan-cleanup.js, 인쇄 문제 고치기는 pdf-print-auto-fix.js,
// 크게 나눠 찍기는 pdf-large-output-tiling.js에 있다.
(() => {
  'use strict';
  const { create, library, openPdf, loadPdfLib, esc, size, baseName } = window.PdfToolPanel;
  const jobs = window.PdfServerJobs;
  const pdfBlob = bytes => new Blob([bytes], { type: 'application/pdf' });
  const option = (value, text, selected) => `<option value="${value}"${selected ? ' selected' : ''}>${text}</option>`;
  const field = (label, control) => `<label class="pt-field"><span>${label}</span>${control}</label>`;

  // 여기까지는 서버에 보내지 않고 브라우저 안에서 끝낸다. 하루 서버 처리 횟수도 쓰지 않는다.
  const LOCAL_BYTES = 120 * 1024 * 1024;
  const askAgain = message => Object.assign(new Error(message), { askAgain: true });

  // 브라우저에서 먼저 해 보고, 너무 크거나 다루지 못하는 파일이면 서버에 맡긴다.
  // 쪽 번호나 암호처럼 사람이 고쳐야 하는 문제는 서버로 넘기지 않고 바로 알린다.
  async function localFirst(files, local, remote) {
    if (files.reduce((sum, file) => sum + file.size, 0) > LOCAL_BYTES) return remote();
    try {
      return await local();
    } catch (error) {
      if (error.askAgain) throw error;
      return remote();
    }
  }

  async function copyPages(files, choose, progress) {
    const { PDFDocument } = await library('pdfLib');
    const output = await PDFDocument.create();
    for (const [index, file] of files.entries()) {
      progress(index / files.length * 100, files.length > 1 ? `파일 ${files.length}개 중 ${index + 1}개째를 잇고 있습니다.` : '고른 쪽을 옮기고 있습니다.');
      const source = await loadPdfLib(file);
      (await output.copyPages(source, choose(source.getPageIndices()))).forEach(page => output.addPage(page));
    }
    return pdfBlob(await output.save({ addDefaultPage: false, updateFieldAppearances: false }));
  }

  // '1-3, 5'를 0부터 세는 쪽 번호로 바꾼다. 적은 순서를 지키고 겹친 쪽은 한 번만 넣는다.
  function pickPages(text, count) {
    const picked = new Set();
    for (const part of text.split(',').map(item => item.trim())) {
      const [, first, last = first] = part.match(/^(\d+)\s*(?:-\s*(\d+))?$/) || [];
      const [from, to] = [Number(first), Number(last)];
      if (!(from >= 1 && to >= from)) throw askAgain(`쪽 번호를 다시 확인해 주세요: ${part || '빈칸'}`);
      if (to > count) throw askAgain(`이 PDF는 ${count}쪽까지 있습니다.`);
      for (let page = from; page <= to; page += 1) picked.add(page - 1);
    }
    return [...picked];
  }

  // 0부터 센 쪽들을 새 PDF로 옮긴다. '페이지 골라 저장'과 '컬러·흑백 쪽 나누기'가 함께 쓴다.
  function takePages(file, choose, progress) {
    const list = Array.isArray(choose) ? choose : null;
    const pages = list ? list.map(page => page + 1).join(',') : choose;
    return localFirst([file], () => copyPages([file], all => list || pickPages(pages, all.length), progress), () => jobs.run('extract', file, { pages }, progress));
  }

  // 서버에 맡기고 결과를 저장하는 도구의 공통 흐름
  async function serverRun(panel, id, input, params, suffix, text) {
    const output = await jobs.run(id, input, params, panel.progress);
    panel.done({ output, name: `${baseName(panel.file)}_${suffix}.pdf`, text });
  }

  function merge(host) {
    create(host, {
      max: 10, min: 2, totalMB: 800, order: true, drop: 'PDF 여러 개 올리기', limit: '10개, 모두 합쳐 800MB까지 됩니다.', run: 'PDF 합치기',
      note: '모두 합쳐 120MB까지는 이 컴퓨터 안에서 처리합니다. 더 큰 파일만 서버로 보냅니다.',
      empty: ['합칠 PDF를 두 개 이상 올려 주세요', '목록의 위에서부터 차례로 이어집니다.'],
      onRun: async panel => {
        const { files } = panel;
        const output = await localFirst(files, () => copyPages(files, pages => pages, panel.progress), () => jobs.run('merge', files, {}, panel.progress));
        panel.done({ output, name: `합친_PDF_${files.length}개.pdf`, text: `파일 ${files.length}개를 한 파일로 합쳤습니다.` });
      }
    });
  }

  function extract(host) {
    create(host, {
      limit: '500MB까지 됩니다.', run: '골라 저장하기',
      fields: field('저장할 쪽', '<input data-opt="pages" type="text" inputmode="text" placeholder="예: 1-3, 5" autocomplete="off">'),
      note: '쉼표로 나누고, 이어진 쪽은 줄표로 적습니다. 1-3, 5는 1·2·3·5쪽입니다.',
      empty: ['저장할 쪽 번호를 적어 주세요', '고른 쪽만 새 PDF로 저장합니다. 원본은 그대로입니다.'],
      ready: panel => /^[\d\s,-]*\d[\d\s,-]*$/.test(panel.value('pages')),
      onRun: async panel => {
        const { file } = panel;
        const pages = panel.value('pages').replace(/\s+/g, '');
        const output = await takePages(file, pages, panel.progress);
        panel.done({ output, name: `${baseName(file)}_골라저장.pdf`, text: `${pages}쪽을 새 파일로 저장했습니다.` });
      }
    });
  }

  // 페이지를 눈으로 보면서 순서·방향을 바꾸고 뺀다. 브라우저 안에서만 처리한다.
  function organize(host) {
    let pages = [];
    let turn = 0;
    const panel = create(host, {
      maxMB: 200, limit: '200MB, 120쪽까지 됩니다.', run: '정리한 PDF 저장',
      note: '파일은 이 컴퓨터 안에서만 처리합니다.',
      empty: ['PDF를 올리면 모든 쪽이 펼쳐집니다', '끌어서 순서를 바꾸고, 돌리거나 뺄 수 있습니다.'],
      ready: () => pages.some(page => !page.removed),
      onFiles: async ({ file }) => {
        const mine = ++turn;
        pages = [];
        if (!file) return;
        try {
          panel.progress(null, '쪽을 펼치고 있습니다.');
          const pdf = await openPdf(file);
          try {
            if (pdf.numPages > 120) throw new Error('120쪽까지 정리할 수 있습니다. 파일을 나누어 올려 주세요.');
            const next = [];
            for (let number = 1; number <= pdf.numPages; number += 1) {
              const page = await pdf.getPage(number);
              const base = page.getViewport({ scale: 1 });
              const view = page.getViewport({ scale: 260 / Math.max(base.width, base.height) });
              const canvas = document.createElement('canvas');
              canvas.width = Math.ceil(view.width);
              canvas.height = Math.ceil(view.height);
              await page.render({ canvasContext: canvas.getContext('2d'), viewport: view }).promise;
              if (mine !== turn) return;
              next.push({ source: number - 1, rotation: 0, removed: false, canvas });
              panel.progress(number / pdf.numPages * 100, `${pdf.numPages}쪽 중 ${number}쪽을 펼쳤습니다.`);
            }
            pages = next;
          } finally {
            pdf.destroy();
          }
          draw();
          panel.sync();
        } catch (error) {
          if (mine !== turn) return;
          panel.empty();
          panel.status(error.message, true);
        }
      },
      onRun: async current => {
        const source = await loadPdfLib(current.file);
        const { PDFDocument, degrees } = await library('pdfLib');
        const output = await PDFDocument.create();
        const kept = pages.filter(page => !page.removed);
        const copied = await output.copyPages(source, kept.map(page => page.source));
        copied.forEach((page, index) => {
          if (kept[index].rotation) page.setRotation(degrees((page.getRotation().angle + kept[index].rotation) % 360));
          output.addPage(page);
        });
        const blob = pdfBlob(await output.save());
        save(blob, `${baseName(current.file)}_정리.pdf`);
        current.status(`${kept.length}쪽짜리 PDF로 저장했습니다.`);
      }
    });

    function draw(focus) {
      const grid = document.createElement('ol');
      grid.className = 'pt-pages';
      let from = -1;
      pages.forEach((page, index) => {
        const card = document.createElement('li');
        card.draggable = true;
        card.classList.toggle('removed', page.removed);
        card.innerHTML = `<div class="pt-thumb"></div><div class="pt-page-name"><b>${index + 1}</b>${page.source === index ? '' : `<small>원본 ${page.source + 1}쪽</small>`}</div><div class="pt-page-tools"><button type="button" data-act="left" aria-label="${index + 1}쪽 앞으로">←</button><button type="button" data-act="right" aria-label="${index + 1}쪽 뒤로">→</button><button type="button" data-act="turn" aria-label="${index + 1}쪽 오른쪽으로 돌리기">↻</button><button type="button" data-act="drop" aria-label="${index + 1}쪽 ${page.removed ? '되살리기' : '빼기'}">${page.removed ? '되살리기' : '빼기'}</button></div>`;
        page.canvas.style.transform = page.rotation ? `rotate(${page.rotation}deg)${page.rotation % 180 ? ` scale(${Math.min(page.canvas.width, page.canvas.height) / Math.max(page.canvas.width, page.canvas.height)})` : ''}` : '';
        card.querySelector('.pt-thumb').append(page.canvas);
        card.querySelector('[data-act="left"]').disabled = index === 0;
        card.querySelector('[data-act="right"]').disabled = index === pages.length - 1;
        card.addEventListener('click', event => {
          const act = event.target.closest('button')?.dataset.act;
          if (!act) return;
          if (act === 'left') swap(index, index - 1);
          if (act === 'right') swap(index, index + 1);
          if (act === 'turn') page.rotation = (page.rotation + 90) % 360;
          if (act === 'drop') page.removed = !page.removed;
          draw([act === 'left' ? index - 1 : act === 'right' ? index + 1 : index, act]);
          panel.sync();
        });
        card.addEventListener('dragstart', event => { from = index; event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', String(index)); event.stopPropagation(); });
        card.addEventListener('dragover', event => { if (from < 0) return; event.preventDefault(); event.stopPropagation(); card.classList.add('over'); });
        card.addEventListener('dragleave', () => card.classList.remove('over'));
        card.addEventListener('dragend', () => { from = -1; });
        card.addEventListener('drop', event => { if (from < 0) return; event.preventDefault(); event.stopPropagation(); swap(from, index); from = -1; draw(); });
        grid.append(card);
      });
      panel.show(grid);
      if (focus) grid.children[focus[0]]?.querySelector(`[data-act="${focus[1]}"]`)?.focus();
    }

    function swap(from, to) {
      if (to < 0 || to >= pages.length) return;
      pages.splice(to, 0, pages.splice(from, 1)[0]);
    }
  }

  // output은 Blob이거나 서버가 돌려준 {download_url, filename}이다.
  function save(output, name) {
    const link = document.createElement('a');
    const local = output instanceof Blob;
    link.href = local ? URL.createObjectURL(output) : output.download_url;
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    if (local) setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  }

  function removeBlank(host) {
    create(host, {
      limit: '500MB까지 됩니다.', run: '빈 페이지 지우기',
      note: '글자, 선, 주석이 있거나 진한 점이 하나라도 있는 쪽은 남겨 둡니다.',
      empty: ['스캔 문서의 빈 쪽을 찾아 지웁니다', '빈 쪽을 뺀 새 PDF로 저장합니다.'],
      onRun: panel => serverRun(panel, 'remove-blank', panel.file, {}, '빈페이지제거', '빈 쪽을 뺀 새 PDF입니다.')
    });
  }

  function rotate(host) {
    create(host, {
      maxMB: 120, limit: '120MB까지 됩니다.', run: '돌려서 저장',
      fields: field('돌리는 방향', `<select data-opt="angle">${option(90, '오른쪽으로 90°')}${option(180, '180° 뒤집기')}${option(270, '왼쪽으로 90°')}</select>`),
      note: '파일은 이 컴퓨터 안에서만 처리합니다. 쪽마다 다르게 돌리려면 ‘페이지 보며 정리’를 쓰세요.',
      empty: ['모든 쪽을 한 번에 돌립니다', '화질은 그대로입니다.'],
      onRun: async panel => {
        const angle = Number(panel.value('angle'));
        const doc = await loadPdfLib(panel.file);
        const { degrees } = await library('pdfLib');
        doc.getPages().forEach(page => page.setRotation(degrees((page.getRotation().angle + angle) % 360)));
        panel.done({ output: pdfBlob(await doc.save({ updateFieldAppearances: false })), name: `${baseName(panel.file)}_회전${angle}.pdf`, text: `${doc.getPageCount()}쪽을 모두 돌렸습니다.` });
      }
    });
  }

  function reverse(host) {
    create(host, {
      maxMB: 120, limit: '120MB까지 됩니다.', run: '거꾸로 저장',
      note: '파일은 이 컴퓨터 안에서만 처리합니다.',
      empty: ['마지막 쪽부터 첫 쪽 순서로 바꿉니다', '거꾸로 스캔했거나 뒤집어 쌓이는 프린터에 쓸 때 편합니다.'],
      onRun: async panel => {
        const source = await loadPdfLib(panel.file);
        const { PDFDocument } = await library('pdfLib');
        const output = await PDFDocument.create();
        const pages = await output.copyPages(source, source.getPageIndices().reverse());
        pages.forEach(page => output.addPage(page));
        panel.done({ output: pdfBlob(await output.save({ updateFieldAppearances: false })), name: `${baseName(panel.file)}_거꾸로.pdf`, text: `${pages.length}쪽의 순서를 거꾸로 바꿨습니다.` });
      }
    });
  }

  // WebP는 pdf-lib가 바로 읽지 못해 PNG로 바꿔 넣는다.
  async function webpToPng(file) {
    const url = URL.createObjectURL(file);
    try {
      const picture = new Image();
      await new Promise((resolve, reject) => { picture.onload = resolve; picture.onerror = () => reject(new Error(`${file.name}: 이미지를 열 수 없습니다.`)); picture.src = url; });
      if (picture.naturalWidth * picture.naturalHeight > 25000000) throw new Error(`${file.name}: 이미지가 너무 큽니다. 2,500만 화소까지 됩니다.`);
      const canvas = document.createElement('canvas');
      canvas.width = picture.naturalWidth;
      canvas.height = picture.naturalHeight;
      canvas.getContext('2d').drawImage(picture, 0, 0);
      return canvas.toDataURL('image/png');
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  function imageToPdf(host) {
    create(host, {
      kind: 'image', max: 20, maxMB: 50, order: true, drop: '이미지 올리기', limit: 'JPG·PNG·WebP 20장, 한 장에 50MB까지 됩니다.', run: 'PDF 만들기',
      fields: field('페이지 크기', `<select data-opt="size">${option('a4', 'A4에 맞추기')}${option('auto', '이미지 크기 그대로')}</select>`),
      note: '파일은 이 컴퓨터 안에서만 처리합니다.',
      empty: ['이미지 한 장이 한 쪽이 됩니다', '목록의 순서대로 PDF에 들어갑니다.'],
      onRun: async panel => {
        const { PDFDocument } = await library('pdfLib');
        const doc = await PDFDocument.create();
        for (const [index, file] of panel.files.entries()) {
          panel.progress(index / panel.files.length * 100, `${panel.files.length}장 중 ${index + 1}장째를 넣고 있습니다.`);
          const type = `${file.type} ${file.name}`.toLowerCase();
          const image = /webp/.test(type) ? await doc.embedPng(await webpToPng(file))
            : /png/.test(type) ? await doc.embedPng(await file.arrayBuffer()) : await doc.embedJpg(await file.arrayBuffer());
          if (panel.value('size') === 'a4') {
            const wide = image.width > image.height;
            const [width, height] = wide ? [841.89, 595.28] : [595.28, 841.89];
            const scale = Math.min((width - 40) / image.width, (height - 40) / image.height, 1);
            doc.addPage([width, height]).drawImage(image, { x: (width - image.width * scale) / 2, y: (height - image.height * scale) / 2, width: image.width * scale, height: image.height * scale });
          } else {
            doc.addPage([image.width, image.height]).drawImage(image, { x: 0, y: 0, width: image.width, height: image.height });
          }
        }
        panel.done({ output: pdfBlob(await doc.save()), name: `${baseName(panel.file)}${panel.files.length > 1 ? `_외${panel.files.length - 1}장` : ''}.pdf`, text: `이미지 ${panel.files.length}장을 PDF로 만들었습니다.` });
      }
    });
  }

  function pdfToImage(host) {
    create(host, {
      maxMB: 200, limit: '200MB까지 됩니다.', run: '이미지로 바꾸기',
      fields: `<div class="pt-row">${field('형식', `<select data-opt="format">${option('png', 'PNG')}${option('jpg', 'JPG')}</select>`)}${field('해상도', `<select data-opt="dpi">${option(96, '96dpi 화면용')}${option(150, '150dpi 보통', true)}${option(200, '200dpi 선명')}${option(300, '300dpi 인쇄용')}</select>`)}</div>`,
      note: '모든 쪽을 이미지로 만들어 압축 파일(ZIP) 하나로 저장합니다. 파일은 이 컴퓨터 안에서만 처리합니다.',
      empty: ['PDF의 쪽마다 이미지를 만듭니다', '여러 장은 ZIP 하나로 묶어 저장합니다.'],
      onRun: async panel => {
        const Zip = await library('zip');
        const pdf = await openPdf(panel.file);
        try {
          const zip = new Zip();
          const format = panel.value('format');
          const scale = Number(panel.value('dpi')) / 72;
          const canvas = document.createElement('canvas');
          for (let number = 1; number <= pdf.numPages; number += 1) {
            panel.progress((number - 1) / pdf.numPages * 100, `${pdf.numPages}쪽 중 ${number}쪽을 바꾸고 있습니다.`);
            const page = await pdf.getPage(number);
            const view = page.getViewport({ scale });
            canvas.width = Math.ceil(view.width);
            canvas.height = Math.ceil(view.height);
            const context = canvas.getContext('2d');
            context.fillStyle = '#fff';
            context.fillRect(0, 0, canvas.width, canvas.height);
            await page.render({ canvasContext: context, viewport: view }).promise;
            const blob = await new Promise((resolve, reject) => canvas.toBlob(image => (image ? resolve(image) : reject(new Error('쪽이 너무 커서 이미지로 만들지 못했습니다. 해상도를 낮춰 주세요.'))), format === 'png' ? 'image/png' : 'image/jpeg', 0.92));
            zip.file(`${baseName(panel.file)}_${String(number).padStart(3, '0')}.${format}`, blob);
          }
          canvas.width = canvas.height = 1;
          panel.progress(null, '한 파일로 묶고 있습니다.');
          panel.done({ output: await zip.generateAsync({ type: 'blob' }), name: `${baseName(panel.file)}_이미지.zip`, text: `${pdf.numPages}쪽을 ${format.toUpperCase()}로 바꿨습니다.` });
        } finally {
          pdf.destroy();
        }
      }
    });
  }

  // PDF 안에 글자 정보가 있을 때만 된다. 스캔 이미지는 글자 읽기(OCR)를 쓴다.
  function text(host) {
    create(host, {
      maxMB: 120, limit: '120MB까지 됩니다.', run: '글자 저장하기',
      note: '파일은 이 컴퓨터 안에서만 처리합니다. 스캔한 문서는 ‘스캔 글자 읽기’를 쓰세요.',
      empty: ['PDF의 글자를 메모장 파일로 저장합니다', '저장하기 전에 여기서 내용을 볼 수 있습니다.'],
      onRun: async panel => {
        const pdf = await openPdf(panel.file);
        try {
          const pages = [];
          let letters = 0;
          for (let number = 1; number <= pdf.numPages; number += 1) {
            panel.progress((number - 1) / pdf.numPages * 100, `${pdf.numPages}쪽 중 ${number}쪽을 읽고 있습니다.`);
            const content = await (await pdf.getPage(number)).getTextContent();
            const lines = new Map();
            for (const item of content.items) {
              if (typeof item.str !== 'string') continue;
              const y = Math.round(Number(item.transform?.[5] || 0) * 2) / 2;
              lines.set(y, [...(lines.get(y) || []), { x: Number(item.transform?.[4] || 0), text: item.str }]);
            }
            const body = [...lines].sort((a, b) => b[0] - a[0]).map(([, items]) => items.sort((a, b) => a.x - b.x).map(item => item.text).join(' ').replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
            letters += body.length;
            pages.push(`===== ${number} / ${pdf.numPages}쪽 =====\n${body}`);
          }
          if (!letters) throw new Error('저장할 글자가 없습니다. 스캔한 문서라면 ‘스캔 글자 읽기’를 써 주세요.');
          const output = pages.join('\n\n');
          panel.show(`<pre class="pt-text" tabindex="0" aria-label="읽은 글자">${esc(output.slice(0, 200000))}</pre>`);
          save(new Blob(['\uFEFF', output], { type: 'text/plain;charset=utf-8' }), `${baseName(panel.file)}_글자.txt`);
          panel.status(`${pdf.numPages}쪽에서 ${letters.toLocaleString('ko-KR')}자를 저장했습니다.`);
        } finally {
          pdf.destroy();
        }
      }
    });
  }

  function backgroundCrop(host) {
    const side = (name, label) => field(label, `<input data-opt="${name}" type="number" min="0" max="100" step="0.5" value="0">`);
    create(host, {
      limit: '500MB, 300쪽까지 됩니다.', run: '배경·여백 지우기',
      fields: `${field('배경 지우기', `<select data-opt="strength">${option('none', '여백만 지우기 (화질 그대로)')}${option('light', '약하게')}${option('medium', '보통', true)}${option('strong', '강하게')}</select>`)}
        ${field('해상도', `<select data-opt="dpi">${option(160, '160dpi 보통')}${option(300, '300dpi 인쇄용')}${option(600, '600dpi 아주 선명')}</select>`)}
        <h3>하얗게 지울 가장자리 (mm)</h3><div class="pt-row four">${side('top', '위')}${side('bottom', '아래')}${side('left', '왼쪽')}${side('right', '오른쪽')}</div>`,
      note: '배경을 지우면 쪽 전체가 이미지로 바뀌어 글자를 고르거나 고칠 수 없습니다. 여백만 지우면 원래 글자와 그림이 그대로 남습니다.',
      empty: ['누런 바탕과 가장자리 얼룩을 지웁니다', '해상도가 높을수록 한 번에 처리할 수 있는 쪽이 줄어듭니다.'],
      onRun: panel => {
        const params = { strength: panel.value('strength'), dpi: Number(panel.value('dpi')) };
        for (const name of ['top', 'bottom', 'left', 'right']) {
          const value = Number(panel.value(name) || 0);
          if (!(value >= 0 && value <= 100)) throw new Error('가장자리는 0~100mm로 적어 주세요.');
          params[`margin_${name}_mm`] = value;
        }
        return serverRun(panel, 'background-crop', panel.file, params, '배경여백정리', '배경과 여백을 정리한 새 PDF입니다.');
      }
    });
  }

  const MARKS = { fail: ['bad', '문제'], warning: ['warn', '확인'], pass: ['ok', '정상'] };

  // 파일마다 검사 결과를 문제가 큰 것부터 보여 준다.
  function preflight(host) {
    create(host, {
      max: 10, totalMB: 800, limit: '10개, 한 파일은 500MB까지 됩니다.', run: '파일 검사하기',
      note: '해상도, 글꼴, 색상, 도련, 쪽 크기를 살펴봅니다. 파일은 바뀌지 않습니다.',
      empty: ['인쇄하기 전에 문제가 될 만한 곳을 찾습니다', '여러 파일을 한 번에 검사할 수 있습니다.'],
      onRun: async panel => {
        const reports = [];
        for (const [index, file] of panel.files.entries()) {
          panel.progress(panel.files.length > 1 ? index / panel.files.length * 100 : null, panel.files.length > 1 ? `${panel.files.length}개 중 ${index + 1}번째 파일을 검사하고 있습니다.` : '파일을 검사하고 있습니다.');
          try {
            reports.push({ file, report: await window.apiPreflightCheck(file) });
          } catch (error) {
            reports.push({ file, error: error.message });
          }
        }
        panel.show(`<div class="pt-reports">${reports.map(reportCard).join('')}</div>`);
        const failed = reports.filter(item => item.error).length;
        panel.status(failed ? `${failed}개 파일은 검사하지 못했습니다.` : '검사를 마쳤습니다.', failed > 0);
      }
    });
  }

  // 어느 쪽을 봐야 하는지 이어진 쪽은 묶어서 적는다. 예: 1~3, 7쪽
  function pages({ severity, page_refs: refs }) {
    if (severity === 'pass' || !refs?.length) return '';
    const groups = [];
    for (const page of [...refs].sort((a, b) => a - b)) {
      const last = groups.at(-1);
      if (last && page === last[1] + 1) last[1] = page; else groups.push([page, page]);
    }
    return `<p class="pt-where">${groups.slice(0, 12).map(([from, to]) => (from === to ? from : `${from}~${to}`)).join(', ')}${groups.length > 12 ? ' …' : ''}쪽</p>`;
  }

  function reportCard({ file, report, error }) {
    if (error) return `<article class="pt-report"><header><strong>${esc(file.name)}</strong></header><p class="pt-report-error">${esc(error)}</p></article>`;
    const order = ['fail', 'warning', 'pass'];
    const checks = [...(report.checks || [])].map(item => ({ ...item, severity: MARKS[item.severity] ? item.severity : 'pass' })).sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity));
    const count = severity => checks.filter(item => item.severity === severity).length;
    const row = item => `<li class="${MARKS[item.severity][0]}"><i>${MARKS[item.severity][1]}</i><div><strong>${esc(item.label || '검사 항목')}</strong><p>${esc(item.detail || '')}</p>${pages(item)}</div></li>`;
    const open = checks.filter(item => item.severity !== 'pass');
    const good = checks.filter(item => item.severity === 'pass');
    return `<article class="pt-report"><header><strong>${esc(report.filename || file.name)}</strong><span>${Number(report.page_count || 0)}쪽 · ${size(file.size)}</span><p><b class="bad">문제 ${count('fail')}</b><b class="warn">확인 ${count('warning')}</b><b class="ok">정상 ${count('pass')}</b></p></header>
      ${open.length ? `<ul>${open.map(row).join('')}</ul>` : '<p class="pt-report-good">문제가 될 만한 곳을 찾지 못했습니다.</p>'}
      ${good.length ? `<details><summary>정상 항목 ${good.length}개</summary><ul>${good.map(row).join('')}</ul></details>` : ''}</article>`;
  }

  function compress(host) {
    create(host, {
      limit: '500MB까지 됩니다.', run: '용량 줄이기',
      fields: field('화질', `<select data-opt="quality">${option('low', '용량을 가장 작게')}${option('medium', '용량과 화질을 고르게', true)}${option('high', '화질을 선명하게')}</select>`),
      note: '쪽마다 이미지로 다시 만들어 줄입니다. 그래서 글자를 고르거나 검색할 수 없게 됩니다. 인쇄할 파일은 작은 글자를 확대해 확인해 주세요.',
      empty: ['메일이나 메신저로 보내기 좋게 줄입니다', '사진이 많은 파일일수록 많이 줄어듭니다. 원본은 그대로입니다.'],
      onRun: async panel => {
        const output = await jobs.run('compress', panel.file, { quality: panel.value('quality') }, panel.progress);
        const after = output.size || output.size_bytes;
        if (after >= panel.file.size) {
          panel.empty();
          panel.status(`이미 작은 파일이라 더 줄지 않습니다(${size(panel.file.size)} → ${size(after)}). 저장하지 않았습니다.`, true);
          return;
        }
        panel.done({ output, name: `${baseName(panel.file)}_압축.pdf`, text: after ? `${size(panel.file.size)} → ${size(after)}` : '용량을 줄인 새 PDF입니다.' });
      }
    });
  }

  function repair(host) {
    create(host, {
      limit: '500MB까지 됩니다.', run: '파일 고치기',
      note: '열리지 않거나 일부 쪽이 깨지는 PDF를 다시 저장해 살립니다. 그대로 옮길 수 없는 쪽은 이미지로 바꿔 넣습니다.',
      empty: ['열리지 않는 PDF를 다시 살립니다', '손상이 심하면 고치지 못할 수 있습니다.'],
      onRun: async panel => {
        panel.progress(null, '파일을 고치고 있습니다.');
        const output = await window.apiPreflightFix(panel.file, { onStatus: () => panel.progress(null, '파일을 고치고 있습니다.') });
        panel.done({ output, name: `${baseName(panel.file)}_복구.pdf`, text: '다시 저장한 PDF입니다. 모든 쪽이 제대로 보이는지 확인해 주세요.' });
      }
    });
  }

  function encrypt(host) {
    create(host, {
      limit: '500MB까지 됩니다.', run: '암호 걸기',
      fields: `${field('새 암호', '<input data-opt="password" type="password" minlength="4" maxlength="32" placeholder="4~32자" autocomplete="new-password">')}${field('한 번 더', '<input data-opt="again" type="password" maxlength="32" autocomplete="new-password">')}`,
      note: '암호를 잊으면 파일을 열 수 없습니다. 따로 적어 두세요. 빈칸도 암호에 들어갑니다.',
      empty: ['암호를 알아야만 열 수 있게 합니다', 'AES-256 방식으로 잠급니다.'],
      ready: panel => Boolean(panel.value('password') && panel.value('again')),
      onRun: panel => {
        const password = panel.value('password');
        if (password.length < 4) throw new Error('암호는 4자 이상 적어 주세요.');
        if (password !== panel.value('again')) throw new Error('두 암호가 서로 다릅니다.');
        return serverRun(panel, 'encrypt', panel.file, { password }, '암호설정', '이제 암호를 넣어야 열립니다.');
      }
    });
  }

  function decrypt(host) {
    create(host, {
      limit: '500MB까지 됩니다.', run: '암호 풀기',
      fields: field('지금 암호', '<input data-opt="password" type="password" placeholder="파일을 열 때 쓰는 암호" autocomplete="off">'),
      note: '암호를 모르는 파일은 풀 수 없습니다. 열 때는 암호를 묻지 않고 인쇄·복사만 막힌 파일은 암호를 비워 두세요.',
      empty: ['암호 없이 열리는 새 PDF를 만듭니다', '원본의 암호는 그대로입니다.'],
      onRun: panel => serverRun(panel, 'decrypt', panel.file, { password: panel.value('password') }, '암호해제', '이제 암호 없이 열립니다.')
    });
  }

  // group은 왼쪽 도구 막대의 이름표다. 그림은 24칸짜리 선 그림이다.
  const TOOLS = [
    { id: 'merge', group: 'pages', name: 'PDF 합치기', text: '여러 PDF를 한 파일로 묶습니다.', icon: 'M12 5v14M5 12h14', mount: merge },
    { id: 'extract', group: 'pages', name: '페이지 골라 저장', text: '필요한 쪽만 새 파일로 저장합니다.', icon: 'M5 3h9l5 5v13H5zM9 13l2.5 2.5L16 11', mount: extract },
    { id: 'organize', group: 'pages', name: '페이지 보며 정리', text: '쪽을 보면서 순서를 바꾸고 돌리고 뺍니다.', icon: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z', mount: organize },
    { id: 'remove-blank', group: 'pages', name: '빈 페이지 지우기', text: '스캔 문서의 빈 쪽을 찾아 지웁니다.', icon: 'M5 3h9l5 5v13H5zM9 14h6', mount: removeBlank },
    { id: 'rotate', group: 'pages', name: '전체 페이지 돌리기', text: '모든 쪽을 한 번에 돌립니다.', icon: 'M19.5 12a7.5 7.5 0 1 1-2.4-5.5M19.5 4v4.5H15', mount: rotate },
    { id: 'reverse', group: 'pages', name: '순서 거꾸로', text: '마지막 쪽부터 첫 쪽 순서로 바꿉니다.', icon: 'M8 4v16M4.5 16.5 8 20l3.5-3.5M16 20V4M12.5 7.5 16 4l3.5 3.5', mount: reverse },
    { id: 'image-to-pdf', group: 'convert', name: '이미지를 PDF로', text: 'JPG·PNG·WebP를 PDF 한 파일로 만듭니다.', icon: 'M4 4h16v16H4zM4 16l5-5 4 4 2.5-2.5L20 17M15 8.5h.01', mount: imageToPdf },
    { id: 'pdf-to-image', group: 'convert', name: 'PDF를 이미지로', text: '쪽마다 PNG나 JPG로 저장합니다.', icon: 'M5 3h9l5 5v13H5zM8 17l3-3.5 2 2 3-3.5', mount: pdfToImage },
    { id: 'ocr', group: 'convert', name: '스캔 글자 읽기', text: '스캔 문서를 검색되는 PDF로 만듭니다(OCR).', icon: 'M8 4H4v4M16 4h4v4M8 20H4v-4M16 20h4v-4M8 9h8M12 9v7', mount: host => window.PdfOcrTool.mount(host) },
    { id: 'text', group: 'convert', name: '글자만 저장', text: 'PDF의 글자를 메모장 파일(TXT)로 저장합니다.', icon: 'M5 3h9l5 5v13H5zM8.5 12h7M8.5 16h7', mount: text },
    { id: 'background-crop', group: 'print', name: '배경·여백 지우기', text: '누런 바탕과 가장자리를 하얗게 지웁니다.', icon: 'M4 4h16v16H4zM8 8h8v8H8z', mount: backgroundCrop },
    { id: 'scan', group: 'print', name: '스캔 깨끗하게', text: '얼룩과 기울기를 고쳐 다시 인쇄할 수 있게 합니다.', icon: 'M4 12h16M6 8V4h12v4M6 16v4h12v-4', mount: host => window.PdfScanTool.mount(host) },
    { id: 'auto-fix', group: 'print', name: '인쇄 문제 고치기', text: '색상·글꼴·도련 문제를 고치고 전후를 견줍니다.', icon: 'M14.5 6.5a4.5 4.5 0 0 0-6 5.6L3.5 17l3.5 3.5 4.9-5a4.5 4.5 0 0 0 5.6-6l-3 2-2.5-2.5z', mount: host => window.PdfPrintFixTool.mount(host) },
    { id: 'tile', group: 'print', name: '크게 나눠 찍기', text: '큰 도면·포스터를 A4·A3 여러 장으로 나눕니다.', icon: 'M4 4h16v16H4zM12 4v16M4 12h16', mount: host => window.PdfTilingTool.mount(host) },
    { id: 'color-pages', group: 'print', name: '컬러·흑백 쪽 나누기', text: '컬러가 몇 쪽인지 세고 따로 저장합니다.', icon: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 4v16M12 8.5h6.8M12 12h8M12 15.5h6.8', mount: host => window.PdfColorPagesTool.mount(host) },
    { id: 'preflight', group: 'check', name: 'PDF 검사', text: '인쇄 전에 문제가 될 곳을 찾습니다.', icon: 'M5 3.5h14v17H5zM8.5 12.5l2.5 2.5 4.5-5.5', mount: preflight },
    { id: 'compress', group: 'check', name: '용량 줄이기', text: '보내기 좋게 파일을 작게 만듭니다.', icon: 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5', mount: compress },
    { id: 'repair', group: 'check', name: '손상된 PDF 고치기', text: '열리지 않는 PDF를 다시 살립니다.', icon: 'M5 3h9l5 5v13H5zM12 11v6M9 14h6', mount: repair },
    { id: 'encrypt', group: 'check', name: '암호 걸기', text: '암호를 알아야 열 수 있게 합니다.', icon: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3', mount: encrypt },
    { id: 'decrypt', group: 'check', name: '암호 풀기', text: '암호 없이 열리는 PDF로 저장합니다.', icon: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 6.8-1.2', mount: decrypt }
  ];

  window.PdfSuiteTools = Object.freeze({ list: Object.freeze(TOOLS), save, takePages });
})();
