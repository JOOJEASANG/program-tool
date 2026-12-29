/* 표지 디자인 제작 — 이미지·PDF 원본 보관. 화면에는 가벼운 그림을, 출력에는 원본을 씁니다. */
(() => {
  'use strict';
  const CS = window.CoverStudio = window.CoverStudio || {};
  const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/';
  const MAX_BYTES = 40 * 1024 * 1024, MAX_PIXELS = 60_000_000, SCREEN = 1800;
  const store = new Map();

  const loadImage = blob => new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob), image = new Image();
    image.onload = () => resolve({image, url});
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('이미지를 읽지 못했습니다. PNG·JPG·WEBP 파일인지 확인해 주세요.')); };
    image.src = url;
  });
  const toBlob = (canvas, type, quality) => new Promise((resolve, reject) =>
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('이미지를 변환하지 못했습니다.')), type, quality));
  function paint(source, w, h) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w)); canvas.height = Math.max(1, Math.round(h));
    canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height);
    return canvas;
  }
  function sniff(bytes) {
    const at = (offset, text) => [...text].every((ch, i) => bytes[offset + i] === ch.charCodeAt(0));
    if (at(0, '\x89PNG')) return 'image/png';
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
    if (at(0, 'RIFF') && at(8, 'WEBP')) return 'image/webp';
    if (at(0, '%PDF')) return 'application/pdf';
    return '';
  }
  /* 휴대전화 사진의 회전 정보(EXIF). PDF에 넣기 전에 바로 세워야 합니다. */
  function orientation(buffer) {
    const v = new DataView(buffer);
    for (let at = 2; at + 10 < v.byteLength && v.getUint8(at) === 0xff;) {
      const marker = v.getUint16(at), size = v.getUint16(at + 2);
      if (marker === 0xffda) break;
      if (marker === 0xffe1 && v.getUint32(at + 4) === 0x45786966) {
        const base = at + 10, little = v.getUint16(base) === 0x4949, dir = base + v.getUint32(base + 4, little);
        if (dir + 2 > v.byteLength) return 1;
        for (let i = 0, n = v.getUint16(dir, little); i < n && dir + 14 + i * 12 <= v.byteLength; i++) {
          if (v.getUint16(dir + 2 + i * 12, little) === 0x0112) return v.getUint16(dir + 10 + i * 12, little);
        }
        return 1;
      }
      at += 2 + size;
    }
    return 1;
  }
  async function pdfjs() {
    const lib = await CS.text.script(PDFJS + 'pdf.min.js', 'pdfjsLib');
    lib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js';
    return lib;
  }
  async function openPdf(blob) {
    const lib = await pdfjs();
    return lib.getDocument({data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false, ...window.PdfReadOptions}).promise;
  }
  async function renderPage(page, scale) {
    const viewport = page.getViewport({scale});
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
    await page.render({canvasContext: canvas.getContext('2d'), viewport, annotationMode: 0, background: 'rgba(0,0,0,0)'}).promise;
    return canvas;
  }

  async function prepare(asset) {
    if (asset.kind === 'pdf') {
      const doc = await openPdf(asset.blob);
      try {
        if ((await doc.getMetadata()).info.EncryptFilterName) throw new Error('편집 제한이나 암호가 걸린 PDF는 넣을 수 없습니다. 제한을 푼 뒤 다시 넣어 주세요.');
        const page = await doc.getPage(1), raw = page.getViewport({scale: 1});
        asset.w = raw.width * CS.model.PT; asset.h = raw.height * CS.model.PT;
        const canvas = await renderPage(page, Math.min(4, SCREEN / Math.max(raw.width, raw.height)));
        asset.url = URL.createObjectURL(await toBlob(canvas, 'image/png'));
      } finally { doc.destroy(); }
      return asset;
    }
    const {image, url} = await loadImage(asset.blob);
    asset.w = image.naturalWidth; asset.h = image.naturalHeight;
    if (asset.w * asset.h > MAX_PIXELS) { URL.revokeObjectURL(url); throw new Error('이미지가 6,000만 화소를 넘습니다. 크기를 줄여 주세요.'); }
    const k = SCREEN / Math.max(asset.w, asset.h);
    if (k < .75) {
      const alpha = asset.mime !== 'image/jpeg';
      asset.url = URL.createObjectURL(await toBlob(paint(image, asset.w * k, asset.h * k), alpha ? 'image/png' : 'image/jpeg', .9));
      URL.revokeObjectURL(url);
    } else asset.url = url;
    return asset;
  }
  async function add(blob, {id = CS.model.uid('a'), name = ''} = {}) {
    if (blob.size > MAX_BYTES) throw new Error('파일 한 개는 40MB까지 넣을 수 있습니다.');
    const head = new Uint8Array(await blob.slice(0, 16).arrayBuffer()), mime = sniff(head);
    if (!mime) throw new Error('PNG·JPG·WEBP·PDF 파일만 넣을 수 있습니다.');
    let source = new Blob([blob], {type: mime});
    if (mime === 'image/jpeg' && orientation(await blob.arrayBuffer()) > 1) {
      const {image, url} = await loadImage(source);
      source = await toBlob(paint(image, image.naturalWidth, image.naturalHeight), 'image/jpeg', .95);
      URL.revokeObjectURL(url);
    }
    const asset = {id, name: String(name || blob.name || '').slice(0, 120), mime, kind: mime === 'application/pdf' ? 'pdf' : 'image', blob: source};
    try { await prepare(asset); }
    catch (error) {
      if (error?.name === 'PasswordException') throw new Error('암호가 걸린 PDF는 넣을 수 없습니다. 암호를 푼 뒤 다시 넣어 주세요.');
      throw error;
    }
    store.set(id, asset);
    return asset;
  }
  function drop(id) {
    const asset = store.get(id);
    if (asset?.url) URL.revokeObjectURL(asset.url);
    store.delete(id);
  }

  async function pixels(asset, w, h) {
    const image = new Image();
    image.src = asset.url;
    await image.decode();
    return paint(image, w, h).getContext('2d').getImageData(0, 0, w, h).data;
  }
  const hex = (r, g, b) => '#' + [r, g, b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
  async function palette(asset, count = 4) {
    const data = await pixels(asset, 48, 48), bins = new Map();
    for (let i = 0; i < data.length; i += 4) {
      const key = (data[i] >> 5) << 10 | (data[i + 1] >> 5) << 5 | data[i + 2] >> 5;
      const bin = bins.get(key) || [0, 0, 0, 0];
      bin[0]++; bin[1] += data[i]; bin[2] += data[i + 1]; bin[3] += data[i + 2];
      bins.set(key, bin);
    }
    return [...bins.values()].sort((a, b) => b[0] - a[0]).slice(0, count).map(b => hex(b[1] / b[0], b[2] / b[0], b[3] / b[0]));
  }

  /* 목록에 보여 줄 작은 그림. 글자로 바꿔 계정 기록 안에 함께 저장합니다. */
  const THUMB = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/, THUMB_LIMIT = 60000;
  const isThumb = value => typeof value === 'string' && value.length <= THUMB_LIMIT && THUMB.test(value);
  async function thumb(url) {
    const image = new Image();
    image.src = url;
    await image.decode();
    const k = Math.min(1, 240 / Math.max(image.naturalWidth, image.naturalHeight)), canvas = paint(image, image.naturalWidth * k, image.naturalHeight * k);
    const pen = canvas.getContext('2d');
    pen.globalCompositeOperation = 'destination-over'; pen.fillStyle = '#fff'; pen.fillRect(0, 0, canvas.width, canvas.height);
    return [.74, .4].map(quality => canvas.toDataURL('image/jpeg', quality)).find(isThumb) || '';
  }

  /* 그림에 많이 쓰인 색 가운데 가장 짙은 색. 책등 바탕으로 씁니다. */
  async function deepColor(asset) {
    const light = hex => [1, 3, 5].reduce((sum, i, n) => sum + parseInt(hex.slice(i, i + 2), 16) * [.3, .59, .11][n], 0);
    return (await palette(asset, 6)).sort((a, b) => light(a) - light(b))[0];
  }

  /* 고른 책등 색과 거의 같은 색이 그림에 있으면 그 색을 씁니다. AI가 칠한 색과 책등 색이 미세하게 달라 보이지 않게 합니다. */
  async function nearColor(asset, want) {
    const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)), to = rgb(want);
    const far = hex => Math.hypot(...rgb(hex).map((v, i) => v - to[i]));
    const best = (await palette(asset, 12)).sort((a, b) => far(a) - far(b))[0];
    return best && far(best) < 40 ? best : want;
  }

  CS.assets = {store, get: id => store.get(id), add, drop, openPdf, renderPage, toBlob, paint, loadImage, palette, deepColor, nearColor, thumb, isThumb};
})();
