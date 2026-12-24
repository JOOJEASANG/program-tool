/* 표지 디자인 제작 — 가운데 캔버스. 그리기와 직접 조작(선택·이동·크기·회전·문구 수정)을 맡습니다. */
(() => {
  'use strict';
  const CS = window.CoverStudio = window.CoverStudio || {};
  const M = CS.model, T = CS.text, NS = 'http://www.w3.org/2000/svg';
  const el = (name, attrs = {}, parent = null) => {
    const node = document.createElementNS(NS, name);
    set(node, attrs);
    if (parent) parent.appendChild(node);
    return node;
  };
  const set = (node, attrs) => Object.entries(attrs).forEach(([key, value]) => {
    if (value === null || value === undefined) node.removeAttribute(key);
    else if (node.getAttribute(key) !== String(value)) node.setAttribute(key, value);
  });
  const HANDLES = {
    nw: [-1, -1], n: [0, -1], ne: [1, -1], e: [1, 0], se: [1, 1], s: [0, 1], sw: [-1, 1], w: [-1, 0]
  };
  const handlesFor = item => item.type === 'image' ? ['nw', 'ne', 'se', 'sw']
    : item.type === 'text' ? (item.stack ? ['nw', 'ne', 'se', 'sw'] : ['nw', 'ne', 'se', 'sw', 'e', 'w'])
    : item.shape === 'line' ? ['e', 'w'] : Object.keys(HANDLES);

  function create({scroller, board, app}) {
    const svg = el('svg', {class: 'cs-svg', role: 'application', 'aria-label': '표지 작업 캔버스', tabindex: '0'}, board);
    const defs = el('defs', {}, svg), gArt = el('g', {}, svg), gItems = el('g', {}, svg);
    const gGuides = el('g', {class: 'cs-guides'}, svg), gSelect = el('g', {}, svg);
    const clips = new Map(), arts = new Map(), nodes = new Map();
    let geo, region, scale = 1, fit = 1, drag = null, editing = null, lines = null;

    const clip = (id, r) => {
      if (!clips.has(id)) { const c = el('clipPath', {id: 'csClip-' + id}, defs); clips.set(id, el('rect', {}, c)); }
      set(clips.get(id), {x: r.x, y: r.y, width: r.w, height: r.h});
      return `url(#csClip-${id})`;
    };
    const visible = item => !item.hidden && M.facesInView(geo, app.view).includes(item.face);
    const point = event => {
      const box = svg.getBoundingClientRect();
      return {x: region.x + (event.clientX - box.left) / scale, y: region.y + (event.clientY - box.top) / scale};
    };

    function measure() {
      geo = M.geometry(app.doc.spec);
      region = M.viewRegion(geo, app.view);
      fit = Math.max(.2, Math.min((scroller.clientWidth - 72) / region.w, (scroller.clientHeight - 84) / region.h));
      scale = fit * app.zoom;
      board.style.width = region.w * scale + 'px';
      board.style.height = region.h * scale + 'px';
      set(svg, {width: region.w * scale, height: region.h * scale, viewBox: `${region.x} ${region.y} ${region.w} ${region.h}`});
    }
    function drawArt() {
      const faces = M.facesInView(geo, app.view);
      M.FACES.forEach(face => {
        let entry = arts.get(face);
        if (!entry) {
          const g = el('g', {'data-face': face}, gArt);
          entry = {g, rect: el('rect', {}, g), image: null};
          arts.set(face, entry);
        }
        const show = faces.includes(face);
        set(entry.g, {display: show ? null : 'none'});
        if (!show) return;
        const r = M.faceRegion(geo, face, app.view), bg = app.doc.faces[face], asset = bg.art && app.asset(bg.art.asset);
        set(entry.g, {'clip-path': clip(face, r)});
        set(entry.rect, {x: r.x, y: r.y, width: r.w, height: r.h, fill: bg.color});
        if (!asset) { entry.image?.remove(); entry.image = null; return; }
        if (!entry.image) entry.image = el('image', {preserveAspectRatio: 'none'}, entry.g);
        const p = M.placeArt(geo, face, bg.art, asset.w, asset.h);
        set(entry.image, {href: asset.url, x: p.x, y: p.y, width: p.w, height: p.h});
      });
    }
    function buildItem(item, g) {
      g.replaceChildren();
      if (item.type === 'text') {
        const laid = T.layout(item);
        if (laid) el('path', {d: laid.d || 'M0 0', fill: item.color}, g);
        else {
          const text = el('text', {y: item.size * M.PT, 'font-size': item.size * M.PT, fill: item.color, opacity: .45}, g);
          text.textContent = item.text.split('\n')[0];
        }
      } else if (item.type === 'image') {
        const asset = app.asset(item.asset);
        if (asset) el('image', {href: asset.url, width: item.w, height: item.h, preserveAspectRatio: 'none'}, g);
        else el('rect', {width: item.w, height: item.h, fill: '#fee2e2', stroke: '#b91c1c', 'stroke-width': .3}, g);
      } else {
        const line = item.shape === 'line';
        el('path', {
          d: M.shapePath(item), fill: line ? 'none' : item.fill || 'none',
          stroke: line ? item.fill || '#111827' : item.stroke || 'none', 'stroke-width': item.line
        }, g);
      }
      el('rect', {class: 'cs-hit', x: -1, y: -1, width: item.w + 2, height: item.h + 2, fill: 'transparent'}, g);
    }
    function drawItems() {
      set(gItems, {'clip-path': clip('work', region)});
      const alive = new Set(), order = [];
      app.doc.items.forEach(item => {
        if (!visible(item)) return;
        const r = M.absRect(geo, item);
        alive.add(item.id);
        let entry = nodes.get(item.id);
        if (!entry) { entry = {g: el('g', {class: 'cs-item', 'data-item': item.id}), sig: ''}; nodes.set(item.id, entry); }
        const {x, y, rot, face, locked, hidden, opacity, id, ...look} = item;
        const sig = JSON.stringify(look) + (item.type === 'text' ? Boolean(T.layout(item)) : '') + (item.asset ? app.asset(item.asset)?.url : '');
        if (entry.sig !== sig) { buildItem(item, entry.g); entry.sig = sig; }
        set(entry.g, {
          transform: `translate(${M.round(r.x, 3)} ${M.round(r.y, 3)}) rotate(${item.rot} ${M.round(item.w / 2, 3)} ${M.round(item.h / 2, 3)})`,
          opacity: editing?.id === item.id ? 0 : item.opacity
        });
        entry.g.classList.toggle('locked', item.locked);
        order.push(entry.g);
      });
      nodes.forEach((entry, id) => { if (!alive.has(id)) { entry.g.remove(); nodes.delete(id); } });
      order.forEach((g, i) => { if (gItems.children[i] !== g) gItems.insertBefore(g, gItems.children[i] || null); });
    }
    function drawGuides() {
      gGuides.replaceChildren();
      const px = 1 / scale, spread = app.view === 'spread';
      const line = (r, cls) => el('rect', {class: cls, x: r.x, y: r.y, width: r.w, height: r.h, 'stroke-width': px}, gGuides);
      if (app.guides) {
        const faces = M.facesInView(geo, app.view);
        line({x: region.x + geo.bleed, y: region.y + geo.bleed, w: region.w - geo.bleed * 2, h: region.h - geo.bleed * 2}, 'cs-trim');
        if (spread) {
          const folds = geo.faces.spine ? [geo.faces.spine.x, geo.faces.front.x] : [geo.faces.front.x];
          folds.forEach(x => el('path', {class: 'cs-trim', d: `M${x} ${region.y}V${region.y + region.h}`, 'stroke-width': px}, gGuides));
        }
        faces.filter(f => f !== 'spine').forEach(face => {
          const f = geo.faces[face], s = geo.safe;
          if (s > 0 && f.w > s * 2 && f.h > s * 2) line({x: f.x + s, y: f.y + s, w: f.w - s * 2, h: f.h - s * 2}, 'cs-safe');
        });
      }
      if (spread) geo.order.forEach(face => {
        const f = geo.faces[face];
        const label = el('text', {
          class: 'cs-label' + (app.face === face ? ' on' : ''), 'data-label': face, x: f.x + f.w / 2, y: region.y - 11 * px,
          'font-size': 12.5 * px, 'text-anchor': 'middle'
        }, gGuides);
        label.textContent = face === 'spine' ? `책등 ${geo.spine}` : M.FACE_NAMES[face];
      });
      M.facesInView(geo, app.view).filter(f => f !== 'spine').forEach(face => {
        const bg = app.doc.faces[face], f = geo.faces[face];
        if (bg.art || bg.color !== '#ffffff' || app.doc.items.some(i => i.face === face && !i.hidden)) return;
        const hint = (text, dy, size, cls) => {
          el('text', {class: cls, x: f.x + f.w / 2, y: f.y + f.h / 2 + dy * px, 'font-size': size * px, 'text-anchor': 'middle'}, gGuides).textContent = text;
        };
        hint('빈 ' + M.FACE_NAMES[face], -6, 15, 'cs-hint strong');
        if (f.w * scale > 210) hint('AI 디자인이나 배경으로 채워 보세요', 16, 12.5, 'cs-hint');
      });
      if (lines) {
        if (lines.vx !== null) el('path', {class: 'cs-snap', d: `M${lines.vx} ${region.y}V${region.y + region.h}`, 'stroke-width': px}, gGuides);
        if (lines.hy !== null) el('path', {class: 'cs-snap', d: `M${region.x} ${lines.hy}H${region.x + region.w}`, 'stroke-width': px}, gGuides);
      }
    }
    function drawSelection() {
      gSelect.replaceChildren();
      if (editing) return;
      const px = 1 / scale, chosen = app.selected().filter(visible);
      chosen.forEach(item => {
        const r = M.absRect(geo, item);
        const g = el('g', {transform: `translate(${r.x} ${r.y}) rotate(${item.rot} ${r.w / 2} ${r.h / 2})`}, gSelect);
        const out = 5 * px; // 손잡이가 글자를 가리지 않도록 조금 바깥에 그립니다.
        el('rect', {class: 'cs-box' + (item.locked ? ' locked' : ''), x: -out, y: -out, width: r.w + out * 2, height: r.h + out * 2, 'stroke-width': 1.5 * px}, g);
        if (chosen.length > 1 || item.locked) return;
        const knob = (name, x, y, shape = 'circle') => {
          const h = el('g', {class: 'cs-knob', 'data-handle': name, transform: `translate(${x} ${y})`}, g);
          el('circle', {r: 12 * px, fill: 'transparent'}, h);
          if (shape === 'bar') el('rect', {class: 'cs-dot', x: -3 * px, y: -8 * px, width: 6 * px, height: 16 * px, rx: 3 * px, 'stroke-width': 1.5 * px}, h);
          else el('circle', {class: 'cs-dot', r: 5 * px, 'stroke-width': 1.5 * px}, h);
          return h;
        };
        const small = Math.min(r.w, r.h) * scale < 22;
        handlesFor(item).forEach(name => {
          const [hx, hy] = HANDLES[name];
          if (small && hx && hy && name !== 'se') return;
          const bar = item.type === 'text' && !hy;
          knob(name, (hx + 1) / 2 * r.w + hx * out, (hy + 1) / 2 * r.h + hy * out, bar ? 'bar' : 'circle').style.cursor = cursor(hx, hy, item.rot);
        });
        el('path', {class: 'cs-stem', d: `M${r.w / 2} ${-out}V${-23 * px}`, 'stroke-width': 1.2 * px}, g);
        knob('rotate', r.w / 2, -28 * px).style.cursor = 'grab';
      });
    }
    const cursor = (hx, hy, rot) => {
      const angle = (Math.atan2(hy, hx) * 180 / Math.PI + rot + 360) % 180;
      return ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'][Math.round(angle / 45) % 4];
    };
    function render() {
      measure(); drawArt(); drawItems(); drawGuides(); drawSelection(); placeEditor();
      app.onScale?.(scale, geo, region);
    }

    /* ---- 직접 조작 ---- */
    svg.addEventListener('pointerdown', event => {
      if (event.button) return;
      const handle = event.target.closest('[data-handle]'), hit = event.target.closest('[data-item]');
      const label = event.target.closest('[data-label]');
      if (editing) finishEdit();
      const p = point(event);
      if (label) return app.setFace(label.dataset.label);
      if (handle) {
        const item = app.selected()[0];
        drag = {mode: handle.dataset.handle, start: p, item, rect: M.absRect(geo, item), size: item.size, rot: item.rot};
      } else if (hit) {
        const item = app.doc.items.find(i => i.id === hit.dataset.item);
        if (event.shiftKey) { app.toggle(item.id); if (!app.sel.has(item.id)) return; }
        else if (!app.sel.has(item.id)) app.select([item.id]);
        app.setFace(item.face, true);
        const moving = app.selected().filter(i => !i.locked && visible(i));
        if (!moving.length) return;
        const boxes = moving.map(i => M.bounds(geo, i));
        const x = Math.min(...boxes.map(b => b.x)), y = Math.min(...boxes.map(b => b.y));
        drag = {
          mode: 'move', start: p, from: moving.map(i => ({item: i, x: i.x, y: i.y})),
          box: {x, y, w: Math.max(...boxes.map(b => b.x + b.w)) - x, h: Math.max(...boxes.map(b => b.y + b.h)) - y},
          targets: M.snapTargets(geo, app.view, app.doc.items.filter(i => visible(i) && !moving.includes(i)).map(i => M.bounds(geo, i)))
        };
      } else {
        app.select([]);
        app.setFace(app.view === 'spread' ? M.faceAt(geo, p.x) : app.view);
        return;
      }
      drag.client = {x: event.clientX, y: event.clientY};
      drag.id = event.pointerId;
      svg.setPointerCapture(event.pointerId);
      event.preventDefault();
      svg.focus({preventScroll: true});
    });
    svg.addEventListener('pointermove', event => {
      if (!drag || event.pointerId !== drag.id) return;
      if (!drag.live) {
        if (Math.hypot(event.clientX - drag.client.x, event.clientY - drag.client.y) < 3) return;
        drag.live = true;
        app.begin();
      }
      const p = point(event);
      if (drag.mode === 'move') moveItems(p, event);
      else if (drag.mode === 'rotate') rotateItem(p, event);
      else resizeItem(p, event);
      app.live();
    });
    function moveItems(p, event) {
      let dx = p.x - drag.start.x, dy = p.y - drag.start.y;
      if (event.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
      lines = null;
      if (!event.altKey) {
        const s = M.snap({...drag.box, x: drag.box.x + dx, y: drag.box.y + dy}, drag.targets, 6 / scale);
        dx += s.dx; dy += s.dy;
        if (s.vx !== null || s.hy !== null) lines = s;
      }
      drag.from.forEach(({item, x, y}) => { item.x = M.round(x + dx, 3); item.y = M.round(y + dy, 3); });
    }
    function rotateItem(p, event) {
      const {rect, item} = drag;
      let deg = Math.atan2(p.y - rect.y - rect.h / 2, p.x - rect.x - rect.w / 2) * 180 / Math.PI + 90;
      if (event.shiftKey) deg = Math.round(deg / 15) * 15;
      else { const near = Math.round(deg / 90) * 90; if (Math.abs(deg - near) < 3) deg = near; }
      item.rot = M.round(((deg % 360) + 360) % 360, 1);
    }
    function resizeItem(p, event) {
      const {item, rect} = drag, [hx, hy] = HANDLES[drag.mode], corner = hx && hy;
      const keep = corner && (item.type !== 'shape' || event.shiftKey), at = cornerPoint(rect, item.rot, hx, hy, 1);
      // 손잡이는 상자 바깥에 있으므로, 처음 잡은 곳에서 움직인 만큼만 모서리를 옮깁니다.
      const to = {x: at.x + p.x - drag.start.x, y: at.y + p.y - drag.start.y};
      const r = M.resize(rect, item.rot, hx, hy, to, keep, item.type === 'text' ? 3 : 1);
      const face = geo.faces[item.face];
      if (item.type === 'text' && !corner) item.auto = false;
      if (item.type === 'text' && corner) {
        const k = M.clamp(drag.size * r.w / rect.w, 4, 400) / drag.size;
        item.size = M.round(drag.size * k, 1);
        const q = M.resize(rect, item.rot, hx, hy, cornerPoint(rect, item.rot, hx, hy, k), true, 1);
        Object.assign(r, q);
      }
      Object.assign(item, {x: M.round(r.x - face.x, 3), y: M.round(r.y - face.y, 3), w: M.round(r.w, 3)});
      if (item.type !== 'text' && item.shape !== 'line') item.h = M.round(r.h, 3);
    }
    const cornerPoint = (rect, rot, hx, hy, k) => {
      const a = M.rotate(-hx * rect.w / 2, -hy * rect.h / 2, rot), v = M.rotate(hx * rect.w * k, hy * rect.h * k, rot);
      return {x: rect.x + rect.w / 2 + a.x + v.x, y: rect.y + rect.h / 2 + a.y + v.y};
    };
    const finish = event => {
      if (!drag || event.pointerId !== drag.id) return;
      const done = drag;
      drag = null; lines = null;
      if (!done.live) return;
      if (done.mode === 'move' && app.view === 'spread') done.from.forEach(({item}) => reface(item));
      if (done.mode === 'move') app.setFace(done.from[0].item.face, true);
      app.commit();
    };
    /* 다른 면으로 끌어다 놓으면 그 면의 요소가 됩니다. */
    function reface(item) {
      const r = M.absRect(geo, item), to = M.faceAt(geo, r.x + r.w / 2);
      if (to === item.face) return;
      item.x = M.round(r.x - geo.faces[to].x, 3); item.face = to;
    }
    svg.addEventListener('pointerup', finish);
    svg.addEventListener('pointercancel', finish);
    svg.addEventListener('dblclick', event => {
      // 누르는 동안 캔버스가 포인터를 잡고 있어 event.target은 늘 캔버스입니다.
      const hit = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-item]');
      const item = hit && app.doc.items.find(i => i.id === hit.dataset.item);
      if (item?.type === 'text' && !item.locked) edit(item);
    });
    scroller.addEventListener('pointerdown', event => { if (event.target === scroller || event.target === board) app.select([]); });
    scroller.addEventListener('wheel', event => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      app.setZoom(app.zoom * (event.deltaY < 0 ? 1.12 : 1 / 1.12));
    }, {passive: false});
    new ResizeObserver(() => render()).observe(scroller);

    /* ---- 캔버스 위 문구 수정 ---- */
    const BASE = 100;
    function edit(item) {
      if (item.stack) return app.focusText();
      app.select([item.id]);
      app.begin();
      const area = document.createElement('textarea');
      area.className = 'cs-editor';
      area.value = item.text;
      area.spellcheck = false;
      area.setAttribute('aria-label', '문구 수정');
      board.appendChild(area);
      editing = {id: item.id, area};
      area.addEventListener('input', () => { item.text = area.value.slice(0, 3000); app.live(); });
      area.addEventListener('blur', finishEdit);
      area.addEventListener('keydown', event => {
        event.stopPropagation();
        if (event.key === 'Escape') finishEdit();
      });
      render();
      area.focus(); area.select();
    }
    function placeEditor() {
      if (!editing) return;
      const item = app.doc.items.find(i => i.id === editing.id);
      if (!item || !visible(item)) return finishEdit();
      const r = M.absRect(geo, item), px = item.size * M.PT * scale, k = px / BASE;
      const w = r.w * scale, h = r.h * scale, cx = (r.x - region.x) * scale + w / 2, cy = (r.y - region.y) * scale + h / 2;
      // 공통 스타일시트가 입력 칸 글자 크기를 고정하므로 important로 지정합니다.
      editing.area.style.setProperty('font-size', BASE + 'px', 'important');
      Object.assign(editing.area.style, {
        width: w / k * (item.auto ? 1.02 : 1) + 2 + 'px', height: h / k + 'px', fontFamily: `"${T.family(item.font, item.weight)}", Pretendard, sans-serif`,
        lineHeight: item.line, letterSpacing: item.gap + 'px', textAlign: item.align, color: item.color,
        transform: `translate(${cx}px,${cy}px) rotate(${item.rot}deg) translate(${-w / 2}px,${-h / 2}px) scale(${k})`
      });
    }
    function finishEdit() {
      if (!editing) return;
      const {area, id} = editing;
      editing = null;
      area.remove();
      const item = app.doc.items.find(i => i.id === id);
      if (item && !item.text.trim()) app.doc.items = app.doc.items.filter(i => i !== item);
      app.commit();
    }

    return {render, edit, finishEdit, svg, get geo() { return geo; }, get scale() { return scale; }, get busy() { return Boolean(drag || editing); }};
  }
  CS.stage = {create};
})();
