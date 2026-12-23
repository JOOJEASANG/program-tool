/* 표지 디자인 제작 — 글자 배치. 화면과 PDF가 같은 윤곽선 경로를 써서 보이는 그대로 인쇄됩니다. */
(() => {
  'use strict';
  const CS = window.CoverStudio = window.CoverStudio || {};
  const {PT, round} = CS.model;
  const CDN = 'https://cdn.jsdelivr.net/';
  const FONTKIT = CDN + 'npm/@pdf-lib/fontkit@1.1.1/dist/fontkit.umd.min.js';
  const PRETENDARD = {400: 'Regular', 500: 'Medium', 700: 'Bold', 800: 'ExtraBold', 900: 'Black'};
  const source = (name, version) => weight => `${CDN}npm/@fontsource/${name}@${version}/files/${name}-korean-${weight}-normal.woff`;
  const FONTS = {
    pretendard: {name: '프리텐다드', weights: [400, 500, 700, 800, 900],
      url: weight => `${CDN}gh/orioncactus/pretendard@v1.3.9/packages/pretendard/dist/web/static/woff/Pretendard-${PRETENDARD[weight]}.woff`},
    myeongjo: {name: '나눔명조', weights: [400, 700, 800], url: source('nanum-myeongjo', '5.3.1')},
    batang: {name: '고운바탕', weights: [400, 700], url: source('gowun-batang', '5.3.1')},
    black: {name: '검은고딕', weights: [400], url: source('black-han-sans', '5.3.1')},
    pen: {name: '나눔손글씨 펜', weights: [400], url: source('nanum-pen-script', '5.3.1')}
  };
  const WEIGHT_NAMES = {400: '보통', 500: '중간', 700: '굵게', 800: '더 굵게', 900: '아주 굵게'};
  const scripts = new Map(), loading = new Map(), ready = new Map(), failed = new Set(), layouts = new Map();
  let onLoad = () => {};

  function script(url, globalName) {
    if (window[globalName]) return Promise.resolve(window[globalName]);
    if (!scripts.has(url)) scripts.set(url, new Promise((resolve, reject) => {
      const node = document.createElement('script');
      const timer = setTimeout(() => fail(), 30000);
      const fail = () => { clearTimeout(timer); node.remove(); scripts.delete(url); reject(new Error('구성요소를 내려받지 못했습니다. 인터넷 연결을 확인해 주세요.')); };
      node.src = url;
      node.onload = () => { clearTimeout(timer); if (window[globalName]) resolve(window[globalName]); else fail(); };
      node.onerror = fail;
      document.head.appendChild(node);
    }));
    return scripts.get(url);
  }

  /* 압축 글꼴(WOFF)을 한 번만 풀어 둡니다. 그대로 넘기면 글자마다 전체를 다시 풀어 매우 느립니다. */
  async function unpackFont(buffer) {
    const src = new DataView(buffer);
    if (src.getUint32(0) !== 0x774f4646) return new Uint8Array(buffer);
    const count = src.getUint16(12), tables = [];
    for (let i = 0; i < count; i += 1) {
      const at = 44 + i * 20, [tag, offset, packed, size, sum] = [0, 4, 8, 12, 16].map(n => src.getUint32(at + n));
      tables.push({tag, offset, packed, size, sum});
    }
    const parts = await Promise.all(tables.map(async t => {
      const part = new Uint8Array(buffer, t.offset, t.packed);
      if (t.packed >= t.size) return part;
      return new Uint8Array(await new Response(new Blob([part]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
    }));
    const pad = size => size + 3 & ~3, start = 12 + count * 16;
    // 맨 끝 16바이트는 마지막 표의 빈 글자를 읽을 때 범위를 넘지 않게 하는 여백입니다.
    const out = new Uint8Array(start + tables.reduce((sum, t) => sum + pad(t.size), 0) + 16), view = new DataView(out.buffer);
    const power = Math.floor(Math.log2(count));
    view.setUint32(0, src.getUint32(4)); view.setUint16(4, count);
    view.setUint16(6, 16 << power); view.setUint16(8, power); view.setUint16(10, count * 16 - (16 << power));
    let offset = start;
    tables.forEach((t, i) => {
      [t.tag, t.sum, offset, t.size].forEach((value, n) => view.setUint32(12 + i * 16 + n * 4, value));
      out.set(parts[i], offset);
      offset += pad(t.size);
    });
    return out;
  }

  const weightFor = (key, weight) => FONTS[key].weights.reduce((a, b) => Math.abs(b - weight) < Math.abs(a - weight) ? b : a);
  const fontId = (key, weight) => key + '-' + weightFor(key, weight);
  const family = (key, weight) => 'CoverStudio-' + fontId(key, weight);
  function load(key, weight) {
    const id = fontId(key, weight);
    if (!loading.has(id)) loading.set(id, (async () => {
      const [kit, response] = await Promise.all([
        script(FONTKIT, 'fontkit'), fetch(FONTS[key].url(weightFor(key, weight)), {signal: AbortSignal.timeout(30000)})
      ]);
      if (!response.ok) throw new Error(FONTS[key].name + ' 글꼴을 내려받지 못했습니다.');
      const bytes = await response.arrayBuffer(), font = kit.create(await unpackFont(bytes));
      // 문구를 고치는 입력 칸도 같은 글꼴 파일을 씁니다.
      const face = new FontFace(family(key, weight), bytes);
      await face.load();
      document.fonts.add(face);
      ready.set(id, font); failed.delete(id); layouts.clear();
      onLoad();
      return font;
    })().catch(error => { loading.delete(id); failed.add(id); onLoad(); throw error; }));
    return loading.get(id);
  }
  const need = item => {
    const own = fontId(item.font, item.weight), spare = fontId('pretendard', item.weight);
    return [own, spare].filter((id, i, all) => all.indexOf(id) === i);
  };
  const request = id => { const [key, weight] = id.split('-'); return load(key, Number(weight)); };
  const loadFor = items => Promise.all([...new Set(items.filter(i => i.type === 'text').flatMap(need))].map(request));

  /* 글꼴에 없는 글자만 프리텐다드로 대신합니다. */
  function runs(text, main, spare) {
    const out = [];
    for (const ch of text) {
      const code = ch.codePointAt(0);
      const font = main.hasGlyphForCodePoint(code) ? main : spare.hasGlyphForCodePoint(code) ? spare : null;
      const last = out[out.length - 1];
      if (last && last.font === font) last.text += ch; else out.push({font, text: ch});
    }
    return out;
  }
  function shape(text, main, spare, size, gap) {
    const glyphs = []; let x = 0, missing = '', borrowed = '';
    runs(text, main, spare).forEach(run => {
      if (!run.font) { missing += run.text; return; }
      if (run.font !== main && run.text.trim()) borrowed += run.text;
      const k = size / run.font.unitsPerEm, laid = run.font.layout(run.text);
      laid.glyphs.forEach((glyph, i) => {
        const p = laid.positions[i];
        glyphs.push({glyph, k, x: x + p.xOffset * k, y: -p.yOffset * k});
        x += p.xAdvance * k + gap;
      });
    });
    return {glyphs, width: glyphs.length ? x - gap : 0, missing, borrowed};
  }
  /* 낱말 단위로 줄을 바꾸고, 한 낱말이 칸보다 길 때만 글자 단위로 끊습니다. */
  function wrap(text, width, measure) {
    const rows = [];
    text.split('\n').forEach(paragraph => {
      let line = '';
      const push = () => { rows.push(line.trimEnd()); line = ''; };
      paragraph.split(/(\s+)/).forEach(word => {
        if (!word) return;
        if (measure((line + word).trimEnd()) <= width) { line += word; return; }
        if (/^\s+$/.test(word)) return;
        if (line.trim()) push();
        if (measure(word) <= width) { line = word; return; }
        for (const ch of word) {
          if (line && measure(line + ch) > width) push();
          line += ch;
        }
      });
      push();
    });
    return rows;
  }
  function outline(entry, ox, oy) {
    const {glyph, k} = entry, n = v => round(v, 3);
    const X = v => ox + entry.x + v * k, Y = v => oy + entry.y - v * k;
    let d = '', px = 0, py = 0;
    glyph.path.commands.forEach(({command, args: a}) => {
      if (command === 'moveTo') d += `M${n(X(a[0]))} ${n(Y(a[1]))}`;
      else if (command === 'lineTo') d += `L${n(X(a[0]))} ${n(Y(a[1]))}`;
      else if (command === 'bezierCurveTo') d += `C${n(X(a[0]))} ${n(Y(a[1]))} ${n(X(a[2]))} ${n(Y(a[3]))} ${n(X(a[4]))} ${n(Y(a[5]))}`;
      else if (command === 'quadraticCurveTo') {
        // PDF에는 2차 곡선이 없으므로 같은 모양의 3차 곡선으로 바꿉니다.
        const [cx, cy, x, y] = a;
        d += `C${n(X(px + (cx - px) * 2 / 3))} ${n(Y(py + (cy - py) * 2 / 3))} ${n(X(x + (cx - x) * 2 / 3))} ${n(Y(y + (cy - y) * 2 / 3))} ${n(X(x))} ${n(Y(y))}`;
      } else if (command === 'closePath') d += 'Z';
      if (a.length) { px = a[a.length - 2]; py = a[a.length - 1]; }
    });
    return d;
  }

  function compute(item, main, spare) {
    const size = item.size * PT, gap = size * item.gap / 100, row = size * item.line;
    const asc = main.ascent / main.unitsPerEm * size, desc = main.descent / main.unitsPerEm * size;
    const baseline = (row - (asc - desc)) / 2 + asc;
    let d = '', missing = '', borrowed = '', widest = 0, y = 0;
    const draw = (text, top, align) => {
      const laid = shape(text, main, spare, size, gap);
      const x = align === 'center' ? (item.w - laid.width) / 2 : align === 'right' ? item.w - laid.width : 0;
      laid.glyphs.forEach(entry => { d += outline(entry, x, top + baseline); });
      missing += laid.missing; borrowed += laid.borrowed; widest = Math.max(widest, laid.width);
    };
    if (item.stack) {
      for (const ch of item.text) {
        if (/\s/.test(ch)) { y += row * .45; continue; }
        draw(ch, y, 'center'); y += row + gap;
      }
    } else {
      const cache = new Map();
      const measure = text => { if (!cache.has(text)) cache.set(text, shape(text, main, spare, size, gap).width); return cache.get(text); };
      wrap(item.text, item.w + .01, measure).forEach(text => { if (text) draw(text, y, item.align); y += row; });
    }
    return {d, h: Math.max(y, row), width: widest, missing, borrowed};
  }
  /* 글꼴이 아직 없으면 내려받기를 시작하고 null을 돌려줍니다. */
  function layout(item) {
    const ids = need(item), fonts = ids.map(id => ready.get(id));
    if (fonts.some(font => !font)) {
      ids.forEach(id => { if (!ready.has(id) && !failed.has(id)) request(id).catch(() => {}); });
      return null;
    }
    const key = JSON.stringify([item.text, ids[0], item.size, item.w, item.align, item.line, item.gap, item.stack]);
    if (!layouts.has(key)) {
      if (layouts.size > 400) layouts.clear();
      layouts.set(key, compute(item, fonts[0], fonts[1] || fonts[0]));
    }
    return layouts.get(key);
  }

  CS.text = {
    FONTS, WEIGHT_NAMES, script, weightFor, family, loadFor, layout, wrap,
    retry() { failed.clear(); onLoad(); },
    isFailed: item => need(item).some(id => failed.has(id)),
    set onLoad(handler) { onLoad = handler; }
  };
})();
