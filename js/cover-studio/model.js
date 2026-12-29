/* 표지 디자인 제작 — 규격·면·요소 모델. 화면(DOM)에 의존하지 않습니다. 모든 길이는 mm입니다. */
(() => {
  'use strict';
  const CS = window.CoverStudio = window.CoverStudio || {};

  const PT = 25.4 / 72;
  const OVERLAP = .2;
  const FACES = ['back', 'spine', 'front'];
  const FACE_NAMES = {back: '뒷표지', spine: '책등', front: '앞표지'};
  const SIZES = {
    a4: ['A4', 210, 297], b5: ['B5', 182, 257], a5: ['A5 (국판)', 148, 210],
    singuk: ['신국판', 152, 225], sabae: ['46배판', 188, 257], b6: ['B6 (46판)', 128, 182]
  };
  /* 내지 종이 한 장 두께(mm). 인쇄물 검토의 책등 계산과 같은 값입니다. */
  const PAPERS = {
    mojo80: ['모조지 80g', .1], mojo100: ['모조지 100g', .114], mojo150: ['모조지 150g', .167],
    art100: ['아트지 100g', .081], art120: ['아트지 120g', .097], art150: ['아트지 150g', .123],
    snow100: ['스노우지 100g', .081], snow120: ['스노우지 120g', .097], snow150: ['스노우지 150g', .123]
  };
  const ROLES = ['title', 'sub', 'org', 'spineTitle', 'spineOrg'];
  const FONT_KEYS = ['pretendard', 'myeongjo', 'batang', 'black', 'pen'];
  const SHAPES = ['rect', 'ellipse', 'line'];
  const MAX_ITEMS = 200;

  const clamp = (value, min, max, fallback = min) => {
    const n = typeof value === 'string' && !value.trim() ? NaN : Number(value);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  };
  const color = (value, fallback) => /^#[0-9a-f]{6}$/i.test(String(value || '')) ? String(value).toLowerCase() : fallback;
  const oneOf = (value, list, fallback) => list.includes(value) ? value : fallback;
  const uid = prefix => prefix + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const safeId = value => /^[A-Za-z0-9_-]{1,60}$/.test(String(value || ''));
  const round = (value, digits = 2) => { const p = 10 ** digits; return Math.round(value * p) / p; };

  function normalizeSpec(raw = {}) {
    return {
      w: clamp(raw.w, 50, 500, 210), h: clamp(raw.h, 50, 500, 297),
      bleed: clamp(raw.bleed, 0, 10, 3), safe: clamp(raw.safe, 0, 40, 10),
      spineMode: oneOf(raw.spineMode, ['auto', 'manual', 'none'], 'auto'),
      spine: clamp(raw.spine, 1, 100, 10),
      pages: Math.round(clamp(raw.pages, 2, 4000, 200)),
      sheet: clamp(raw.sheet, .01, .5, .1), allow: clamp(raw.allow, 0, 20, 0)
    };
  }
  function spineWidth(spec) {
    if (spec.spineMode === 'none') return 0;
    if (spec.spineMode === 'manual') return clamp(spec.spine, 1, 100, 10);
    // 한 장의 앞뒤가 2쪽이므로 홀수 쪽수는 한 장으로 올립니다.
    return clamp(round(Math.ceil(spec.pages / 2) * spec.sheet + spec.allow, 1), 0, 100, 0);
  }

  /* 전체 펼침 좌표(뒷표지 → 책등 → 앞표지, 도련 포함)를 기준 좌표로 씁니다. */
  function geometry(spec) {
    const b = spec.bleed, s = spineWidth(spec);
    const work = {x: 0, y: 0, w: spec.w * 2 + s + b * 2, h: spec.h + b * 2};
    const faces = {back: {x: b, y: b, w: spec.w, h: spec.h}};
    if (s > 0) faces.spine = {x: b + spec.w, y: b, w: s, h: spec.h};
    faces.front = {x: b + spec.w + s, y: b, w: spec.w, h: spec.h};
    // 뒤에 칠하는 면(책등·앞표지) 밑으로 조금 겹쳐, 면 사이에 흰 실선이 비치지 않게 합니다.
    const regions = {back: {x: 0, y: 0, w: b + spec.w + OVERLAP, h: work.h}};
    if (s > 0) regions.spine = {x: b + spec.w, y: 0, w: s + OVERLAP, h: work.h};
    regions.front = {x: b + spec.w + s, y: 0, w: spec.w + b, h: work.h};
    return {bleed: b, safe: spec.safe, spine: s, work, faces, regions, order: FACES.filter(f => faces[f])};
  }
  const grow = (r, by) => ({x: r.x - by, y: r.y - by, w: r.w + by * 2, h: r.h + by * 2});
  /* 화면·출력 한 장이 보여 줄 영역. 한 면만 볼 때는 그 면의 사방 도련까지 보입니다. */
  function viewRegion(geo, view) { return geo.faces[view] ? grow(geo.faces[view], geo.bleed) : geo.work; }
  function faceRegion(geo, face, view) { return geo.faces[view] ? viewRegion(geo, view) : geo.regions[face]; }
  function facesInView(geo, view) { return geo.faces[view] ? [view] : geo.order; }
  function faceAt(geo, x) {
    const s = geo.faces.spine;
    if (s && x >= s.x && x < s.x + s.w) return 'spine';
    return x < geo.faces.front.x ? 'back' : 'front';
  }

  /* 앞뒤를 한 장에 나란히 그린 그림(pair)은 가운데 선에서 양쪽 표지가 만납니다.
     AI가 그 선을 조금 어긋나게 그려도 드러나지 않도록, 책등 쪽으로 더 그린 만큼을 잘라 냅니다. */
  const innerBleed = bleed => Math.max(bleed, 5);
  function pairBox(geo, face) {
    const f = geo.faces[face], b = geo.bleed, i = innerBleed(b);
    return {x: face === 'front' ? f.x - i : f.x - b, y: f.y - b, w: f.w + b + i, h: f.h + b * 2};
  }

  /* 배경 그림은 비율을 지킨 채 영역을 꽉 채우고 넘치는 부분만 잘립니다. */
  function placeArt(geo, face, art, aw, ah) {
    if (art.scope === 'pair' && face !== 'spine') { // 왼쪽 절반은 뒷표지, 오른쪽 절반은 앞표지
      const half = placeIn(pairBox(geo, face), art, aw / 2, ah);
      return {...half, x: face === 'front' ? half.x - half.w : half.x, w: half.w * 2};
    }
    return placeIn(art.scope === 'spread' ? geo.work : grow(geo.faces[face], geo.bleed), art, aw, ah);
  }
  function placeIn(box, art, aw, ah) {
    const k = Math.max(box.w / aw, box.h / ah) * clamp(art.zoom, 1, 4, 1);
    const w = aw * k, h = ah * k;
    return {
      x: box.x + (box.w - w) * (.5 + clamp(art.dx, -1, 1, 0) / 2),
      y: box.y + (box.h - h) * (.5 + clamp(art.dy, -1, 1, 0) / 2), w, h
    };
  }

  function newDoc() {
    return {
      v: 1, name: '', cloudId: '', spec: normalizeSpec(),
      faces: {
        back: {color: '#ffffff', art: null}, spine: {color: '#ffffff', art: null, auto: true},
        front: {color: '#ffffff', art: null}
      },
      items: [], made: [],
      ai: {preset: 'report', target: 'front', request: '', title: 'auto', quality: 'standard', match: true, spine: 'solid', tone: ''},
      design: null
    };
  }
  function normalizeArt(raw) {
    if (!raw || !safeId(raw.asset)) return null;
    return {
      asset: String(raw.asset), scope: oneOf(raw.scope, ['spread', 'pair'], 'face'),
      zoom: clamp(raw.zoom, 1, 4, 1), dx: clamp(raw.dx, -1, 1, 0), dy: clamp(raw.dy, -1, 1, 0)
    };
  }
  function normalizeItem(raw) {
    if (!raw || !['text', 'image', 'shape'].includes(raw.type)) return null;
    const item = {
      id: safeId(raw.id) ? String(raw.id) : uid('i'), type: raw.type, face: oneOf(raw.face, FACES, 'front'),
      x: clamp(raw.x, -2000, 2000, 0), y: clamp(raw.y, -2000, 2000, 0),
      w: clamp(raw.w, .2, 2000, 50), h: clamp(raw.h, .1, 2000, 20),
      rot: ((clamp(raw.rot, -3600, 3600, 0) % 360) + 360) % 360,
      opacity: clamp(raw.opacity, 0, 1, 1), locked: raw.locked === true, hidden: raw.hidden === true
    };
    if (raw.type === 'text' && ROLES.includes(raw.role)) item.role = raw.role;
    if (raw.type === 'text') Object.assign(item, {
      text: String(raw.text ?? '').replace(/\r\n?/g, '\n').slice(0, 3000), font: oneOf(raw.font, FONT_KEYS, 'pretendard'),
      weight: oneOf(Number(raw.weight), [400, 500, 700, 800, 900], 700), size: clamp(raw.size, 4, 400, 24),
      color: color(raw.color, '#111827'), align: oneOf(raw.align, ['left', 'center', 'right'], 'left'),
      line: clamp(raw.line, .8, 3, 1.3), gap: clamp(raw.gap, -20, 100, 0), stack: raw.stack === true, auto: raw.auto === true
    });
    if (raw.type === 'image') {
      if (!safeId(raw.asset)) return null;
      item.asset = String(raw.asset);
    }
    if (raw.type === 'shape') Object.assign(item, {
      shape: oneOf(raw.shape, SHAPES, 'rect'), fill: raw.fill === '' ? '' : color(raw.fill, '#0f766e'),
      stroke: raw.stroke === '' ? '' : color(raw.stroke, ''), line: clamp(raw.line, .05, 30, .5), radius: clamp(raw.radius, 0, 200, 0)
    });
    return item;
  }
  /* 프롬프트: AI에 다시 맡길 때 필요한 네 가지. 어느 면을 채울지는 넣지 않습니다. */
  function normalizePrompt(raw) {
    return {
      preset: safeId(raw?.preset) ? String(raw.preset) : 'report', request: String(raw?.request || '').slice(0, 2000),
      title: oneOf(raw?.title, ['auto', 'top', 'middle', 'bottom'], 'auto'), quality: raw?.quality === 'high' ? 'high' : 'standard'
    };
  }
  /* 디자인 고르기에서 고른 디자인과 바꾼 색·그림 소재. 다시 열면 그대로 이어서 고칩니다. */
  function normalizeDesign(raw) {
    if (!raw || !safeId(raw.key)) return null;
    return {
      key: String(raw.key), paper: color(raw.paper, ''), main: color(raw.main, ''), point: color(raw.point, ''),
      subject: String(raw.subject || '').slice(0, 60)
    };
  }
  /* 저장본·불러온 파일은 믿을 수 없는 값으로 보고 허용한 항목만 다시 만듭니다. */
  function normalizeDoc(raw) {
    const doc = newDoc();
    if (!raw || typeof raw !== 'object') return doc;
    doc.name = String(raw.name || '').slice(0, 80);
    doc.cloudId = safeId(raw.cloudId) ? String(raw.cloudId) : '';
    doc.spec = normalizeSpec(raw.spec);
    FACES.forEach(face => {
      doc.faces[face].color = color(raw.faces?.[face]?.color, '#ffffff');
      doc.faces[face].art = normalizeArt(raw.faces?.[face]?.art);
    });
    doc.faces.spine.auto = raw.faces?.spine?.auto !== false;
    const seen = new Set();
    doc.items = (Array.isArray(raw.items) ? raw.items : []).slice(0, MAX_ITEMS).map(normalizeItem).filter(item => {
      if (!item) return false;
      if (seen.has(item.id)) item.id = uid('i');
      seen.add(item.id);
      return true;
    });
    doc.made = (Array.isArray(raw.made) ? raw.made : []).slice(0, 12).filter(m => m && safeId(m.asset)).map(m => ({
      asset: String(m.asset), target: oneOf(m.target, ['front', 'back', 'spread'], 'front'),
      ...(m.pair === true ? {pair: true} : {}), ...(color(m.tone, '') ? {tone: color(m.tone, '')} : {}),
      // 종류를 함께 남기기 전에 만든 디자인은 요청 문구만 압니다.
      ...(safeId(m.preset) ? normalizePrompt(m) : {request: normalizePrompt(m).request})
    }));
    const ai = raw.ai || {};
    doc.ai = {...normalizePrompt(ai), target: oneOf(ai.target, ['front', 'back', 'spine', 'spread'], 'front'), match: ai.match !== false,
      spine: ai.spine === 'flow' ? 'flow' : 'solid', tone: color(ai.tone, '')};
    doc.design = normalizeDesign(raw.design);
    return doc;
  }
  function usedAssets(doc, includeMade = true) {
    const ids = new Set();
    FACES.forEach(face => doc.faces[face].art && ids.add(doc.faces[face].art.asset));
    doc.items.forEach(item => item.asset && ids.add(item.asset));
    if (includeMade) doc.made.forEach(m => ids.add(m.asset));
    return ids;
  }

  const rad = deg => deg * Math.PI / 180;
  const rotate = (x, y, deg) => { const c = Math.cos(rad(deg)), s = Math.sin(rad(deg)); return {x: x * c - y * s, y: x * s + y * c}; };
  function absRect(geo, item) {
    const face = geo.faces[item.face];
    return face ? {x: face.x + item.x, y: face.y + item.y, w: item.w, h: item.h} : null;
  }
  /* 회전한 요소가 실제로 차지하는 직사각형 */
  function bounds(geo, item) {
    const r = absRect(geo, item);
    if (!r) return null;
    const c = Math.abs(Math.cos(rad(item.rot))), s = Math.abs(Math.sin(rad(item.rot)));
    const w = r.w * c + r.h * s, h = r.w * s + r.h * c;
    return {x: r.x + (r.w - w) / 2, y: r.y + (r.h - h) / 2, w, h};
  }
  /* 끌고 있는 손잡이의 반대쪽을 고정한 채 크기를 바꿉니다. */
  function resize(rect, rot, hx, hy, point, keepRatio, min = 1) {
    const cx = rect.x + rect.w / 2, cy = rect.y + rect.h / 2;
    const a = rotate(-hx * rect.w / 2, -hy * rect.h / 2, rot), ax = cx + a.x, ay = cy + a.y;
    const v = rotate(point.x - ax, point.y - ay, -rot);
    let w = hx ? Math.max(min, v.x * hx) : rect.w, h = hy ? Math.max(min, v.y * hy) : rect.h;
    if (keepRatio && hx && hy) {
      const k = Math.max(w / rect.w, h / rect.h);
      w = rect.w * k; h = rect.h * k;
    }
    const m = rotate(hx * w / 2, hy * h / 2, rot);
    return {x: ax + m.x - w / 2, y: ay + m.y - h / 2, w, h};
  }
  function snapTargets(geo, view, others = []) {
    const xs = [], ys = [], s = geo.safe;
    facesInView(geo, view).forEach(face => {
      const f = geo.faces[face];
      xs.push(f.x, f.x + f.w / 2, f.x + f.w);
      if (face !== 'spine' && f.w > s * 2) xs.push(f.x + s, f.x + f.w - s);
    });
    const f = geo.faces.front;
    ys.push(f.y, f.y + f.h / 2, f.y + f.h);
    if (f.h > s * 2) ys.push(f.y + s, f.y + f.h - s);
    others.forEach(r => { xs.push(r.x, r.x + r.w / 2, r.x + r.w); ys.push(r.y, r.y + r.h / 2, r.y + r.h); });
    return {xs, ys};
  }
  function snap(rect, targets, threshold) {
    const best = (edges, list) => {
      let found = null;
      edges.forEach(edge => list.forEach(t => {
        const d = t - edge;
        if (Math.abs(d) <= threshold && (!found || Math.abs(d) < Math.abs(found.d))) found = {d, at: t};
      }));
      return found;
    };
    const x = best([rect.x, rect.x + rect.w / 2, rect.x + rect.w], targets.xs);
    const y = best([rect.y, rect.y + rect.h / 2, rect.y + rect.h], targets.ys);
    return {dx: x ? x.d : 0, dy: y ? y.d : 0, vx: x ? x.at : null, hy: y ? y.at : null};
  }

  /* 도형은 화면과 PDF가 같은 경로를 씁니다. 왼쪽 위가 (0,0)입니다. */
  function shapePath(item) {
    const {w, h} = item, n = v => round(v, 4);
    if (item.shape === 'line') return `M0 ${n(h / 2)}L${n(w)} ${n(h / 2)}`;
    const K = .5522847498;
    if (item.shape === 'ellipse') {
      const rx = w / 2, ry = h / 2, kx = rx * K, ky = ry * K;
      return `M${n(w)} ${n(ry)}C${n(w)} ${n(ry + ky)} ${n(rx + kx)} ${n(h)} ${n(rx)} ${n(h)}C${n(rx - kx)} ${n(h)} 0 ${n(ry + ky)} 0 ${n(ry)}C0 ${n(ry - ky)} ${n(rx - kx)} 0 ${n(rx)} 0C${n(rx + kx)} 0 ${n(w)} ${n(ry - ky)} ${n(w)} ${n(ry)}Z`;
    }
    const r = Math.min(item.radius || 0, w / 2, h / 2), k = r * (1 - K);
    if (r <= 0) return `M0 0L${n(w)} 0L${n(w)} ${n(h)}L0 ${n(h)}Z`;
    return `M${n(r)} 0L${n(w - r)} 0C${n(w - k)} 0 ${n(w)} ${n(k)} ${n(w)} ${n(r)}L${n(w)} ${n(h - r)}C${n(w)} ${n(h - k)} ${n(w - k)} ${n(h)} ${n(w - r)} ${n(h)}L${n(r)} ${n(h)}C${n(k)} ${n(h)} 0 ${n(h - k)} 0 ${n(h - r)}L0 ${n(r)}C0 ${n(k)} ${n(k)} 0 ${n(r)} 0Z`;
  }

  /* 문구 칸이 아니라 실제 글자가 놓인 자리 */
  function inkBounds(geo, item, laid) {
    if (!laid || item.stack) return bounds(geo, item);
    const w = Math.min(item.w, laid.width), left = {left: 0, center: (item.w - w) / 2, right: item.w - w}[item.align];
    const move = rotate(left + w / 2 - item.w / 2, 0, item.rot);
    return bounds(geo, {...item, x: item.x + item.w / 2 + move.x - w / 2, y: item.y + move.y, w});
  }
  /* 출력 전 확인. assetOf(id)는 {kind,w,h}를 돌려줍니다(이미지는 픽셀 크기). layoutOf는 글자 배치입니다. */
  function check(doc, assetOf, layoutOf = () => null) {
    const geo = geometry(doc.spec), out = [];
    const dpi = (px, mm) => Math.round(px / (mm / 25.4));
    const add = (level, message, extra = {}) => out.push({level, message, ...extra});
    geo.order.forEach(face => {
      const {art} = doc.faces[face], asset = art && assetOf(art.asset);
      if (art && !asset) return add('bad', FACE_NAMES[face] + ' 배경 그림을 찾지 못했습니다. 다시 넣어 주세요.', {face});
      if (asset && asset.kind === 'image') {
        const placed = placeArt(geo, face, art, asset.w, asset.h);
        const d = Math.min(dpi(asset.w, placed.w), dpi(asset.h, placed.h));
        if (d < 300) add('warn', `${FACE_NAMES[face]} 배경 원본이 약 ${d}dpi입니다(권장 300dpi). 300dpi로 저장해도 원본 디테일이 늘지는 않습니다.`, {face});
      }
      if (!art && face !== 'spine' && !doc.items.some(i => i.face === face && !i.hidden)) add('info', FACE_NAMES[face] + '가 비어 있습니다.', {face});
    });
    if (doc.spec.bleed < 3) add('warn', `도련이 ${doc.spec.bleed}mm입니다. 보통 3mm가 필요합니다.`);
    doc.items.forEach(item => {
      if (item.hidden) return;
      const face = geo.faces[item.face], ref = {item: item.id, face: item.face};
      if (!face) return add('warn', '책등이 없어 책등에 놓인 요소는 인쇄되지 않습니다.', ref);
      const label = '“' + itemLabel(item).slice(0, 14) + '”';
      if (item.type === 'text') {
        if (!item.text.trim()) return;
        const b = inkBounds(geo, item, layoutOf(item)), sx = item.face === 'spine' ? 1 : geo.safe, sy = geo.safe, e = .05;
        const outside = b.x < face.x - e || b.y < face.y - e || b.x + b.w > face.x + face.w + e || b.y + b.h > face.y + face.h + e;
        const near = b.x < face.x + sx - e || b.y < face.y + sy - e || b.x + b.w > face.x + face.w - sx + e || b.y + b.h > face.y + face.h - sy + e;
        if (outside) add('bad', label + (item.face === 'spine' ? ' 문구가 책등 폭을 벗어났습니다.' : ' 문구가 재단선을 벗어났습니다.'), ref);
        else if (near) add('warn', label + (item.face === 'spine' ? ' 문구가 책등 가장자리에 붙어 있습니다.' : ' 문구가 안전 영역을 벗어났습니다.'), ref);
        if (item.face === 'spine' && geo.spine < 4) add('warn', `책등이 ${geo.spine}mm로 좁습니다. 책등 문구는 빼는 편이 안전합니다.`, ref);
      }
      const asset = item.type === 'image' && assetOf(item.asset);
      if (item.type === 'image' && !asset) add('bad', '이미지 파일을 찾지 못했습니다. 다시 넣어 주세요.', ref);
      if (asset && asset.kind === 'image') {
        const d = Math.min(dpi(asset.w, item.w), dpi(asset.h, item.h));
        if (d < 300) add('warn', `이미지 원본이 약 ${d}dpi입니다(권장 300dpi). 크기를 줄이거나 더 큰 원본을 써 주세요.`, ref);
      }
    });
    return out;
  }
  function itemLabel(item) {
    if (item.type === 'text') return item.text.trim().replace(/\s+/g, ' ') || '빈 문구';
    if (item.type === 'image') return '이미지';
    return {rect: '사각형', ellipse: '원', line: '선'}[item.shape];
  }

  CS.model = {
    PT, FACES, FACE_NAMES, SIZES, PAPERS, innerBleed, pairBox, MAX_ITEMS, clamp, color, uid, safeId, round, normalizeSpec, spineWidth, geometry, viewRegion, faceRegion,
    facesInView, faceAt, placeArt, newDoc, normalizeDoc, normalizeItem, normalizePrompt, usedAssets, rotate, absRect, bounds, resize,
    snapTargets, snap, shapePath, inkBounds, check, itemLabel
  };
})();
