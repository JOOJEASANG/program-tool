/* content-preflight.js — 올린 파일의 내용을 읽어 인쇄에 문제가 될 곳을 찾는다.
   글자 위치는 여기서, 색상·글꼴·사진 해상도·투명 효과는 ‘PDF 검사’와 같은 서버 기능으로 확인한다. */
'use strict';

(() => {
  const PDFJS_VERSION = '3.11.174';
  const PDFJS_SRC = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VERSION}/build/pdf.min.js`;
  const PDFJS_WORKER = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VERSION}/build/pdf.worker.min.js`;
  const MAX_DEEP_PDF_BYTES = 80 * 1024 * 1024;
  const MAX_ANALYSIS_PAGES = 24;
  const PDF_MM_TOLERANCE = 0.8;
  const FOLD_TEXT_TOLERANCE_MM = 1.5;

  const MAX_SERVER_CHECK_BYTES = 20 * 1024 * 1024;
  const SERVER_CHECK_IDS = ['color_mode', 'font_embed', 'dpi', 'transparency'];
  const MIN_DPI_PASS = 300;
  const MIN_DPI_WARN = 150;

  // 파일마다 한 번만 읽는다. 앞면과 뒷면을 번갈아 볼 때 다시 확인하지 않는다.
  let results = new WeakMap();
  let reading = new WeakMap();
  let currentFile = null;
  let lastCounts = null;
  let pdfLoaderPromise = null;
  let refreshTimer = 0;

  const $ = (id) => document.getElementById(id);
  const n = (id) => Number.parseFloat($(id)?.value || '0') || 0;
  const mm = (points) => Number(points || 0) * 25.4 / 72;
  const core = () => {
    try { return typeof PrintChecker !== 'undefined' ? PrintChecker : null; } catch (_) { return null; }
  };

  function boot() {
    const input = $('fileInput');
    const zone = $('uploadZone');
    if (!input || !$('contentPreflightSection')) return;

    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (file) void analyzeFile(file);
      else reset();
    });
    zone?.addEventListener('drop', (event) => {
      const file = event.dataTransfer?.files?.[0];
      if (file) void analyzeFile(file);
    });

    document.addEventListener('input', onConfigChange, true);
    document.addEventListener('change', onConfigChange, true);
    $('resetBtn')?.addEventListener('click', () => setTimeout(reset, 0));
    $('productGrid')?.addEventListener('click', () => scheduleRefresh(80));
  }

  function onConfigChange(event) {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.closest('#specForm') || ['fileHasBleed', 'invitationFoldType'].includes(target.id)) scheduleRefresh(100);
  }

  function scheduleRefresh(delay = 80) {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(render, delay);
  }

  async function analyzeFile(file) {
    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name || '');
    const isImage = /^image\/(png|jpeg|webp)$/i.test(file.type || '') || /\.(png|jpe?g|webp)$/i.test(file.name || '');
    if (!isPdf && !isImage) return reset();
    currentFile = file;
    if (results.has(file)) return render();
    renderLoading(file);
    if (!reading.has(file)) reading.set(file, readFile(file, isPdf));
    await reading.get(file);
    return render();
  }

  async function readFile(file, isPdf) {
    let result;
    try {
      result = isPdf ? await analyzePdf(file) : await analyzeImage(file);
    } catch (error) {
      console.warn('[print-checker content-preflight] analysis failed', error);
      result = { kind: 'unreadable' };
    }
    if (result.server && file.size > MAX_SERVER_CHECK_BYTES) result.server = { state: 'large' };
    results.set(file, result);
  }

  /* 색상, 글꼴, 사진 해상도는 브라우저에서 바르게 알 수 없다. pdf.js는 CMYK도 RGB로 바꿔서 돌려준다.
     서버 확인은 모두가 나눠 쓰는 하루 처리 횟수를 쓰므로 ‘파일 확인하기’를 눌렀을 때만, 파일마다 한 번 한다. */
  async function checkOnServer() {
    const sides = separateSides();
    await Promise.all((sides ? Object.values(sides) : [currentFile]).filter(Boolean).map(async (file) => {
      await reading.get(file);
      const result = results.get(file);
      if (!['waiting', 'failed'].includes(result?.server?.state)) return;
      result.server = { state: 'loading' };
      render();
      try {
        const report = await window.apiPreflightCheck(file);
        result.server = { state: 'ready', checks: report.checks || [] };
      } catch (error) {
        result.server = { state: 'failed', message: error?.message || '' };
      }
      render();
    }));
  }

  // 앞면과 뒷면을 파일 두 개로 올렸을 때의 두 파일. 아니면 null이다.
  function separateSides() {
    const sides = window.PrintCheckerDuplexUpload?.separateFiles?.();
    return sides && currentFile && [sides.front, sides.back].includes(currentFile) ? sides : null;
  }

  function render() {
    if (currentFile && results.has(currentFile)) renderEvaluation(evaluate());
  }

  async function analyzeImage(file) {
    const url = URL.createObjectURL(file);
    try {
      const image = await imageFromUrl(url);
      return { kind: 'image', widthPx: image.naturalWidth, heightPx: image.naturalHeight, color: await detectImageColor(file) };
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function analyzePdf(file) {
    if (file.size > MAX_DEEP_PDF_BYTES) return { kind: 'pdf', skippedLarge: true };
    const lib = await requirePdfJs();
    const bytes = new Uint8Array(await file.arrayBuffer());
    const task = lib.getDocument({ isEvalSupported:false, data: bytes, disableAutoFetch: true, ...window.PdfReadOptions });
    const doc = await task.promise;
    const pages = [];
    const count = Math.min(doc.numPages, MAX_ANALYSIS_PAGES);
    try {
      for (let pageNumber = 1; pageNumber <= count; pageNumber += 1) {
        const page = await doc.getPage(pageNumber);
        const viewport = page.getViewport({ scale: 1 });
        const text = await page.getTextContent({ disableNormalization: false });
        const boxes = [];
        for (const item of text.items || []) {
          if (!item || !String(item.str || '').trim() || !Array.isArray(item.transform)) continue;
          const box = textItemBox(lib, viewport, item);
          if (box && box.w > 0.15 && box.h > 0.15) boxes.push(box);
        }
        pages.push({ pageNumber, widthMm: mm(viewport.width), heightMm: mm(viewport.height), textBoxes: boxes });
        try { page.cleanup?.(); } catch (_) {}
      }
      return { kind: 'pdf', pageCount: doc.numPages, pages, analyzedPages: count, truncated: doc.numPages > count, server: { state: 'waiting' } };
    } finally {
      try { await doc.destroy?.(); } catch (_) {}
    }
  }

  function textItemBox(lib, viewport, item) {
    try {
      const tx = lib.Util?.transform ? lib.Util.transform(viewport.transform, item.transform) : item.transform;
      const fontHeight = Math.max(0.5, Math.hypot(Number(tx[2]) || 0, Number(tx[3]) || 0));
      const width = Math.max(0, Math.abs(Number(item.width || 0) * Number(viewport.scale || 1)));
      const x = Number(tx[4]) || 0;
      const y = (Number(tx[5]) || 0) - fontHeight;
      return { x: mm(x), y: mm(y), w: mm(width), h: mm(fontHeight), text: String(item.str || '').trim().slice(0, 80) };
    } catch (_) {
      return null;
    }
  }

  async function requirePdfJs() {
    if (window.pdfjsLib?.getDocument) return configurePdfJs(window.pdfjsLib);
    if (!pdfLoaderPromise) {
      pdfLoaderPromise = new Promise((resolve, reject) => {
        const finish = () => window.pdfjsLib?.getDocument ? resolve(configurePdfJs(window.pdfjsLib)) : reject(new Error('PDF.js unavailable'));
        const existing = $('printCheckerPdfJs');
        if (existing) {
          const started = Date.now();
          const timer = setInterval(() => {
            if (window.pdfjsLib?.getDocument) {
              clearInterval(timer); finish();
            } else if (Date.now() - started > 7000) {
              clearInterval(timer); reject(new Error('PDF.js timeout'));
            }
          }, 50);
          existing.addEventListener('load', finish, { once: true });
          existing.addEventListener('error', () => reject(new Error('PDF.js load failed')), { once: true });
          return;
        }
        const script = document.createElement('script');
        script.id = 'printCheckerPdfJs';
        script.src = PDFJS_SRC;
        script.addEventListener('load', finish, { once: true });
        script.addEventListener('error', () => reject(new Error('PDF.js load failed')), { once: true });
        document.head.appendChild(script);
      }).catch((error) => { pdfLoaderPromise = null; throw error; });
    }
    return pdfLoaderPromise;
  }

  function configurePdfJs(lib) {
    if (lib.GlobalWorkerOptions && !lib.GlobalWorkerOptions.workerSrc) lib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
    return lib;
  }

  function imageFromUrl(url) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('image decode failed'));
      image.src = url;
    });
  }

  async function detectImageColor(file) {
    const type = String(file.type || '').toLowerCase();
    if (type === 'image/png' || /\.png$/i.test(file.name || '')) {
      const bytes = new Uint8Array(await file.slice(0, 64).arrayBuffer());
      const colorType = bytes.length > 25 ? bytes[25] : -1;
      if ([2, 3, 6].includes(colorType)) return { family: 'rgb', label: '화면용 색(RGB) PNG' };
      if ([0, 4].includes(colorType)) return { family: 'gray', label: '흑백 PNG' };
      return { family: 'unknown', label: '색상 정보를 읽지 못했습니다.' };
    }
    if (type === 'image/webp' || /\.webp$/i.test(file.name || '')) return { family: 'rgb', label: '화면용 색(RGB) WEBP' };
    if (type === 'image/jpeg' || /\.jpe?g$/i.test(file.name || '')) {
      const bytes = new Uint8Array(await file.slice(0, 512 * 1024).arrayBuffer());
      const components = jpegComponentCount(bytes);
      if (components === 4) return { family: 'cmyk-possible', label: '인쇄용 색(CMYK)으로 보이는 JPEG' };
      if (components === 3) return { family: 'rgb', label: '화면용 색(RGB) JPEG' };
      if (components === 1) return { family: 'gray', label: '흑백 JPEG' };
      return { family: 'unknown', label: '색상 정보를 읽지 못했습니다.' };
    }
    return { family: 'unknown', label: '색상 정보를 읽지 못했습니다.' };
  }

  function jpegComponentCount(bytes) {
    if (bytes.length < 12 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return 0;
    const sof = new Set([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf]);
    let i = 2;
    while (i + 10 < bytes.length) {
      if (bytes[i] !== 0xff) { i += 1; continue; }
      while (i < bytes.length && bytes[i] === 0xff) i += 1;
      const marker = bytes[i];
      i += 1;
      if (marker === 0xd9 || marker === 0xda) break;
      if (marker >= 0xd0 && marker <= 0xd7) continue;
      if (i + 1 >= bytes.length) break;
      const length = (bytes[i] << 8) | bytes[i + 1];
      if (length < 2 || i + length > bytes.length) break;
      if (sof.has(marker) && i + 7 < bytes.length) return bytes[i + 7];
      i += length;
    }
    return 0;
  }

  function config() {
    const state = core()?.getState?.() || {};
    const product = state.product || document.querySelector('.product-card.selected')?.dataset.product || '';
    const spine = n('spine');
    const wing = $('hasWing')?.checked ? n('wingW') : 0;
    const trimW = n('trimW');
    const trimH = n('trimH');
    const netW = product === 'cover' ? trimW * 2 + spine + wing * 2 : trimW;
    return { product, bleed: n('bleed'), safe: n('safeZone'), hasBleed: Boolean($('fileHasBleed')?.checked), trimW, trimH, spine, wing, netW, netH: trimH };
  }

  function evaluate() {
    const cfg = config();
    const sides = separateSides();
    if (!sides) {
      return { title: '자동 인쇄 확인', items: evaluateResult(results.get(currentFile), cfg, '') };
    }
    // 앞면과 뒷면을 따로 올렸으면 두 파일의 결과를 함께 보여 준다.
    const items = Object.entries(sides).flatMap(([side, file]) => (results.has(file)
      ? evaluateResult(results.get(file), cfg, side).map((item) => ({ ...item, label: `${side === 'front' ? '앞면' : '뒷면'} · ${item.label}` }))
      : []));
    return { title: '자동 인쇄 확인', items };
  }

  function evaluateResult(result, cfg, side) {
    const items = [];
    if (result.kind === 'image') evaluateImage(result, cfg, items);
    else if (result.kind === 'pdf') evaluatePdf(result, cfg, items, side);
    else items.push({ status: 'info', label: '파일 내용 확인', detail: '이 파일의 내용은 읽지 못했습니다.', guide: '크기 확인은 그대로 쓸 수 있습니다. 글자와 색상은 눈으로 확인하세요.' });
    return items;
  }

  function evaluateImage(result, cfg, items) {
    items.push({ status: 'pass', label: '이미지 읽기', detail: `${result.widthPx} × ${result.heightPx}px`, guide: '올린 이미지를 미리보기에 놓고 안내선과 견줍니다.' });
    if (cfg.netW > 0 && cfg.netH > 0) {
      const margin = cfg.hasBleed ? cfg.bleed * 2 : 0;
      const fileW = cfg.netW + margin;
      const fileH = cfg.netH + margin;
      const dpiX = result.widthPx / (fileW / 25.4);
      const dpiY = result.heightPx / (fileH / 25.4);
      const effective = Math.min(dpiX, dpiY);
      const status = effective >= MIN_DPI_PASS ? 'pass' : effective >= MIN_DPI_WARN ? 'warn' : 'fail';
      items.push({
        status,
        label: '이미지 해상도',
        detail: `${fileW.toFixed(1)} × ${fileH.toFixed(1)}mm로 인쇄하면 약 ${Math.round(effective)}dpi입니다.`,
        guide: {
          pass: '가까이서 보는 인쇄물에도 충분합니다.',
          warn: '멀리서 보는 포스터에는 쓸 수 있습니다. 작은 글자와 섬세한 사진은 흐릴 수 있습니다.',
          fail: '흐리게 인쇄됩니다. 더 큰 원본을 쓰세요.',
        }[status],
      });
    } else {
      items.push({ status: 'info', label: '이미지 해상도', detail: '완성 크기를 적으면 인쇄했을 때의 해상도를 계산합니다.', guide: '이미지의 픽셀 수만으로는 알 수 없습니다.' });
    }
    const { family, label } = result.color;
    items.push({
      status: family === 'rgb' ? 'warn' : 'info', label: '이미지 색상', detail: label,
      guide: {
        rgb: '인쇄용 색(CMYK)으로 바뀌면서 색이 조금 달라질 수 있습니다.',
        'cmyk-possible': '인쇄용 색(CMYK) 이미지로 보입니다. 인쇄소에 색상 프로파일을 확인하세요.',
        gray: '흑백 이미지입니다.',
      }[family] || '색상은 인쇄소에서 확인하세요.',
    });
    items.push({ status: 'info', label: '이미지 속 글자', detail: '이미지 안의 글자 위치는 알 수 없습니다.', guide: '안내선을 겹쳐 놓고 눈으로 확인하세요.' });
  }

  function evaluatePdf(result, cfg, items, side) {
    if (result.skippedLarge) {
      items.push({ status: 'info', label: '확인 범위', detail: '80MB가 넘어 글자와 색상은 확인하지 않았습니다.', guide: '큰 파일은 크기와 미리보기만 확인합니다. 나머지는 PDF 유틸리티의 ‘PDF 검사’에서 확인하세요.' });
      return;
    }
    const totalText = result.pages.reduce((sum, page) => sum + page.textBoxes.length, 0);
    items.push({
      status: totalText ? 'pass' : 'info',
      label: '글자 읽기',
      detail: totalText ? `${result.analyzedPages}쪽에서 글자 묶음 ${totalText}개를 찾았습니다.` : '읽을 수 있는 글자가 없습니다.',
      guide: totalText ? '이 글자들이 안쪽 여백과 접는 선에 걸리는지 확인합니다.' : '스캔했거나 글자를 윤곽선으로 바꾼 PDF는 글자 위치를 알 수 없으니 눈으로 확인하세요.',
    });
    if (result.truncated) items.push({ status: 'info', label: '확인한 쪽', detail: `전체 ${result.pageCount}쪽 가운데 앞 ${result.analyzedPages}쪽의 글자를 확인했습니다.`, guide: '나머지 쪽의 글자 위치는 따로 확인하세요.' });
    evaluateServer(result.server, items);

    if (!totalText || !cfg.product || cfg.netW <= 0 || cfg.netH <= 0) return;
    const comparable = result.pages.map((page) => ({ page, margin: trimMargin(page, cfg) })).filter((entry) => entry.margin !== null);
    if (!comparable.length) {
      items.push({ status: 'info', label: '글자 위치', detail: '정한 크기와 PDF 크기가 달라 확인하지 못했습니다.', guide: '완성 크기, 도련, 책등을 PDF에 맞추면 글자가 여백에 걸리는지 확인합니다.' });
      return;
    }

    const safe = checkSafeText(comparable, cfg);
    if (safe.checked > 0) {
      items.push({
        status: safe.violations ? 'warn' : 'pass',
        label: cfg.product === 'cover' ? '앞·뒤 표지 안쪽 여백' : '안쪽 여백의 글자',
        detail: safe.violations ? `글자 묶음 ${safe.checked}개 중 ${safe.violations}개가 안쪽 여백에 걸리거나 바깥에 있습니다.` : `글자 묶음 ${safe.checked}개가 모두 안쪽 여백 안에 있습니다.`,
        guide: safe.violations ? '초록 안내선 안쪽으로 글자를 옮기세요.' : '읽을 수 있는 글자를 기준으로 확인했습니다.',
      });
    }

    const folded = comparable.map((entry) => ({ ...entry, lines: foldLines(cfg, side || (entry.page.pageNumber % 2 ? 'front' : 'back')) }));
    if (folded.some((entry) => entry.lines.length)) {
      const overlap = countFoldTextOverlaps(folded);
      items.push({
        status: overlap ? 'warn' : 'pass',
        label: '접는 선의 글자',
        detail: overlap ? `글자 묶음 ${overlap}개가 접는 선에서 ${FOLD_TEXT_TOLERANCE_MM}mm 안쪽에 있습니다.` : '접는 선에 걸린 글자가 없습니다.',
        guide: overlap ? '작은 글자, 연락처, 로고는 접는 선에서 더 떨어뜨리세요.' : '주황 안내선과 글자 위치를 견줬습니다.',
      });
    }
  }

  // ‘PDF 검사’와 같은 결과를 보여 준다. 크기와 여백은 이 화면에서 정한 값으로 따로 확인하므로 빼고 쓴다.
  function evaluateServer(server, items) {
    const label = '색상 · 글꼴 · 사진';
    if (server.state === 'waiting') {
      items.push({ status: 'info', open: true, label, detail: '아직 확인하지 않았습니다.', guide: '‘파일 확인하기’를 누르면 서버로 보내 확인합니다. 보낸 파일은 남기지 않습니다.' });
    } else if (server.state === 'loading') {
      items.push({ status: 'info', pending: true, label, detail: '확인하고 있습니다…', guide: '잠시만 기다려 주세요.' });
    } else if (server.state === 'large') {
      items.push({ status: 'info', open: true, label, detail: '20MB가 넘는 파일은 여기서 확인하지 않습니다.', guide: 'PDF 유틸리티의 ‘PDF 검사’에서 확인하세요.' });
    } else if (server.state === 'failed') {
      items.push({ status: 'info', open: true, label, detail: '확인하지 못했습니다.', guide: `${server.message ? `${server.message} ` : ''}‘파일 확인하기’를 다시 누르거나 PDF 유틸리티의 ‘PDF 검사’에서 확인하세요.` });
    } else {
      const status = { pass: 'pass', warning: 'warn', fail: 'fail' };
      SERVER_CHECK_IDS.forEach((id) => {
        const check = server.checks.find((item) => item.id === id);
        if (!check || !status[check.severity]) return;
        const pages = check.severity === 'pass' ? [] : (check.page_refs || []);
        items.push({
          status: status[check.severity], label: check.label, detail: check.detail,
          guide: pages.length ? `${pages.slice(0, 12).join(', ')}쪽${pages.length > 12 ? ' …' : ''}을 확인하세요.` : '',
        });
      });
    }
  }

  // 이 쪽에 든 도련의 너비. 도련까지 든 크기면 그 너비, 잘라 낸 크기면 0, 정한 크기와 다르면 null이다.
  function trimMargin(page, cfg) {
    const fits = (margin) => Math.abs(page.widthMm - cfg.netW - margin * 2) <= PDF_MM_TOLERANCE
      && Math.abs(page.heightMm - cfg.netH - margin * 2) <= PDF_MM_TOLERANCE;
    if (fits(0)) return 0;
    return fits(cfg.bleed) ? cfg.bleed : null;
  }

  function checkSafeText(entries, cfg) {
    let checked = 0;
    let violations = 0;
    for (const { page, margin } of entries) {
      const trimL = margin;
      const trimT = margin;
      const trimR = page.widthMm - margin;
      const trimB = page.heightMm - margin;
      if (cfg.product === 'cover') {
        const backL = trimL + cfg.wing;
        const backR = backL + cfg.trimW;
        const spineL = backR;
        const spineR = spineL + cfg.spine;
        const frontL = spineR;
        const frontR = frontL + cfg.trimW;
        const backSafe = { l: backL + cfg.safe, t: trimT + cfg.safe, r: backR - cfg.safe, b: trimB - cfg.safe };
        const frontSafe = { l: frontL + cfg.safe, t: trimT + cfg.safe, r: frontR - cfg.safe, b: trimB - cfg.safe };
        for (const box of page.textBoxes) {
          const cx = box.x + box.w / 2;
          if (cx >= backL && cx <= backR) { checked += 1; if (!contains(backSafe, box)) violations += 1; }
          else if (cx >= frontL && cx <= frontR) { checked += 1; if (!contains(frontSafe, box)) violations += 1; }
        }
      } else {
        const safeRect = { l: trimL + cfg.safe, t: trimT + cfg.safe, r: trimR - cfg.safe, b: trimB - cfg.safe };
        for (const box of page.textBoxes) {
          const cx = box.x + box.w / 2;
          const cy = box.y + box.h / 2;
          if (cx < trimL || cx > trimR || cy < trimT || cy > trimB) continue;
          checked += 1;
          if (!contains(safeRect, box)) violations += 1;
        }
      }
    }
    return { checked, violations };
  }

  function contains(rect, box) {
    return box.x >= rect.l && box.y >= rect.t && box.x + box.w <= rect.r && box.y + box.h <= rect.b;
  }

  // 접는 선이 재단선의 왼쪽(x) 또는 위쪽(y)에서 몇 mm에 있는지 돌려준다.
  function foldLines(cfg, side = 'front') {
    if (cfg.product === 'leaflet') {
      const panels = { '2fold': 2, '4fold': 4 }[$('foldType')?.value] || 3;
      return Array.from({ length: panels - 1 }, (_, index) => ({ axis: 'x', at: cfg.trimW * (index + 1) / panels }));
    }
    if (cfg.product === 'invitation') {
      const fold = window.PrintCheckerInvitationDuplexFold?.foldOnSide(side);
      if (fold && fold.type !== 'none') return [{ axis: fold.direction === 'vertical' ? 'x' : 'y', at: fold.position }];
    }
    return [];
  }

  function countFoldTextOverlaps(entries) {
    let count = 0;
    for (const { page, margin, lines } of entries) {
      for (const box of page.textBoxes) {
        const touches = ({ axis, at }) => {
          const start = (axis === 'x' ? box.x : box.y) - margin;
          const end = start + (axis === 'x' ? box.w : box.h);
          return start <= at + FOLD_TEXT_TOLERANCE_MM && end >= at - FOLD_TEXT_TOLERANCE_MM;
        };
        if (lines.some(touches)) count += 1;
      }
    }
    return count;
  }

  function renderLoading(file) {
    const section = $('contentPreflightSection');
    const summary = $('contentPreflightSummary');
    const grid = $('contentPreflightGrid');
    if (!section || !summary || !grid) return;
    lastCounts = null;
    section.hidden = false;
    section.dataset.state = 'loading';
    summary.className = 'content-preflight-summary is-loading';
    summary.textContent = `${file.name || '파일'} 확인하는 중…`;
    grid.replaceChildren();
  }

  function renderEvaluation(evaluation) {
    const section = $('contentPreflightSection');
    const summary = $('contentPreflightSummary');
    const grid = $('contentPreflightGrid');
    if (!section || !summary || !grid) return;
    const items = evaluation.items || [];
    const counts = { pass: 0, warn: 0, fail: 0, info: 0 };
    grid.replaceChildren();
    items.forEach((item) => {
      counts[item.status] = (counts[item.status] || 0) + 1;
      const card = document.createElement('article');
      card.className = `content-preflight-card status-${item.status}`;
      const icon = { pass: '✓', warn: '!', fail: '×', info: 'i' }[item.status] || 'i';
      const head = document.createElement('div');
      head.className = 'content-preflight-card-head';
      const badge = document.createElement('span'); badge.className = 'content-preflight-icon'; badge.textContent = icon;
      const label = document.createElement('strong'); label.textContent = item.label;
      head.append(badge, label);
      const detail = document.createElement('div'); detail.className = 'content-preflight-detail'; detail.textContent = item.detail;
      const guide = document.createElement('div'); guide.className = 'content-preflight-guide'; guide.textContent = item.guide;
      card.append(head, detail, guide);
      grid.appendChild(card);
    });
    const pending = items.some((item) => item.pending);
    const overall = counts.fail ? 'fail' : counts.warn ? 'warn' : 'pass';
    const title = { pass: items.some((item) => item.open) ? '확인한 곳에는 문제가 없습니다' : '파일 내용에 문제가 없습니다', warn: '확인이 필요합니다', fail: '고칠 곳이 있습니다' }[overall];
    summary.className = `content-preflight-summary ${pending ? 'is-loading' : `status-${overall}`}`;
    summary.textContent = pending ? '확인하고 있습니다…' : `${title} · 정상 ${counts.pass} · 확인 ${counts.warn}${counts.fail ? ` · 문제 ${counts.fail}` : ''}`;
    section.hidden = false;
    section.dataset.state = pending ? 'loading' : 'ready';
    lastCounts = counts;
    window.dispatchEvent(new CustomEvent('programstudio:print-checker-content-checked'));
  }

  function reset() {
    results = new WeakMap();
    reading = new WeakMap();
    currentFile = null;
    lastCounts = null;
    clearTimeout(refreshTimer);
    const section = $('contentPreflightSection');
    if (section) section.hidden = true;
    $('contentPreflightGrid')?.replaceChildren();
    if ($('contentPreflightSummary')) $('contentPreflightSummary').textContent = '';
  }

  window.PrintCheckerContentPreflight = Object.freeze({
    analyzeFile,
    checkOnServer,
    counts: () => (currentFile ? lastCounts : null),
    reset,
    stage: 'print-checker-content-preflight-v3',
    __test: { jpegComponentCount, foldLines, trimMargin },
  });

  document.addEventListener('DOMContentLoaded', boot);
})();
