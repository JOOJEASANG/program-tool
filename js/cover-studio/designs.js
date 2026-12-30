/* 표지 디자인 제작 — 디자인 고르기. 디자인 목록(design-list.js)에서 하나를 골라 제목과 색만 바꿔 쓰게 합니다. */
(() => {
  'use strict';
  const CS = window.CoverStudio = window.CoverStudio || {};
  const M = CS.model, T = CS.text, NS = 'http://www.w3.org/2000/svg';

  const {GROUPS, PALETTES, DESIGNS} = CS.designList;

  const find = key => DESIGNS.find(d => d.key === key);

  /* ---- 요청과 색 ---- */
  function colorsOf(design, raw = {}) {
    const [paper, main, point = '#111827'] = design.colors;
    return {paper: M.color(raw.paper, paper), main: M.color(raw.main, main), point: M.color(raw.point, point)};
  }
  const requestOf = (design, raw) => design.ask(colorsOf(design, raw)) +
    '\n공통: 미리 정한 색상·요소 개수·배치·비율을 그대로 유지하고, 여백은 깨끗하게 비웁니다. 앞뒤의 표현 방식과 색감을 통일합니다. 요청하지 않은 그림·무늬·장식·광택·그림자·입체 효과·글자·로고를 추가하지 말고 평면 인쇄 배경으로만 완성합니다.';
  const PRESET = {report: 'report', business: 'proposal', seminar: 'event', textbook: 'workbook', subject: 'education', archive: 'education', academic: 'academic', medical: 'medical', church: 'church', editorial: 'editorial'};
  const presetFor = design => PRESET[design.group] || 'minimal';
  // 인쇄 시 중간 채도 색면에서도 제목과 기관명이 충분히 대비되도록 실제 휘도로 판단합니다.
  const luminance = hex => [1, 3, 5].reduce((sum, i, n) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return sum + (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4) * [.2126, .7152, .0722][n];
  }, 0);
  const inkOn = hex => {
    const l = luminance(hex), dark = luminance('#111827');
    return 1.05 / (l + .05) > (Math.max(l, dark) + .05) / (Math.min(l, dark) + .05) ? '#ffffff' : '#111827';
  };
  /* 부제목에 쓰는 강조색. 바탕과 구분이 안 되는 색이면 먹색이나 흰색으로 바꿉니다. */
  const accentOn = (hex, back) => (Math.max(luminance(hex), luminance(back)) + .05) / (Math.min(luminance(hex), luminance(back)) + .05) >= 3 ? hex : inkOn(back);
  /* AI에게 비워 달라고 할 자리: 제목 묶음의 가운데 높이로 정합니다. */
  function titleSpot({text}) {
    const middle = text.y + {top: .1, middle: 0, bottom: -.1}[text.v];
    return middle < .34 ? 'top' : middle < .6 ? 'middle' : 'bottom';
  }

  /* ---- 문구 놓기: 제목·부제목·기관 이름과 책등 문구를 실제 크기로 배치합니다. ---- */
  const guess = (text, size, gap = 0) => [...text].reduce((sum, ch) => sum + (/\s/.test(ch) ? .26 : /[ㄱ-ㆎ가-힣一-龥]/.test(ch) ? .88 : /[A-Z]/.test(ch) ? .68 : .55), 0) * size + Math.max(0, [...text].length - 1) * size * gap / 100;
  function measurer(exact) {
    return (text, size, look) => {
      const laid = exact && T.layout({...look, text, size: size / M.PT, w: 9999, gap: look.gap || 0, line: 1.2, stack: false, align: 'left'});
      return laid ? laid.width : guess(text, size, look.gap || 0);
    };
  }
  function textItems(design, words, spec, raw, exact = false) {
    const c = colorsOf(design, raw), geo = M.geometry(spec), f = geo.faces.front, L = design.text, width = measurer(exact), out = [];
    const safe = Math.min(geo.safe, f.w / 5, f.h / 5), font = L.font || 'pretendard', bold = L.weight || 800;
    // 가로로 긴 표지에서는 그림 크기에 맞춰 글자도 줄입니다. 기관 이름은 그림을 피해 왼쪽에 둡니다.
    const flat = f.w / f.h >= .82, base = flat ? Math.min(f.w, f.h * .82) : Math.min(f.w, f.h);
    const x = Math.max(L.x * f.w, safe), w = Math.min((L.x + L.w) * f.w, f.w - safe) - x;
    const add = (role, text, size, y, look) => {
      const h = M.round(look.rows * size * look.line, 3);
      out.push(M.normalizeItem({type: 'text', role, face: 'front', text, x, y, w, h, size: M.round(size / M.PT, 1), align: L.align || 'left', auto: false, font, ...look}));
      return h;
    };
    const title = words.title.trim(), sub = words.sub.trim(), org = words.org.trim();
    let below = 0;
    if (title || sub) {
      const look = {font, weight: bold, gap: L.titleGap || 0}, titleLine = L.titleLine || 1.22,
        count = size => title ? T.wrap(title, w, t => width(t, size, look)).length : 0;
      const soft = {font: L.subFont || font, weight: L.subWeight || 500, gap: L.subGap || 0}, subLine = L.subLine || 1.4;
      const at = L.y * f.h, start = Math.max(safe, (L.start || 0) * f.h), end = Math.min(f.h - safe, (L.end || 1) * f.h);
      const plan = size => {
        const small = Math.max(size * (L.subScale || .42), L.end ? 2.6 : 3.2), gap = title && sub ? size * (L.titleSubGap || .40) : 0;
        const subRows = sub ? T.wrap(sub, w, t => width(t, small, soft)).length : 0;
        return {small, gap, subRows, high: count(size) * size * titleLine + gap + subRows * small * subLine};
      };
      const room = L.end ? Math.max(5, {top:end-Math.max(start,at),middle:2*Math.min(at-start,end-at),bottom:at-start}[L.v])
        : {top:f.h-safe-at-(org?f.w*.06:0),middle:f.h*.5,bottom:at-safe}[L.v];
      let size = base * (L.size || .078), least = L.end ? 4*M.PT : base*.03;
      const maxRows = Math.max(3,title.split('\n').length);
      while (size > least && (count(size)>maxRows || plan(size).high>room)) size*=.94;
      size = Math.max(4, Math.floor(size/M.PT))*M.PT;
      const {small,gap,subRows,high}=plan(size);
      const availableEnd=L.end?end:f.h-safe;
      const top=M.clamp({top:at,middle:at-high/2,bottom:at-high}[L.v],start,Math.max(start,availableEnd-high));
      // 부제목(연도)을 제목 위에 색으로 놓는 디자인도 있습니다.
      const subHigh = subRows * small * subLine, subTop = top + (L.subFirst ? 0 : high - subHigh), titleTop = top + (L.subFirst && sub ? subHigh + gap : 0);
      if(title) add('title',title,size,titleTop,{...look,line:titleLine,color:inkOn(c[L.on]),rows:count(size)});
      below=top+high+size*.5;
      if(sub) add('sub',sub,small,subTop,{...soft,line:subLine,color:L.subInk?accentOn(c[L.subInk],c[L.on]):inkOn(c[L.on]),rows:subRows});
    }
    if (org) {
      const look={font:'pretendard',weight:L.orgWeight||700,gap:L.orgGap||0};
      let size=Math.max(base*(L.orgSize||.027),L.end?2.6:3.2);
      while(size>2.4&&width(org,size,look)>w)size*=.94;
      const rows=T.wrap(org,w,t=>width(t,size,look)).length,h=size*1.3*rows,y=M.clamp(Math.max((L.orgY||.92)*f.h-h,below),safe,f.h-safe-h);
      add('org',org,size,y,{...look,line:1.3,...(L.orgAlign&&!flat?{align:L.orgAlign}:{}),color:inkOn(c[L.orgOn||L.on]),rows});
    }
    return [...out, ...spineItems(title, org, geo, c, width)];
  }
  /* 책등 글자는 책등 폭 안에 들어가는 크기로만 놓습니다. 너무 좁으면 놓지 않습니다. */
  function spineItems(title, org, geo, c, width) {
    const s = geo.faces.spine;
    if (!s) return [];
    const most = Math.min((s.w - 2.1) / 1.2, s.w * .55, 9.8), long = s.h - geo.safe * 2, color = inkOn(c.main);
    if (s.w < 4 || most / M.PT < 5 || long < 30) return [];
    const make = (role, text, room, weight, scale, end) => {
      let size = most * scale;
      while (size / M.PT > 5 && width(text, size, {font: 'pretendard', weight}) > room) size *= .94;
      const h = size * 1.2, cy = end ? s.h - geo.safe - room / 2 : geo.safe + room / 2;
      return M.normalizeItem({type: 'text', role, face: 'spine', text, rot: 90, w: room, h, x: s.w / 2 - room / 2, y: cy - h / 2, size: M.round(Math.floor(size / M.PT * 10) / 10, 1), weight, line: 1.2, align: end ? 'right' : 'left', color, auto: false});
    };
    const flat = title.replace(/\s+/g, ' ');
    return [flat && make('spineTitle', flat, long * (org ? .62 : 1), 700, 1, false), org && make('spineOrg', org, long * (flat ? .32 : 1), 500, .85, true)].filter(Boolean);
  }

  /* ---- 미리보기 그림 ---- */
  const el = (name, attrs, parent) => {
    const node = document.createElementNS(NS, name);
    Object.entries(attrs).forEach(([key, value]) => node.setAttribute(key, value));
    parent?.appendChild(node);
    return node;
  };
  let clipCount = 0;
  // 한 가지 도형 계산에서 미리보기와 인쇄용 PDF를 모두 만듭니다.
  /* 도형이 차지하는 가로 범위. 양 끝에 닿는 땅·물결·바탕 면을 알아보는 데 씁니다. */
  function reach([kind, ...a]) {
    if (kind === 'r') return [a[0], a[0] + a[2]];
    if (kind === 'c') return [a[0] - a[2], a[0] + a[2]];
    const xs = kind === 'b' || kind === 's' ? a[0].flatMap(([, ...v]) => v.filter((_, i) => i % 2 === 0)) : a[0].map(p => p[0]);
    return [Math.min(...xs), Math.max(...xs)];
  }
  /* 그림은 세로 표지(1 : 1.414)에 맞춰 그려져 있습니다. 가로로 긴 표지에서는 모양이 옆으로 퍼지지 않게 비율을 지킨 채 높이에 맞추고 오른쪽 아래에 붙입니다.
     양 끝에 닿는 면(땅·물결·바탕)만 폭 전체로 늘립니다. 다르게 놓을 디자인은 design-list.js의 WIDE에 적습니다. */
  function placements(design, face, box) {
    const list = design[face] || [], tall = 297 / 210, right = box.x + box.w;
    const grow = x => box.x + x * box.w;
    if (box.w / box.h < .82) return list.map(shape => ({shape, X: grow, Y: y => box.y + y * box.h, u: box.w}));
    const u = box.h / tall, Y = y => box.y + y * box.h, once = x => right - (1 - x) * u, count = Math.ceil(box.w / u - .001);
    const ways = {
      once: [once], grow: [grow],
      left: [x => box.x + x * u],                                        // 왼쪽 끝에 붙임
      center: [x => box.x + box.w / 2 + (x - .5) * u],                   // 가운데
      split: [x => x < .5 ? box.x + x * u : once(x)],                    // 왼쪽 절반은 왼쪽에, 오른쪽 절반은 오른쪽에(테두리)
      pull: [x => x <= .005 ? box.x + x * u : once(x)],                  // 왼쪽 끝에 닿은 점만 끝까지 당김
      repeat: Array.from({length: count}, (_, k) => x => once(x) - k * u), // 왼쪽으로 이어 붙임
      mirror: Array.from({length: count}, (_, k) => x => k % 2 ? right - (k + x) * u : once(x) - k * u) // 뒤집어 이어 붙임
    };
    const auto = ([a, b]) => a <= .005 && b >= .995 ? 'grow' : 'once';
    return list.flatMap(shape => {
      const span = reach(shape), way = typeof design.wide === 'function' ? design.wide(shape, span, auto(span)) : auto(span) === 'grow' ? 'grow' : design.wide || 'once';
      return ways[way].filter(X => { const [a, b] = span.map(X); return Math.max(a, b) > box.x - u * .05 && Math.min(a, b) < right + u * .05; }).map(X => ({shape, X, Y, u}));
    });
  }
  function faceShapes(design, c, face, box) {
    const n = v => M.round(v, 4);
    // 색은 이름(paper·main·point), 고정색(#…), 또는 [색, 색, 비율]로 섞은 색입니다.
    const hue = key => {
      if (!Array.isArray(key)) return c[key] || key;
      const [a, b] = [hue(key[0]), hue(key[1])], t = key[2];
      return '#'+[1,3,5].map(i=>Math.round(parseInt(a.slice(i,i+2),16)*(1-t)+parseInt(b.slice(i,i+2),16)*t).toString(16).padStart(2,'0')).join('');
    };
    const shapes = [{kind: 'r', x: box.x, y: box.y, w: box.w, h: box.h, color: c[design.bg[face === 'front' ? 0 : 1]], alpha: 1}];
    for (const {shape: [kind, ...a], X: px, Y: py, u} of placements(design, face, box)) {
      const X = x => n(px(x)), Y = y => n(py(y));
      if (kind === 'r') shapes.push({kind, x: Math.min(X(a[0]), X(a[0] + a[2])), y: Y(a[1]), w: n(Math.abs(px(a[0] + a[2]) - px(a[0]))), h: n(py(a[1] + a[3]) - py(a[1])), color: hue(a[4]), alpha: a[5] ?? 1});
      else if (kind === 'c') shapes.push({kind, x: X(a[0]), y: Y(a[1]), r: n(a[2] * u), color: hue(a[3]), alpha: a[4] ?? 1});
      else if (kind === 'b' || kind === 's') {
        const d = a[0].map(([cmd, ...coords]) => cmd + coords.map((v, i) => i % 2 ? Y(v) : X(v)).join(' ')).join(' ');
        shapes.push({kind: kind === 'b' ? 'p' : 'l', d, color: hue(a[1]), alpha: kind === 'b' ? a[2] ?? 1 : a[3] ?? 1, line: kind === 's' ? n(a[2] * u) : 0});
      } else shapes.push({kind, d: 'M' + a[0].map(([x, y]) => X(x) + ' ' + Y(y)).join('L') + (kind === 'p' ? 'Z' : ''), color: hue(a[1]), alpha: kind === 'p' ? a[2] ?? 1 : a[3] ?? 1, line: kind === 'l' ? n(a[2] * u) : 0});
    }
    return shapes;
  }
  function drawFace(parent, design, c, face, box, artBox = box) {
    const id = 'csPick-' + ++clipCount, clip = el('clipPath', {id}, parent), g = el('g', {'clip-path': `url(#${id})`}, parent);
    el('rect', {x: box.x, y: box.y, width: box.w, height: box.h}, clip);
    for (const {kind, x, y, w, h, r, color, alpha, d, line} of faceShapes(design, c, face, artBox)) {
      if (kind === 'r') el('rect', {x, y, width: w, height: h, fill: color, opacity: alpha}, g);
      else if (kind === 'c') el('circle', {cx: x, cy: y, r, fill: color, opacity: alpha}, g);
      else if (kind === 'p') el('path', {d, fill: color, opacity: alpha}, g);
      else el('path', {d, fill: 'none', stroke: color, 'stroke-width': line, 'stroke-opacity': alpha, 'stroke-linejoin': 'round', 'stroke-linecap':'round'}, g);
    }
  }

  /* 도련을 포함한 단면 PDF 배경. 화면과 동일한 도형을 PDF 벡터로 넣어 픽셀 해상도 제한이 없습니다. */
  async function vectorBackground(design, raw, spec, face) {
    const lib = await T.script('https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js', 'PDFLib');
    const doc = await lib.PDFDocument.create(), k = 1 / M.PT, w = spec.w + spec.bleed * 2, h = spec.h + spec.bleed * 2;
    const page = doc.addPage([w*k, h*k]), c = colorsOf(design, raw);
    const rgb = hex => lib.rgb(...[1,3,5].map(i => parseInt(hex.slice(i,i+2),16)/255));
    // 미리보기와 같은 도련 포함 면에 그려 재단 후에도 가장자리를 채웁니다.
    const b = spec.bleed, box = {x: 0, y: 0, w, h};
    for (const item of faceShapes(design, c, face, box)) {
      const {kind, x, y, w: iw, h: ih, r, color, alpha, d, line} = item, ink = rgb(color);
      if (kind === 'r') page.drawRectangle({x:x*k, y:(h-y-ih)*k, width:iw*k, height:ih*k, color:ink, opacity:alpha});
      else if (kind === 'c') page.drawCircle({x:x*k,y:(h-y)*k,size:r*k,color:ink,opacity:alpha});
      else if (kind === 'p') page.drawSvgPath(d,{x:0,y:h*k,scale:k,color:ink,opacity:alpha,borderWidth:0});
      else if (kind === 'l') page.drawSvgPath(d,{x:0,y:h*k,scale:k,borderColor:ink,borderWidth:line,borderOpacity:alpha,borderLineCap:lib.LineCapStyle.Round});
    }
    page.setTrimBox(b*k,b*k,spec.w*k,spec.h*k);
    page.setBleedBox(0,0,w*k,h*k);
    return new Blob([await doc.save()], {type:'application/pdf'});
  }
  function drawText(parent, item, face, exact) {
    const g = el('g', {transform: `translate(${M.round(face.x + item.x, 3)} ${M.round(face.y + item.y, 3)}) rotate(${item.rot} ${M.round(item.w / 2, 3)} ${M.round(item.h / 2, 3)})`}, parent);
    const laid = exact && T.layout(item);
    if (laid) { el('path', {d: laid.d || 'M0 0', fill: item.color}, g); return; }
    const size = item.size * M.PT, x = {left: 0, center: item.w / 2, right: item.w}[item.align];
    T.wrap(item.text, item.w, t => guess(t, size,item.gap)).forEach((row, i) => {
      const attrs = {x, y: M.round(size * item.line * (i + .5) + size * .34, 3), 'font-size': size, 'font-weight': item.weight, 'letter-spacing':size*(item.gap||0)/100, fill: item.color, 'text-anchor': {left: 'start', center: 'middle', right: 'end'}[item.align]};
      if (item.font !== 'pretendard') attrs['font-family'] = 'serif';
      el('text', attrs, g).textContent = row;
    });
  }
  function preview(design, words, spec, raw, {spread = true, exact = false, target = spread ? 'spread' : 'front'} = {}) {
    const flat = {...spec, bleed: 0}, geo = M.geometry(flat), c = colorsOf(design, raw), view = target === 'spread' ? geo.work : geo.faces[target] || geo.faces.front;
    const svg = el('svg', {viewBox: `${view.x} ${view.y} ${view.w} ${view.h}`, role: 'img', 'aria-label': design.name + ' 미리보기'});
    ['back', 'front', 'spine'].filter(face => geo.faces[face] && (target === 'spread' || face === target)).forEach(face => {
      const box = geo.faces[face];
      if (face !== 'spine') {
        const b = spec.bleed;
        drawFace(svg, design, c, face, box, {x:box.x-b,y:box.y-b,w:box.w+2*b,h:box.h+2*b});
      }
      else el('rect', {x: box.x - .3, y: box.y, width: box.w + .6, height: box.h, fill: c.main}, svg); // 면 사이에 실선이 비치지 않게 겹칩니다.
    });
    textItems(design, words, flat, raw, exact).forEach(item => { if (target === 'spread' || item.face === target) drawText(svg, item, geo.faces[item.face], exact); });
    return svg;
  }

  /* ---- 고르는 창 ---- */
  function create({app, $, make, toast, change, touched, render, generate, isBusy}) {
    const dialog = $('designDialog');
    const sample = d => { const [title, sub, org] = d.say; return {title, sub, org}; };
    let group = 'all', design = null, pick = null, edited = false, exact = false, galleryFonts = false, vectorBusy = false, target = 'spread', listTop = 0;
    const scroll = $('designScroll'), relist = () => { drawList(); scroll.scrollTop = 0; }; // 조건을 바꾸면 목록을 처음부터 보여 줍니다.
    const targetFaces = () => target === 'spread' ? M.geometry(app.doc.spec).order : [target];
    const label = () => target === 'spread' ? '전체 펼침' : M.FACE_NAMES[target];
    const hasWords = () => target !== 'back' && $('designWords').checked;
    const wordOf = role => app.doc.items.find(i => i.role === role)?.text || '';
    const ownText = () => app.doc.items.some(i => i.type === 'text' && !i.role && !i.hidden && targetFaces().includes(i.face));
    const words = () => hasWords() ? {title: $('designName').value, sub: $('designSub').value, org: $('designOrg').value} : {title: '', sub: '', org: ''};

    function drawList() {
      [...$('designGroups').children].forEach(b => { const on = b.value === group; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
      const spec = M.normalizeSpec(app.doc.spec);
      const query = $('designSearch').value.toLowerCase().trim();
      const filtered = DESIGNS.filter(d => (group === 'all' || d.group === group || d.also.includes(group)) &&
        (!query || [d.name, GROUPS[d.group], ...d.say, requestOf(d, {})].join(' ').toLowerCase().includes(query)));
      $('designEmpty').hidden = filtered.length > 0;
      $('designList').dataset.target = target;
      $('designList').replaceChildren(...filtered.map(d => {
        const b = make('button', 'cs-design'), now = app.doc.design?.key === d.key;
        b.type = 'button'; b.value = d.key; b.setAttribute('aria-label', d.name + (now ? ' (지금 쓰는 디자인)' : ' 고르기')); b.classList.toggle('on', now);
        if (target === 'spine') {
          // 실제 mm 미리보기는 선택 후 표시하고, 목록에서는 좁은 책등의 색과 세로 문구를 읽을 수 있는 견본을 제공합니다.
          const swatch = make('div', 'cs-spine-sample', sample(d).title);
          swatch.style.backgroundColor = colorsOf(d).main; swatch.style.color = inkOn(colorsOf(d).main);
          b.append(swatch);
        } else b.append(preview(d, sample(d), spec, {}, {target,exact:galleryFonts}));
        b.append(make('span', '', d.name), make('small', '', target === 'spine' ? '책등 색상 견본' : GROUPS[d.group]));
        b.addEventListener('click', () => choose(d, now ? app.doc.design : {}));
        return b;
      }));
    }
    function syncTargets() {
      for (const id of ['designTarget', 'designEditTarget']) {
        const box = $(id);
        box.replaceChildren(...['front','back','spine','spread'].map(face => {
          const b = make('button', '', face === 'spread' ? '전체 펼침' : M.FACE_NAMES[face]); b.type = 'button'; b.value = face;
          b.classList.toggle('on', face === target); b.setAttribute('aria-pressed', String(face === target));
          b.disabled = face === 'spine' && !M.spineWidth(app.doc.spec);
          b.addEventListener('click', () => { target = face; syncTargets(); if ($('designEdit').hidden) { $('designWords').checked = !ownText(); relist(); } else draw(); });
          return b;
        }));
      }
    }
    function step(two) { $('designPick').hidden = two; $('designEdit').hidden = !two; dialog.scrollTop = 0; }
    function choose(next, raw) {
      listTop = scroll.scrollTop;
      design = next; pick = colorsOf(design, raw); edited = false; exact = false;
      if (target !== 'spine' && raw.key && app.doc.ai.target !== 'spine' && app.doc.ai.request.trim() && app.doc.ai.request.trim() !== requestOf(design, pick).trim()) edited = true;
      $('designEditTitle').textContent = design.name;
      const example = sample(design);
      $('designName').placeholder = '예: ' + example.title; $('designSub').placeholder = '예: ' + example.sub; $('designOrg').placeholder = '예: ' + example.org;
      $('designRequest').value = edited ? app.doc.ai.request : requestOf(design, pick);
      step(true); syncColors(); draw();
      if (hasWords() && window.matchMedia('(min-width: 861px)').matches) $('designName').focus(); // 휴대전화에서는 자판이 미리보기를 가립니다.
      T.loadFor(textItems(design, {title: '가', sub: '가', org: '가'}, app.doc.spec, pick)).then(() => { exact = true; draw(); }).catch(() => {});
    }
    function syncColors() { [['Paper', 'paper'], ['Main', 'main'], ['Point', 'point']].forEach(([id, key]) => { $('design' + id).value = pick[key]; }); }
    function draw() {
      if (!design || $('designEdit').hidden) return;
      const w = words(), shown = hasWords() && !w.title.trim() ? {...w, title: sample(design).title} : w, {spec} = app.doc, spine = M.spineWidth(spec);
      $('designWordsRow').hidden = target === 'back';
      $('designWordFields').hidden = !hasWords();
      $('designSub').closest('label').hidden = target === 'spine';
      $('designPaperRow').hidden = target === 'spine';
      $('designPointRow').hidden = target === 'spine';
      $('designPromptRow').hidden = target === 'spine';
      $('designPreview').replaceChildren(preview(design, shown, spec, pick, {exact, target}));
      const thin = shown.title && spine > 0 && !textItems(design, shown, spec, pick).some(i => i.face === 'spine');
      $('designSpine').textContent = target === 'back' ? '뒷표지 배경만 바뀝니다. 문구는 작업 화면에서 추가하거나 고칠 수 있습니다.' : target === 'front' ? '앞표지만 적용하며 뒷표지와 책등은 그대로 유지합니다.' : !spine ? '책등이 없는 표지입니다.' : `책등 ${spine}mm는 AI가 그리지 않고 프로그램이 정확한 폭으로 칠합니다.${thin ? ' 폭이 좁아 책등 글자는 넣지 않습니다.' : ''}`;
      $('designMake').hidden = target === 'spine';
      $('designFill').hidden = target === 'spine';
      $('designMake').disabled = isBusy() || vectorBusy;
      $('designVector').hidden = target !== 'spine' && edited;
      $('designVector').textContent = target === 'spine' ? '책등 적용' : label() + ' 벡터로 적용';
      $('designVector').disabled = vectorBusy || isBusy();
    }
    function apply(vector = null) {
      const doc = app.doc, w = words(), faces = targetFaces(), items = textItems(design, hasWords() && !w.title.trim() ? {...w, title: '제목을 입력하세요'} : w, doc.spec, pick, exact).filter(i => faces.includes(i.face));
      const keep = doc.items.filter(i => !i.role || !faces.includes(i.face));
      if (hasWords() && keep.length + items.length > M.MAX_ITEMS) { toast(`요소는 ${M.MAX_ITEMS}개까지 놓을 수 있습니다.`, true); return false; }
      change(d => {
        if (hasWords()) d.items = [...keep, ...items];
        if (faces.includes('front')) d.faces.front.color = pick[design.text.on];
        if (faces.includes('back')) d.faces.back.color = pick[design.bg[1]];
        if (faces.includes('spine') && (target === 'spine' || d.faces.spine.auto)) d.faces.spine.color = pick.main;
        if (target === 'spine') { d.faces.spine.auto = false; d.faces.spine.art = null; }
        if (vector) {
          for (const face of faces.filter(f => f !== 'spine')) d.faces[face].art = {asset: vector[face], scope: 'face', zoom: 1, dx: 0, dy: 0};
          if (faces.includes('spine')) { d.faces.spine.art = null; d.faces.spine.color = pick.main; }
        }
      });
      if (target !== 'spine') Object.assign(doc.ai, {...M.normalizePrompt({preset: presetFor(design), request: $('designRequest').value.trim(), title: titleSpot(design), quality: doc.ai.quality}), target, spine: 'solid', tone: pick.main});
      else doc.ai.target = 'spine';
      doc.design = {key: design.key, paper: pick.paper, main: pick.main, point: pick.point};
      app.view = target; app.face = target === 'spread' ? 'front' : target; app.zoom = 1; app.sel.clear();
      dialog.close(); touched(); render();
      return true;
    }
    function open(forced) {
      target = typeof forced === 'string' ? forced : app.view;
      if (target === 'spine' && !M.spineWidth(app.doc.spec)) target = 'spread';
      syncTargets();
      ['title', 'sub', 'org'].forEach(role => { const spineRole = {title:'spineTitle',org:'spineOrg'}[role]; $({title: 'designName', sub: 'designSub', org: 'designOrg'}[role]).value = (target === 'spine' && spineRole && wordOf(spineRole)) || wordOf(role); });
      $('designWords').checked = !ownText();
      group = 'all'; $('designSearch').value = ''; drawList(); step(false);
      dialog.showModal(); scroll.scrollTop = 0;
      if (!galleryFonts) {
        const featured=DESIGNS.flatMap(d=>textItems(d,sample(d),app.doc.spec,{}));
        T.loadFor(featured).then(()=>{galleryFonts=true;if(dialog.open&&$('designEdit').hidden)drawList();}).catch(()=>{});
      }
    }

    $('designGroups').append(...Object.entries({all: `전체 ${DESIGNS.length}`, ...GROUPS}).map(([key, label]) => { const b = make('button', '', label); b.type = 'button'; b.value = key; return b; }));
    $('designSearch').addEventListener('input', relist);
    $('designGroups').addEventListener('click', event => { const b = event.target.closest('button'); if (b) { group = b.value; relist(); } });
    $('designPalettes').append(...PALETTES.map(([name, paper, main, point]) => {
      const b = make('button', 'cs-palette', name), dots = el('svg', {viewBox: '0 0 34 12', 'aria-hidden': 'true'});
      [main, point, paper].forEach((fill, i) => el('circle', {cx: 6 + i * 11, cy: 6, r: 5, fill, stroke: '#cbd6e0', 'stroke-width': .6}, dots));
      b.type = 'button'; b.prepend(dots);
      b.addEventListener('click', () => { recolor({paper, main, point}); syncColors(); });
      return b;
    }));
    /* 여러 색을 한 번에 바꿀 때는 자리표를 거쳐, 방금 바꾼 색이 다시 바뀌지 않게 합니다. */
    function recolor(next) {
      let text = $('designRequest').value;
      Object.keys(next).forEach(key => { text = text.split(pick[key]).join(`\u0001${key}\u0001`); });
      Object.keys(next).forEach(key => { text = text.split(`\u0001${key}\u0001`).join(next[key]); });
      Object.assign(pick, next);
      $('designRequest').value = edited ? text : requestOf(design, pick);
      draw();
    }
    [['designPaper', 'paper'], ['designMain', 'main'], ['designPoint', 'point']].forEach(([id, key]) => $(id).addEventListener('input', event => recolor({[key]: event.target.value})));
    ['designName', 'designSub', 'designOrg'].forEach(id => $(id).addEventListener('input', draw));
    $('designWords').addEventListener('change', draw);
    $('designRequest').addEventListener('input', () => { edited = true; draw(); });
    $('designReset').addEventListener('click', () => { edited = false; $('designRequest').value = requestOf(design, pick); draw(); });
    $('designOpen').addEventListener('click', open);
    $('designBack').addEventListener('click', () => { drawList(); step(false); scroll.scrollTop = listTop; }); // 보던 자리로 돌아갑니다.
    ['designClose', 'designCancel'].forEach(id => $(id).addEventListener('click', () => dialog.close()));
    $('designFill').addEventListener('click', () => { if (apply()) toast(label() + ' 문구와 요청을 넣었습니다. 디자인 만들기를 누르면 해당 면을 채웁니다.'); });
    $('designMake').addEventListener('click', () => { if (!vectorBusy && apply()) generate(); });
    $('designVector').addEventListener('click', async () => {
      if (vectorBusy || isBusy() || (target !== 'spine' && edited)) return;
      if (target === 'spine') { if (apply()) toast('책등을 정확한 폭으로 적용했습니다. 앞·뒷표지는 유지됩니다.'); return; }
      // 배경을 바꾸는 동안 현재 창과 편집 상태를 그대로 유지합니다.
      vectorBusy = true;
      const button = $('designVector'), caption = button.textContent, controls = [...dialog.querySelectorAll('button,input,textarea,select')].map(node => [node,node.disabled]);
      const created = {}, active = app.doc, spec = {...active.spec}, chosen = design, colors = {...pick};
      let applied = false;
      controls.forEach(([node]) => { node.disabled = true; }); button.textContent = '벡터 만드는 중…';
      try {
        for (const face of targetFaces().filter(f => f !== 'spine')) {
          const blob = await vectorBackground(chosen, colors, spec, face);
          created[face] = (await CS.assets.add(blob, {name: chosen.name + ' ' + M.FACE_NAMES[face] + ' (벡터)'})).id;
        }
        if (active === app.doc && dialog.open) applied = apply(created);
        if (applied) toast('벡터 배경을 적용했습니다. PDF는 해상도 제한 없이, PNG는 기본 300dpi로 저장할 수 있습니다.');
      } catch(error) { console.error(error); toast('벡터 디자인을 만들지 못했습니다. ' + (error.message || ''), true); }
      finally {
        if (!applied) Object.values(created).forEach(id => CS.assets.drop(id));
        vectorBusy = false; controls.forEach(([node, disabled]) => { node.disabled = disabled; }); button.textContent = caption; draw();
      }
    });
    dialog.addEventListener('cancel', event => { if (vectorBusy) event.preventDefault(); });
    return {open};
  }

  CS.designs = {DESIGNS, GROUPS, PALETTES, find, colorsOf, requestOf, presetFor, vectorBackground, faceShapes, textItems, preview, create};
})();
