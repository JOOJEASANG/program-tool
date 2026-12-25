// PDF.js로 PDF를 여는 모든 곳에서 설정 끝에 ...window.PdfReadOptions를 넣어 함께 쓴다.
// 글꼴이 들어 있지 않은 한글 PDF는 글자표(cMap)가 있어야 읽힌다. 없으면 글자가 통째로 빠진 채 보이고 저장된다.
(() => {
  'use strict';
  const BASE = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/';
  window.PdfReadOptions = Object.freeze({
    cMapUrl: `${BASE}cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${BASE}standard_fonts/`,
    useSystemFonts: true
  });
})();
