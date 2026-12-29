/* 표지 디자인 제작 — 디자인 고르기. 디자인 목록(design-list.js)에서 하나를 골라 제목·색·그림 소재만 바꿔 쓰게 합니다. */
(() => {
  'use strict';
  const CS = window.CoverStudio = window.CoverStudio || {};
  const M = CS.model, T = CS.text, NS = 'http://www.w3.org/2000/svg';

  const {GROUPS, PALETTES, DESIGNS} = CS.designList;

  const find = key => DESIGNS.find(d => d.key === key);

  /* ---- 요청과 색 ---- */
  function colorsOf(design, raw = {}) {
    const [paper, main, point = '#111827'] = design.colors;
    return {paper: M.color(raw.paper, paper), main: M.color(raw.main, main), point: M.color(raw.point, point), subject: String(raw.subject || '').trim() || design.subject || ''};
  }
  const requestOf = (design, raw) => design.ask(colorsOf(design, raw));
  /* 요청 문장에 나오지 않는 색은 고르는 칸도 보여 주지 않습니다. */
  const uses = (design, key) => design.ask({paper: '', main: '', point: '', subject: '가', [key]: '\u0001'}).includes('\u0001');
  const bright = hex => [1, 3, 5].reduce((sum, i, n) => sum + parseInt(hex.slice(i, i + 2), 16) * [.3, .59, .11][n], 0);
  const inkOn = hex => bright(hex) < 130 ? '#ffffff' : '#111827';
  /* AI에게 비워 달라고 할 자리: 제목 묶음의 가운데 높이로 정합니다. */
  function titleSpot({text}) {
    const middle = text.y + {top: .1, middle: 0, bottom: -.1}[text.v];
    return middle < .34 ? 'top' : middle < .6 ? 'middle' : 'bottom';
  }

  /* ---- 문구 놓기: 제목·부제목·기관 이름과 책등 문구를 실제 크기로 배치합니다. ---- */
  const guess = (text, size) => [...text].reduce((sum, ch) => sum + (/\s/.test(ch) ? .26 : /[ㄱ-ㆎ가-힣一-龥]/.test(ch) ? .88 : /[A-Z]/.test(ch) ? .68 : .55), 0) * size;
  function measurer(exact) {
    return (text, size, look) => {
      const laid = exact && T.layout({...look, text, size: size / M.PT, w: 9999, gap: 0, line: 1.2, stack: false, align: 'left'});
      return laid ? laid.width : guess(text, size);
    };
  }
  function textItems(design, words, spec, raw, exact = false) {
    const c = colorsOf(design, raw), geo = M.geometry(spec), f = geo.faces.front, L = design.text, width = measurer(exact), out = [];
    const safe = Math.min(geo.safe, f.w / 5, f.h / 5), font = L.font || 'pretendard', bold = L.weight || 800;
    const x = Math.max(L.x * f.w, safe), w = Math.min((L.x + L.w) * f.w, f.w - safe) - x;
    const add = (role, text, size, y, look) => {
      const h = M.round(look.rows * size * look.line, 3);
      out.push(M.normalizeItem({type: 'text', role, face: 'front', text, x, y, w, h, size: M.round(size / M.PT, 1), align: L.align || 'left', auto: false, font, ...look}));
      return h;
    };
    const title = words.title.trim(), sub = words.sub.trim(), org = words.org.trim();
    let below = 0;
    if (title) {
      const look = {font, weight: bold}, count = size => title.split('\n').reduce((n, row) => n + T.wrap(row, w, t => width(t, size, look)).length, 0);
      const longest = size => Math.max(...title.split(/\s+/).map(word => width(word, size, look)));
      const soft = {font, weight: 500}, at = L.y * f.h, least = f.w * .03;
      const plan = size => { // 이 크기로 놓았을 때 제목과 부제목이 차지하는 높이
        const small = Math.max(size * .42, 3.2), gap = sub ? size * .45 : 0;
        const subRows = sub ? sub.split('\n').reduce((n, row) => n + T.wrap(row, w, t => width(t, small, soft)).length, 0) : 0;
        return {small, gap, subRows, high: count(size) * size * 1.22 + gap + subRows * small * 1.4};
      };
      const room = {top: f.h - safe - at - (org ? f.w * .06 : 0), middle: f.h * .5, bottom: at - safe}[L.v];
      let size = Math.min(f.w, f.h) * (L.size || .078);
      while (size > least && (longest(size) > w || count(size) > 3 || plan(size).high > room)) size *= .94;
      size = Math.max(1, Math.floor(size / M.PT)) * M.PT;
      const {small, gap, subRows, high} = plan(size);
      const top = M.clamp({top: at, middle: at - high / 2, bottom: at - high}[L.v], safe, Math.max(safe, f.h - safe - high));
      const used = add('title', title, size, top, {weight: bold, line: 1.22, color: inkOn(c[L.on]), rows: count(size)});
      below = top + high + size * .5;
      if (sub) add('sub', sub, small, top + used + gap, {weight: 500, line: 1.4, color: inkOn(c[L.on]), rows: subRows});
    }
    if (org) {
      let size = Math.max(f.w * .027, 3.2);
      while (size > 2.6 && width(org, size, {font: 'pretendard', weight: 700}) > w) size *= .94;
      const h = size * 1.3, y = M.clamp(Math.max((L.orgY || .92) * f.h - h, below), safe, f.h - safe - h);
      add('org', org, size, y, {weight: 700, line: 1.3, color: inkOn(c[L.orgOn || L.on]), font: 'pretendard', rows: 1});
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
  function drawFace(parent, design, c, face, box) {
    const id = 'csPick-' + ++clipCount, clip = el('clipPath', {id}, parent), g = el('g', {'clip-path': `url(#${id})`}, parent), n = v => M.round(v, 3);
    el('rect', {x: box.x, y: box.y, width: box.w, height: box.h}, clip);
    el('rect', {x: box.x, y: box.y, width: box.w, height: box.h, fill: c[design.bg[face === 'front' ? 0 : 1]]}, g);
    const X = x => n(box.x + x * box.w), Y = y => n(box.y + y * box.h);
    (design[face] || []).forEach(([kind, ...a]) => {
      if (kind === 'r') el('rect', {x: X(a[0]), y: Y(a[1]), width: n(a[2] * box.w), height: n(a[3] * box.h), fill: c[a[4]], opacity: a[5] ?? 1}, g);
      else if (kind === 'g') {
        const fade = el('radialGradient', {id: id + '-' + a[3]}, g);
        [0, 1].forEach(at => el('stop', {offset: at, 'stop-color': c[a[3]], 'stop-opacity': at ? 0 : a[4]}, fade));
        el('circle', {cx: X(a[0]), cy: Y(a[1]), r: n(a[2] * box.w), fill: `url(#${id}-${a[3]})`}, g);
      } else if (kind === 'c') el('circle', {cx: X(a[0]), cy: Y(a[1]), r: n(a[2] * box.w), fill: c[a[3]], opacity: a[4] ?? 1}, g);
      else {
        const d = 'M' + a[0].map(([x, y]) => X(x) + ' ' + Y(y)).join('L');
        if (kind === 'p') el('path', {d: d + 'Z', fill: c[a[1]], opacity: a[2] ?? 1}, g);
        else el('path', {d, fill: 'none', stroke: c[a[1]], 'stroke-width': n(a[2] * box.w), 'stroke-linejoin': 'round'}, g);
      }
    });
  }
  function drawText(parent, item, face, exact) {
    const g = el('g', {transform: `translate(${M.round(face.x + item.x, 3)} ${M.round(face.y + item.y, 3)}) rotate(${item.rot} ${M.round(item.w / 2, 3)} ${M.round(item.h / 2, 3)})`}, parent);
    const laid = exact && T.layout(item);
    if (laid) { el('path', {d: laid.d || 'M0 0', fill: item.color}, g); return; }
    const size = item.size * M.PT, x = {left: 0, center: item.w / 2, right: item.w}[item.align];
    T.wrap(item.text, item.w, t => guess(t, size)).forEach((row, i) => {
      const attrs = {x, y: M.round(size * item.line * (i + .5) + size * .34, 3), 'font-size': size, 'font-weight': item.weight, fill: item.color, 'text-anchor': {left: 'start', center: 'middle', right: 'end'}[item.align]};
      if (item.font !== 'pretendard') attrs['font-family'] = 'serif';
      el('text', attrs, g).textContent = row;
    });
  }
  function preview(design, words, spec, raw, {spread = true, exact = false} = {}) {
    const flat = {...spec, bleed: 0}, geo = M.geometry(flat), c = colorsOf(design, raw), view = spread ? geo.work : geo.faces.front;
    const svg = el('svg', {viewBox: `${view.x} ${view.y} ${view.w} ${view.h}`, role: 'img', 'aria-label': design.name + ' 미리보기'});
    ['back', 'front', 'spine'].filter(face => geo.faces[face] && (spread || face === 'front')).forEach(face => {
      const box = geo.faces[face];
      if (face !== 'spine') drawFace(svg, design, c, face, box);
      else el('rect', {x: box.x - .3, y: box.y, width: box.w + .6, height: box.h, fill: c.main}, svg); // 면 사이에 실선이 비치지 않게 겹칩니다.
    });
    textItems(design, words, flat, raw, exact).forEach(item => { if (spread || item.face === 'front') drawText(svg, item, geo.faces[item.face], exact); });
    return svg;
  }

  /* ---- 고르는 창 ---- */
  function create({app, $, make, toast, change, touched, render, generate, isBusy}) {
    const dialog = $('designDialog');
    const sample = d => { const [title, sub, org] = d.say; return {title, sub, org}; };
    let group = 'all', design = null, pick = null, edited = false, exact = false;
    const wordOf = role => app.doc.items.find(i => i.role === role)?.text || '';
    const ownText = () => app.doc.items.some(i => i.type === 'text' && !i.role && !i.hidden && i.face === 'front');
    const words = () => $('designWords').checked ? {title: $('designName').value, sub: $('designSub').value, org: $('designOrg').value} : {title: '', sub: '', org: ''};

    function drawList() {
      [...$('designGroups').children].forEach(b => { const on = b.value === group; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
      const spec = M.normalizeSpec({w: 210, h: 297, spineMode: 'none'});
      $('designList').replaceChildren(...DESIGNS.filter(d => group === 'all' || d.group === group || d.also?.includes(group)).map(d => {
        const b = make('button', 'cs-design'), now = app.doc.design?.key === d.key;
        b.type = 'button'; b.value = d.key; b.setAttribute('aria-label', d.name + (now ? ' (지금 쓰는 디자인)' : ' 고르기')); b.classList.toggle('on', now);
        b.append(preview(d, sample(d), spec, {}, {spread: false}), make('span', '', d.name));
        b.addEventListener('click', () => choose(d, now ? app.doc.design : {}));
        return b;
      }));
    }
    function step(two) { $('designPick').hidden = two; $('designEdit').hidden = !two; dialog.scrollTop = 0; }
    function choose(next, raw) {
      design = next; pick = colorsOf(design, raw); edited = false;
      if (raw.key && app.doc.ai.request.trim() && app.doc.ai.request.trim() !== requestOf(design, pick).trim()) edited = true;
      $('designEditTitle').textContent = design.name;
      const example = sample(design);
      $('designName').placeholder = '예: ' + example.title; $('designSub').placeholder = '예: ' + example.sub; $('designOrg').placeholder = '예: ' + example.org;
      $('designSubjectRow').hidden = !design.subject;
      $('designSubject').value = pick.subject; $('designSubject').placeholder = '예: ' + design.subject;
      $('designPointRow').hidden = !uses(design, 'point'); $('designPaperRow').hidden = !uses(design, 'paper');
      $('designRequest').value = edited ? app.doc.ai.request : requestOf(design, pick);
      step(true); syncColors(); draw();
      if (window.matchMedia('(min-width: 861px)').matches) $('designName').focus(); // 휴대전화에서는 자판이 미리보기를 가립니다.
      T.loadFor(textItems(design, {title: '가', sub: '가', org: '가'}, app.doc.spec, pick)).then(() => { exact = true; draw(); }).catch(() => {});
    }
    function syncColors() { [['Paper', 'paper'], ['Main', 'main'], ['Point', 'point']].forEach(([id, key]) => { $('design' + id).value = pick[key]; }); }
    function draw() {
      if (!design || $('designEdit').hidden) return;
      const w = words(), shown = $('designWords').checked && !w.title.trim() ? {...w, title: sample(design).title} : w, {spec} = app.doc, spine = M.spineWidth(spec);
      $('designWordFields').hidden = !$('designWords').checked;
      $('designPreview').replaceChildren(preview(design, shown, spec, pick, {exact}));
      const thin = shown.title && spine > 0 && !textItems(design, shown, spec, pick).some(i => i.face === 'spine');
      $('designSpine').textContent = !spine ? '책등이 없는 표지입니다.' : `책등 ${spine}mm는 AI가 그리지 않고 프로그램이 정확한 폭으로 칠합니다.${thin ? ' 폭이 좁아 책등 글자는 넣지 않습니다.' : ''}`;
      $('designMake').disabled = isBusy();
    }
    /* 요청 문장을 직접 고친 뒤에는 바뀐 색이나 소재만 그 문장 안에서 바꿉니다. */
    function set(key, value) {
      const before = pick[key];
      if (!value || value === before) return;
      pick[key] = value;
      if (!edited) $('designRequest').value = requestOf(design, pick);
      else $('designRequest').value = $('designRequest').value.split(before).join(value);
      draw();
    }
    function apply() {
      const doc = app.doc, w = words(), items = textItems(design, $('designWords').checked && !w.title.trim() ? {...w, title: '제목을 입력하세요'} : w, doc.spec, pick, exact);
      const room = M.MAX_ITEMS - doc.items.filter(i => !i.role).length;
      if ($('designWords').checked && items.length > room) { toast(`요소는 ${M.MAX_ITEMS}개까지 놓을 수 있습니다.`, true); return false; }
      change(d => {
        if ($('designWords').checked) d.items = [...d.items.filter(i => !i.role), ...items];
        // 그림이 오기 전에도 글자가 보이도록 바탕색을 먼저 맞춥니다. 그림이 들어오면 그 아래로 가려집니다.
        d.faces.front.color = pick[design.text.on]; d.faces.back.color = pick[design.bg[1]];
        if (d.faces.spine.auto) d.faces.spine.color = pick.main;
      });
      Object.assign(doc.ai, {...M.normalizePrompt({preset: 'minimal', request: $('designRequest').value.trim(), title: titleSpot(design), quality: doc.ai.quality}), target: 'spread', spine: 'solid', tone: pick.main});
      doc.design = {key: design.key, paper: pick.paper, main: pick.main, point: pick.point, subject: pick.subject};
      app.view = 'spread'; app.face = 'front'; app.sel.clear();
      dialog.close(); touched(); render();
      return true;
    }
    function open() {
      ['title', 'sub', 'org'].forEach(role => { $({title: 'designName', sub: 'designSub', org: 'designOrg'}[role]).value = wordOf(role); });
      $('designWords').checked = !ownText();
      group = 'all'; drawList(); step(false);
      dialog.showModal();
    }

    $('designGroups').append(...Object.entries({all: `전체 ${DESIGNS.length}`, ...GROUPS}).map(([key, label]) => { const b = make('button', '', label); b.type = 'button'; b.value = key; return b; }));
    $('designGroups').addEventListener('click', event => { const b = event.target.closest('button'); if (b) { group = b.value; drawList(); } });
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
    $('designSubject').addEventListener('change', event => { set('subject', event.target.value.trim() || design.subject); event.target.value = pick.subject; });
    ['designName', 'designSub', 'designOrg'].forEach(id => $(id).addEventListener('input', draw));
    $('designWords').addEventListener('change', draw);
    $('designRequest').addEventListener('input', () => { edited = true; });
    $('designReset').addEventListener('click', () => { edited = false; $('designRequest').value = requestOf(design, pick); });
    $('designOpen').addEventListener('click', open);
    $('designBack').addEventListener('click', () => { drawList(); step(false); });
    ['designClose', 'designCancel'].forEach(id => $(id).addEventListener('click', () => dialog.close()));
    $('designFill').addEventListener('click', () => { if (apply()) toast('문구와 요청을 넣었습니다. 전체 표지 디자인 만들기를 누르면 그림을 채웁니다.'); });
    $('designMake').addEventListener('click', () => { if (apply()) generate(); });
    return {open};
  }

  CS.designs = {DESIGNS, GROUPS, PALETTES, find, uses, colorsOf, requestOf, textItems, preview, create};
})();
