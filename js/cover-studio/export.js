/* 표지 디자인 제작 — 인쇄용 PDF와 PNG. 글자·도형은 벡터, 올린 PDF는 원본 벡터 그대로 넣습니다. */
(() => {
  'use strict';
  const CS = window.CoverStudio = window.CoverStudio || {};
  const M = CS.model, A = CS.assets, K = 72 / 25.4, SLUG = 10;
  const PDFLIB = 'https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js';

  async function sourceFor(lib, pdf, asset) {
    if (asset.kind === 'pdf') return embedPage(lib, pdf, await asset.blob.arrayBuffer());
    if (asset.mime === 'image/jpeg') return {image: await pdf.embedJpg(await asset.blob.arrayBuffer())};
    if (asset.mime === 'image/png') return {image: await pdf.embedPng(await asset.blob.arrayBuffer())};
    const {image, url} = await A.loadImage(asset.blob);
    try { return {image: await pdf.embedPng(await (await A.toBlob(A.paint(image, asset.w, asset.h), 'image/png')).arrayBuffer())}; }
    finally { URL.revokeObjectURL(url); }
  }

  /* 화면(pdf.js)과 똑같이 잘라내기 영역(CropBox)과 페이지 회전을 반영해 넣습니다. */
  async function embedPage(lib, pdf, bytes) {
    const from = (await lib.PDFDocument.load(bytes)).getPage(0), media = from.getMediaBox(), crop = from.getCropBox();
    const left = Math.max(media.x, crop.x), bottom = Math.max(media.y, crop.y);
    const right = Math.min(media.x + media.width, crop.x + crop.width), top = Math.min(media.y + media.height, crop.y + crop.height);
    const angle = ((from.getRotation().angle % 360) + 360) % 360, w = right - left, h = top - bottom, side = angle === 90 || angle === 270;
    const matrix = {90: [0, -1, 1, 0, -bottom, right], 180: [-1, 0, 0, -1, right, top], 270: [0, 1, -1, 0, top, -left]}[angle] || [1, 0, 0, 1, -left, -bottom];
    return {page: await pdf.embedPage(from, {left, bottom, right, top}, matrix), w: side ? h : w, h: side ? w : h};
  }

  /* layout: 'spread'(펼침 한 장) 또는 'faces'(면마다 한 쪽) */
  async function pdf(doc, {layout = 'spread', marks = false, progress = () => {}} = {}) {
    progress('글꼴과 PDF 구성요소를 준비하고 있습니다.');
    const [lib] = await Promise.all([CS.text.script(PDFLIB, 'PDFLib'), CS.text.loadFor(doc.items.filter(i => !i.hidden))]);
    const out = await lib.PDFDocument.create(), geo = M.geometry(doc.spec), cache = new Map();
    out.setTitle(doc.name || '표지 디자인'); out.setCreator('Program Studio'); out.setProducer('Program Studio');
    const embed = async id => {
      const asset = A.get(id);
      if (!asset) throw new Error('이미지 파일을 찾지 못했습니다. 빨간 칸으로 보이는 요소를 다시 넣어 주세요.');
      if (!cache.has(id)) cache.set(id, await sourceFor(lib, out, asset));
      return cache.get(id);
    };
    const views = layout === 'faces' ? ['front', ...(geo.faces.spine ? ['spine'] : []), 'back'] : ['spread'];
    for (const view of views) {
      progress(view === 'spread' ? '펼침 표지를 만들고 있습니다.' : M.FACE_NAMES[view] + '를 만들고 있습니다.');
      await drawPage(out, lib, doc, geo, view, marks ? SLUG : 0, embed);
    }
    return new Blob([await out.save()], {type: 'application/pdf'});
  }

  async function drawPage(out, lib, doc, geo, view, slug, embed) {
    const r = M.viewRegion(geo, view), width = (r.w + slug * 2) * K, height = (r.h + slug * 2) * K, b = geo.bleed;
    const page = out.addPage([width, height]);
    page.setBleedBox(slug * K, slug * K, r.w * K, r.h * K);
    page.setTrimBox((slug + b) * K, (slug + b) * K, (r.w - b * 2) * K, (r.h - b * 2) * K);
    const X = x => (slug + x - r.x) * K, Y = y => height - (slug + y - r.y) * K;
    const rgb = hex => lib.rgb(...[1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255));
    const clip = (box, draw) => {
      page.pushOperators(lib.pushGraphicsState(), lib.moveTo(X(box.x), Y(box.y)), lib.lineTo(X(box.x + box.w), Y(box.y)),
        lib.lineTo(X(box.x + box.w), Y(box.y + box.h)), lib.lineTo(X(box.x), Y(box.y + box.h)), lib.closePath(), lib.clip(), lib.endPath());
      draw();
      page.pushOperators(lib.popGraphicsState());
    };
    /* 가운데를 축으로 돌린 뒤의 모서리 위치. up은 왼쪽 아래(그림), 아니면 왼쪽 위(경로)입니다. */
    const corner = (box, rot, up) => {
      const v = M.rotate(-box.w / 2, up ? box.h / 2 : -box.h / 2, rot);
      return {x: X(box.x + box.w / 2 + v.x), y: Y(box.y + box.h / 2 + v.y), rotate: lib.degrees(-rot)};
    };
    const place = (source, box, rot, opacity) => {
      const at = {...corner(box, rot, true), opacity};
      if (source.page) page.drawPage(source.page, {...at, xScale: box.w * K / source.w, yScale: box.h * K / source.h});
      else page.drawImage(source.image, {...at, width: box.w * K, height: box.h * K});
    };

    for (const face of M.facesInView(geo, view)) {
      const region = M.faceRegion(geo, face, view), bg = doc.faces[face];
      const source = bg.art && await embed(bg.art.asset), asset = bg.art && A.get(bg.art.asset);
      clip(region, () => {
        page.drawRectangle({x: X(region.x), y: Y(region.y + region.h), width: region.w * K, height: region.h * K, color: rgb(bg.color)});
        if (source) place(source, M.placeArt(geo, face, bg.art, asset.w, asset.h), 0, 1);
      });
    }
    const items = doc.items.filter(i => !i.hidden && M.facesInView(geo, view).includes(i.face));
    const sources = new Map();
    for (const item of items) if (item.type === 'image') sources.set(item.id, await embed(item.asset));
    clip(r, () => items.forEach(item => {
      const box = M.absRect(geo, item);
      if (item.type === 'image') return place(sources.get(item.id), box, item.rot, item.opacity);
      const at = {...corner(box, item.rot, false), scale: K};
      if (item.type === 'text') {
        const d = CS.text.layout(item)?.d;
        if (d) page.drawSvgPath(d, {...at, color: rgb(item.color), opacity: item.opacity, borderWidth: 0});
        return;
      }
      const line = item.shape === 'line', stroke = line ? item.fill || '#111827' : item.stroke;
      if (!line && item.fill) page.drawSvgPath(M.shapePath(item), {...at, color: rgb(item.fill), opacity: item.opacity, borderWidth: 0});
      if (stroke) page.drawSvgPath(M.shapePath(item), {...at, borderColor: rgb(stroke), borderWidth: item.line, borderOpacity: item.opacity});
    }));
    if (slug) drawMarks(page, lib, geo, view, r, X, Y);
  }

  function drawMarks(page, lib, geo, view, r, X, Y) {
    const b = geo.bleed, gap = 1.5, len = 6, ink = {thickness: .35, color: lib.cmyk(0, 0, 0, 1)};
    const line = (x1, y1, x2, y2, extra = {}) => page.drawLine({start: {x: X(x1), y: Y(y1)}, end: {x: X(x2), y: Y(y2)}, ...ink, ...extra});
    const left = r.x + b, right = r.x + r.w - b, top = r.y + b, bottom = r.y + r.h - b;
    [left, right].forEach(x => { line(x, r.y - gap, x, r.y - gap - len); line(x, r.y + r.h + gap, x, r.y + r.h + gap + len); });
    [top, bottom].forEach(y => { line(r.x - gap, y, r.x - gap - len, y); line(r.x + r.w + gap, y, r.x + r.w + gap + len, y); });
    if (view !== 'spread') return;
    const folds = geo.faces.spine ? [geo.faces.spine.x, geo.faces.front.x] : [geo.faces.front.x];
    folds.forEach(x => {
      const dash = {dashArray: [2, 1.5]};
      line(x, r.y - gap, x, r.y - gap - len, dash); line(x, r.y + r.h + gap, x, r.y + r.h + gap + len, dash);
    });
  }

  // PNG 캔버스 인코더의 해상도 메타데이터는 흔히 96dpi입니다. 픽셀은 이미 300dpi로
  // 렌더링했으므로 pHYs만 정확하게 기록하고, 이미지 데이터(IDAT)는 재압축하지 않습니다.
  function crc32(bytes) {
    let crc = 0xffffffff;
    for (const byte of bytes) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }
  async function withPngDpi(blob, dpi) {
    const bytes = new Uint8Array(await blob.arrayBuffer()), view = new DataView(bytes.buffer);
    if (bytes.length < 33 || bytes[0] !== 137 || bytes[1] !== 80 || bytes[2] !== 78 || bytes[3] !== 71) throw new Error('PNG 파일을 읽지 못했습니다.');
    const chunk = new Uint8Array(21), cv = new DataView(chunk.buffer), ppm = Math.round(dpi / .0254);
    cv.setUint32(0, 9); chunk.set([112,72,89,115], 4); // pHYs
    cv.setUint32(8, ppm); cv.setUint32(12, ppm); chunk[16] = 1;
    cv.setUint32(17, crc32(chunk.subarray(4,17)));
    const parts = [bytes.subarray(0,8)];
    let inserted = false;
    for (let at = 8; at + 12 <= bytes.length;) {
      const length = view.getUint32(at), end = at + length + 12;
      if (end > bytes.length) throw new Error('PNG 해상도 정보를 기록하지 못했습니다.');
      const type = String.fromCharCode(...bytes.subarray(at+4, at+8));
      if (type !== 'pHYs') parts.push(bytes.subarray(at,end));
      if (type === 'IHDR') { parts.push(chunk); inserted = true; }
      at = end;
      if (type === 'IEND') break;
    }
    if (!inserted) throw new Error('PNG 파일에 이미지 정보가 없습니다.');
    return new Blob(parts, {type:'image/png'});
  }

  /* 완성된 PDF를 그대로 그려 저장하므로 PNG도 인쇄본과 같은 모습입니다. */
  async function png(doc, {view = 'spread', dpi = 300, progress = () => {}} = {}) {
    const blob = await pdf(doc, {layout: view === 'spread' ? 'spread' : 'faces', progress});
    progress('PNG로 바꾸고 있습니다.');
    const file = await A.openPdf(blob);
    try {
      const geo = M.geometry(doc.spec), order = ['front', ...(geo.faces.spine ? ['spine'] : []), 'back'];
      const page = await file.getPage(view === 'spread' ? 1 : order.indexOf(view) + 1), size = page.getViewport({scale: 1});
      const scale = Math.min(dpi / 72, Math.sqrt(60_000_000 / (size.width * size.height)));
      const outputDpi = Math.floor(scale * 72 + .00001);
      const raw = await A.toBlob(await A.renderPage(page, outputDpi / 72), 'image/png');
      return {blob: await withPngDpi(raw, outputDpi), dpi: outputDpi};
    } finally { file.destroy(); }
  }

  function download(blob, name) {
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').trim() || 'cover';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  CS.exporter = {pdf, png, withPngDpi, download};
})();
