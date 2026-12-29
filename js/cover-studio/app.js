/* 표지 디자인 제작 — 도구 패널과 작업 상태를 잇는 부분. */
(() => {
  'use strict';
  const CS = window.CoverStudio;
  const M = CS.model, T = CS.text, A = CS.assets, S = CS.store;
  const $ = id => document.getElementById(id);
  const all = (selector, root = document) => [...root.querySelectorAll(selector)];
  const make = (tag, className, text) => { const n = document.createElement(tag); if (className) n.className = className; if (text !== undefined) n.textContent = text; return n; };
  const HISTORY = 100;

  let stage, uid = '', dirtyCloud = false, busyAi = false, timer = 0, aiTimer = 0, uploadTarget = null, started = false;
  let undo = [], redo = [], pending = null, prompts = null, designs = null;

  const app = {
    doc: M.newDoc(), view: 'spread', face: 'front', tool: 'size', sel: new Set(), zoom: 1, guides: true,
    asset: id => A.get(id),
    selected: () => app.doc.items.filter(i => app.sel.has(i.id)),
    select(ids) {
      app.sel = new Set(ids);
      const item = app.selected()[0];
      if (item && app.tool !== 'layers') openTool({text: 'text', image: 'image', shape: 'shape'}[item.type]);
      render();
    },
    toggle(id) { if (app.sel.has(id)) app.sel.delete(id); else app.sel.add(id); app.select([...app.sel]); },
    setFace(face, quiet) { if (app.face !== face) { app.face = face; if (!quiet) app.sel.clear(); } render(); },
    setZoom(zoom) { app.zoom = M.clamp(zoom, .4, 6, 1); stage.render(); },
    begin() { if (pending === null) pending = snapshot(); },
    live() { fitText(); render(); },
    commit() {
      fitText();
      const now = snapshot();
      if (pending !== null && pending !== now) { undo.push(pending); if (undo.length > HISTORY) undo.shift(); redo = []; touched(); }
      pending = null;
      render();
    },
    focusText() { openTool('text'); $('textValue').focus(); $('textValue').select(); },
    onScale(scale, geo) {
      $('sizeInfo').textContent = app.view === 'spread'
        ? `한 면 ${geo.faces.front.w} × ${geo.faces.front.h}mm · ${geo.spine ? `책등 ${geo.spine}mm` : '책등 없음'} · 도련 포함 펼침 ${M.round(geo.work.w, 1)} × ${M.round(geo.work.h, 1)}mm`
        : `${M.FACE_NAMES[app.view]} ${M.round(geo.faces[app.view]?.w || 0, 1)} × ${geo.faces.front.h}mm · 도련 ${geo.bleed}mm`;
    }
  };
  /* 되돌리기는 디자인만 다룹니다. AI로 만든 그림 목록은 되돌려도 남깁니다. */
  const snapshot = () => JSON.stringify({spec: app.doc.spec, faces: app.doc.faces, items: app.doc.items});
  function change(edit) { app.begin(); edit(app.doc); app.commit(); }
  function travel(from, to) {
    stage.finishEdit();
    if (pending !== null) app.commit();
    if (!from.length) return;
    to.push(snapshot());
    Object.assign(app.doc, JSON.parse(from.pop()));
    app.sel = new Set(app.doc.items.filter(i => app.sel.has(i.id)).map(i => i.id));
    fitView(); touched(); render();
  }
  function fitView() {
    const geo = M.geometry(app.doc.spec);
    if (!geo.faces[app.view]) app.view = 'spread';
    if (!geo.faces[app.face]) app.face = 'front';
  }
  /* 문구 칸의 높이는 글자 배치를 따릅니다. 폭을 직접 정하지 않은 문구는 폭도 글자에 맞춥니다. */
  function fitText() {
    const geo = M.geometry(app.doc.spec);
    app.doc.items.forEach(item => {
      if (item.type !== 'text') return;
      let w = item.w;
      if (item.auto && !item.stack) {
        const face = geo.faces[item.face], along = face && (item.rot % 180 ? face.h : face.w);
        const wide = face && T.layout({...item, w: Math.max(10, along - Math.min(geo.safe, along / 4) * 2)});
        if (!wide) return;
        w = M.round(Math.max(wide.width, item.size * M.PT) + .02, 3);
      }
      const laid = T.layout({...item, w});
      if (!laid) return;
      const h = M.round(laid.h, 3);
      if (Math.abs(h - item.h) < .002 && Math.abs(w - item.w) < .002) return;
      // 정렬 기준이 되는 쪽(왼쪽·가운데·오른쪽 위)을 제자리에 둔 채 칸만 바뀝니다.
      const side = {left: -.5, center: 0, right: .5}[item.align];
      const from = M.rotate(side * item.w, -item.h / 2, item.rot), to = M.rotate(side * w, -h / 2, item.rot);
      item.x = M.round(item.x + item.w / 2 + from.x - to.x - w / 2, 3);
      item.y = M.round(item.y + item.h / 2 + from.y - to.y - h / 2, 3);
      item.w = w; item.h = h;
    });
  }
  function touched() {
    dirtyCloud = true;
    $('saveState').textContent = '저장 중…';
    clearTimeout(timer);
    timer = setTimeout(saveNow, 700);
  }
  async function saveNow() {
    clearTimeout(timer); timer = 0;
    if (!uid) return;
    try { await S.saveLocal(uid, app.doc); $('saveState').textContent = '이 브라우저에 자동 저장됨'; }
    catch (error) { console.warn(error); $('saveState').textContent = '자동 저장 실패 · 백업 파일을 받아 두세요'; }
  }

  /* ---- 알림 ---- */
  let toastTimer = 0;
  function toast(message, bad = false) {
    const node = $('toast');
    node.textContent = message; node.className = 'cs-toast' + (bad ? ' bad' : ''); node.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { node.hidden = true; }, bad ? 9000 : 4000);
  }
  const fail = error => { console.error(error); toast(friendly(error), true); };
  function friendly(error) {
    const code = String(error?.code || '');
    if (code.includes('permission-denied') || code.includes('unauthorized')) return '저장 권한을 확인하지 못했습니다. 다시 로그인해 주세요.';
    if (code.includes('unavailable') || code.includes('retry-limit')) return '저장소에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.';
    return /[가-힣]/.test(error?.message || '') ? error.message : '처리하지 못했습니다. 잠시 후 다시 시도해 주세요.';
  }
  async function working(button, label, job) {
    const before = button.textContent;
    button.disabled = true; button.textContent = label;
    try { return await job(); } catch (error) { fail(error); return undefined; }
    finally { button.disabled = false; button.textContent = before; }
  }

  /* ---- 화면 맞추기 ---- */
  function render() { if (!stage) return; stage.render(); sync(); }
  function openTool(tool) {
    app.tool = tool;
    all('[data-tool]').forEach(b => { const on = b.dataset.tool === tool; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    all('[data-panel]').forEach(p => { p.hidden = p.dataset.panel !== tool; });
  }
  const setValue = (node, value) => { if (document.activeElement !== node && node.value !== String(value)) node.value = value; };
  const press = (group, value) => all('button', group).forEach(b => { const on = b.value === String(value); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });

  function sync() {
    const {doc} = app, geo = M.geometry(doc.spec), item = app.selected()[0];
    tabs($('viewTabs'), [['spread', '전체 펼침'], ...geo.order.map(f => [f, M.FACE_NAMES[f]])], app.view, view => {
      app.view = view; app.zoom = 1;
      if (app.tool === 'ai' && app.doc.ai.target !== view) { app.doc.ai.target = view; touched(); }
      if (view !== 'spread') { app.face = view; app.sel = new Set(app.selected().filter(i => i.face === view).map(i => i.id)); }
      render();
    });
    $('undoBtn').disabled = !undo.length; $('redoBtn').disabled = !redo.length;
    $('guideBtn').setAttribute('aria-pressed', app.guides); $('guideBtn').classList.toggle('on', app.guides);
    ({size: syncSize, ai: syncAi, bg: syncBg, layers: syncLayers, work: syncWork}[app.tool] || (() => {}))(geo);
    all('[data-for]').forEach(box => { box.hidden = item?.type !== box.dataset.for; });
    $('commonBox').hidden = !item || !['text', 'image', 'shape', 'layers'].includes(app.tool);
    if (item) syncItem(item);
  }
  function tabs(box, list, active, pick) {
    const key = list.map(([v, l]) => v + l).join();
    if (box.dataset.key !== key) {
      box.dataset.key = key;
      box.replaceChildren(...list.map(([value, label]) => { const b = make('button', '', label); b.type = 'button'; b.value = value; b.addEventListener('click', () => pick(value)); return b; }));
    }
    press(box, active);
  }
  function syncSize(geo) {
    const {spec} = app.doc;
    all('input[data-spec]').forEach(n => setValue(n, spec[n.dataset.spec]));
    press(document.querySelector('.cs-seg[data-spec]'), spec.spineMode);
    const size = Object.entries(M.SIZES).find(([, s]) => s[1] === spec.w && s[2] === spec.h);
    setValue($('sizePreset'), size ? size[0] : 'custom');
    const paper = M.PAPERS[$('paperPreset').value]?.[1] === spec.sheet ? $('paperPreset').value : Object.keys(M.PAPERS).find(key => M.PAPERS[key][1] === spec.sheet);
    setValue($('paperPreset'), paper || 'custom');
    $('spineAuto').hidden = spec.spineMode !== 'auto'; $('spineManual').hidden = spec.spineMode !== 'manual';
    $('spineResult').textContent = `책등 ${geo.spine}mm = 내지 ${Math.ceil(spec.pages / 2)}장 × ${spec.sheet}mm${spec.allow ? ` + ${spec.allow}mm` : ''}`;
  }
  function syncAi() {
    const {ai, faces, design} = app.doc, {spine} = M.geometry(app.doc.spec), name = {front: '앞표지', back: '뒷표지', spine: '책등', spread: '전체 표지'}[ai.target];
    const spineOnly = ai.target === 'spine';
    document.querySelector('[data-ai="target"] button[value="spine"]').disabled = !spine;
    if (spineOnly && !spine) { ai.target = 'front'; return syncAi(); }
    ['preset','request','title','quality'].forEach(key => { document.querySelector(`[data-ai="${key}"]`).closest('.cs-field').hidden = spineOnly; });
    $('recommendOpen').hidden = spineOnly; $('promptKeep').parentElement.hidden = spineOnly;
    ['target', 'title', 'quality', 'preset'].forEach(key => press(document.querySelector(`[data-ai="${key}"]`), ai[key]));
    setValue($('aiRequest'), ai.request);
    press(document.querySelector('[data-ai="spine"]'), ai.spine);
    $('aiSpineRow').hidden = ai.target !== 'spread' || !spine;
    const chosen = design && CS.designs.find(design.key);
    $('designNow').hidden = !chosen; $('designNow').textContent = chosen ? `최근 고른 디자인: ${chosen.name}` : '';
    const other = ai.target === 'front' ? 'back' : 'front';
    $('aiMatchRow').hidden = ai.target === 'spread' || spineOnly || !faces[other].art;
    $('aiMatchText').textContent = (other === 'front' ? '앞표지와' : '뒷표지와') + ' 어울리게';
    document.querySelector('input[data-ai="match"]').checked = ai.match;
    if (!busyAi) {
      $('aiGenerate').disabled = false; $('aiGenerate').textContent = spineOnly ? '책등 디자인 고르기' : name + ' 디자인 만들기';
      $('aiNote').textContent = `누를 때마다 AI 사용 1회가 차감됩니다. ${CS.ai.paired(app.doc) ? `앞뒤 배경이 바뀌고, 책등은 ${spine}mm 폭 그대로 단색으로 칠합니다.` : ai.target === 'spread' ? '앞표지·책등·뒷표지 배경이 모두 바뀝니다.' : `${name} 배경만 바뀝니다.`} 요청 내용과 표지 문구는 외부 AI 이미지 서비스로 전송됩니다.`;
    }
    if (spineOnly && !busyAi) $('aiNote').textContent = '책등은 정확한 폭으로 벡터 색과 문구를 적용합니다. AI 사용 횟수가 차감되지 않으며 앞·뒷표지는 유지됩니다.';
    const made = app.doc.made.filter(m => A.get(m.asset));
    $('madeBox').hidden = !made.length;
    const key = made.map(m => m.asset).join() + ai.target + JSON.stringify(faces);
    if ($('madeList').dataset.key === key) return;
    $('madeList').dataset.key = key;
    $('madeList').replaceChildren(...made.map(m => {
      const b = make('button'), img = make('img'), used = facesOf(m).every(f => faces[f].art?.asset === m.asset || !M.geometry(app.doc.spec).faces[f]);
      b.type = 'button'; b.title = m.request || '요청 문구 없음'; b.classList.toggle('on', used); b.setAttribute('aria-pressed', used);
      img.src = A.get(m.asset).url; img.alt = '';
      b.append(img, make('span', '', {front: '앞', back: '뒤', spread: '전체'}[m.target]));
      b.addEventListener('click', () => applyMade(m));
      const cell = make('div'), more = make('button', 'cs-made-more', '프롬프트');
      more.type = 'button'; more.setAttribute('aria-label', '이 디자인의 프롬프트 보기');
      more.addEventListener('click', () => prompts.showMade(m));
      const actions = make('div', 'cs-made-actions'), del = make('button', 'cs-made-more cs-made-delete', '삭제');
      del.type = 'button'; del.setAttribute('aria-label', '만든 디자인 삭제');
      del.addEventListener('click', () => {
        if (!confirm('만든 디자인 목록에서 삭제할까요? 현재 표지에 적용된 배경과 저장한 프롬프트는 유지됩니다.')) return;
        app.doc.made = app.doc.made.filter(row => row.asset !== m.asset); touched(); render(); toast('만든 디자인을 목록에서 삭제했습니다.');
      });
      actions.append(more, del); cell.append(b, actions);
      return cell;
    }));
  }
  function syncBg(geo) {
    const face = geo.faces[app.face] ? app.face : 'front', bg = app.doc.faces[face], asset = bg.art && A.get(bg.art.asset);
    tabs($('bgFaces'), geo.order.map(f => [f, M.FACE_NAMES[f]]), face, f => { app.face = f; if (app.view !== 'spread') app.view = f; app.sel.clear(); render(); });
    setValue($('bgColor'), bg.color); setValue($('bgColorText'), bg.color);
    $('spineAutoRow').hidden = face !== 'spine'; $('spineAutoColor').checked = app.doc.faces.spine.auto;
    $('artBox').hidden = !bg.art;
    if (!bg.art) return;
    setValue($('artZoom'), bg.art.zoom); setValue($('artX'), bg.art.dx); setValue($('artY'), bg.art.dy);
    if (!asset) { $('artInfo').textContent = '그림 파일을 찾지 못했습니다. 다시 넣어 주세요.'; return; }
    const w = M.placeArt(geo, face, bg.art, asset.w, asset.h).w;
    $('artInfo').textContent = asset.kind === 'pdf' ? 'PDF 원본 그대로 인쇄됩니다.' : `인쇄 해상도 ${Math.round(asset.w / (w / 25.4))}dpi`;
  }
  /* 위치 칸은 돌린 요소도 눈에 보이는 왼쪽 위 모서리를 기준으로 보여 줍니다. */
  function visibleAt(item) {
    const geo = M.geometry(app.doc.spec), face = geo.faces[item.face], b = M.bounds(geo, item);
    return face ? {x: b.x - face.x, y: b.y - face.y} : {x: item.x, y: item.y};
  }
  const shown = (item, key) => key === 'x' || key === 'y' ? M.round(visibleAt(item)[key], 1) : key === 'w' ? M.round(item.w, 1) : item[key];
  function syncItem(item) {
    const list = app.selected(), one = list.length === 1;
    if (item.type === 'text') {
      const sig = item.font;
      if ($('weightSelect').dataset.font !== sig) {
        $('weightSelect').dataset.font = sig;
        $('weightSelect').replaceChildren(...T.FONTS[item.font].weights.map(w => new Option(T.WEIGHT_NAMES[w], w)));
      }
    }
    all('[data-item]').forEach(node => {
      const key = node.dataset.item;
      if (node instanceof SVGElement || !(key in item)) return;
      if (node.classList.contains('cs-seg')) return press(node, item[key]);
      if (node.type === 'checkbox') { node.checked = item[key]; return; }
      if (key === 'weight') return setValue(node, T.weightFor(item.font, item.weight));
      if (node.type === 'color') { if (item[key]) setValue(node, item[key]); return; }
      setValue(node, shown(item, key));
    });
    $('commonNumbers').hidden = !one;
    $('commonTitle').textContent = one ? `위치와 크기 (${M.FACE_NAMES[item.face]} 기준, mm)` : `${list.length}개 선택함`;
    document.querySelector('[data-act="lock"]').textContent = item.locked ? '잠금 해제' : '잠금';
    if (item.type === 'image') {
      const asset = A.get(item.asset);
      $('imageInfo').textContent = !asset ? '파일을 찾지 못했습니다.' : asset.kind === 'pdf' ? `${asset.name} · PDF 원본 그대로 인쇄됩니다.` : `${asset.name} · 인쇄 해상도 ${Math.round(asset.w / (item.w / 25.4))}dpi`;
    }
    if (item.type === 'shape') {
      const line = item.shape === 'line';
      $('fillLabel').textContent = line ? '선 색' : '채우기 색';
      all('[data-shape-box]').forEach(n => { n.hidden = line; });
      document.querySelector('[data-shape-rect]').hidden = item.shape !== 'rect';
      $('fillOn').checked = Boolean(item.fill); $('strokeOn').checked = Boolean(item.stroke);
      $('strokeRow').hidden = line || !item.stroke;
    }
  }
  function syncLayers() {
    const items = [...app.doc.items].reverse();
    if (!items.length) return $('layerList').replaceChildren(make('p', 'cs-note', '아직 놓은 요소가 없습니다. 문구, 이미지, 도형 도구로 추가하세요.'));
    $('layerList').replaceChildren(...items.map(item => {
      const row = make('div', 'cs-layer' + (app.sel.has(item.id) ? ' on' : '') + (item.hidden ? ' off' : ''));
      const name = make('button', 'cs-layer-name');
      name.type = 'button';
      name.append(make('strong', '', M.itemLabel(item)), make('small', '', M.FACE_NAMES[item.face] + (item.locked ? ' · 잠김' : '')));
      name.addEventListener('click', event => {
        if (app.view !== 'spread' && app.view !== item.face) app.view = 'spread';
        if (event.shiftKey) app.toggle(item.id); else app.select([item.id]);
      });
      const button = (text, title, act) => { const b = make('button', '', text); b.type = 'button'; b.title = title; b.setAttribute('aria-label', title); b.addEventListener('click', act); return b; };
      row.append(name, button('▲', '앞으로', () => order([item], 1)), button('▼', '뒤로', () => order([item], -1)),
        button(item.hidden ? '보이기' : '숨기기', item.hidden ? '보이기' : '숨기기', () => change(() => { item.hidden = !item.hidden; })));
      return row;
    }));
  }
  function syncWork() { setValue($('docName'), app.doc.name); }

  /* ---- 요소 ---- */
  function add(items) {
    if (app.doc.items.length + items.length > M.MAX_ITEMS) return toast(`요소는 ${M.MAX_ITEMS}개까지 놓을 수 있습니다.`, true);
    const clean = items.map(M.normalizeItem);
    change(doc => { doc.items.push(...clean); });
    if (app.view !== 'spread' && app.view !== clean[0].face) app.view = clean[0].face;
    app.face = clean[0].face;
    app.select(clean.map(i => i.id));
    return clean;
  }
  function workFace() { const geo = M.geometry(app.doc.spec), face = app.view === 'spread' ? app.face : app.view; return geo.faces[face] ? face : 'front'; }
  function inkFor(face) { // 바탕이 어두우면 흰 글자로 시작합니다.
    const hex = app.doc.faces[face].color, [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
    return !app.doc.faces[face].art && r * .3 + g * .59 + b * .11 < 130 ? '#ffffff' : '#111827';
  }
  function addText(kind) {
    const geo = M.geometry(app.doc.spec);
    let face = kind === 'spine' ? 'spine' : workFace();
    if (kind === 'spine' && !geo.faces.spine) return toast('책등이 없습니다. 규격에서 책등을 먼저 정해 주세요.', true);
    if (face === 'spine' && kind !== 'spine') face = 'front';
    const f = geo.faces[face], safe = Math.min(geo.safe, f.w / 4), base = {type: 'text', auto: true, face, color: inkFor(face), x: safe, w: f.w - safe * 2, h: 10};
    const step = app.doc.items.filter(i => i.face === face && i.type === 'text').length;
    if (kind === 'spine') {
      const size = M.clamp(Math.floor(geo.spine * .55 / M.PT), 6, 28), h = size * M.PT * 1.3, w = f.h - geo.safe * 2;
      add([{...base, text: '책등 제목', size, weight: 700, line: 1.3, align: 'left', rot: 90, w, h, x: f.w / 2 - w / 2, y: f.h / 2 - h / 2}]);
    } else if (kind === 'title') add([{...base, text: '제목을 입력하세요', size: M.round(f.w / 6, 0), weight: 800, line: 1.2, y: f.h * .16 + step * 6}]);
    else if (kind === 'sub') add([{...base, text: '부제목', size: 16, weight: 500, y: f.h * .34 + step * 6}]);
    else add([{...base, text: '본문을 입력하세요', size: 11, weight: 400, line: 1.6, y: f.h * .45 + step * 6}]);
    app.focusText();
  }
  function addShape(shape) {
    const geo = M.geometry(app.doc.spec), face = workFace(), f = geo.faces[face], w = Math.min(60, f.w * .7), h = shape === 'line' ? 3 : shape === 'ellipse' ? w : w * .6;
    add([{type: 'shape', shape, face, x: (f.w - w) / 2, y: (f.h - h) / 2, w, h, fill: '#0f766e', stroke: '', line: shape === 'line' ? .5 : .3}]);
  }
  async function addImages(files, at = null) {
    const items = [];
    for (const file of files) {
      const asset = await A.add(file), geo = M.geometry(app.doc.spec), face = at ? at.face : workFace(), f = geo.faces[face];
      const natural = asset.kind === 'pdf' ? asset.w : asset.w * 25.4 / 300, ratio = asset.h / asset.w;
      const w = Math.min(natural, f.w * .6, f.h * .6 / ratio), h = w * ratio, n = items.length * 4;
      items.push({type: 'image', asset: asset.id, face, w, h, x: (at ? at.x - w / 2 : (f.w - w) / 2) + n, y: (at ? at.y - h / 2 : (f.h - h) / 2) + n});
    }
    if (items.length) add(items);
  }
  function order(items, step) {
    change(doc => {
      const ids = new Set(items.map(i => i.id)), list = doc.items;
      const range = step > 0 ? [...list.keys()].reverse() : [...list.keys()];
      range.forEach(i => { const j = i + step; if (ids.has(list[i].id) && list[j] && !ids.has(list[j].id)) [list[i], list[j]] = [list[j], list[i]]; });
    });
  }
  function duplicate(list = app.selected()) {
    if (list.length) add(list.map(i => ({...structuredClone(i), id: '', role: '', x: i.x + 5, y: i.y + 5, locked: false})));
  }
  function removeSelected() {
    const gone = new Set(app.selected().filter(i => !i.locked).map(i => i.id));
    if (!gone.size) { if (app.sel.size) toast('잠긴 요소입니다. 잠금을 풀고 지워 주세요.', true); return; }
    change(doc => { doc.items = doc.items.filter(i => !gone.has(i.id)); });
    app.select([]);
  }
  function align(mode) {
    const geo = M.geometry(app.doc.spec);
    change(() => app.selected().forEach(item => {
      const f = geo.faces[item.face], b = M.bounds(geo, item);
      if (item.locked || !f) return;
      const sx = item.face === 'spine' ? 0 : geo.safe, sy = geo.safe;
      const x = {left: f.x + sx, cx: f.x + (f.w - b.w) / 2, right: f.x + f.w - sx - b.w}[mode], y = {top: f.y + sy, cy: f.y + (f.h - b.h) / 2, bottom: f.y + f.h - sy - b.h}[mode];
      if (x !== undefined) item.x = M.round(item.x + x - b.x, 3);
      if (y !== undefined) item.y = M.round(item.y + y - b.y, 3);
    }));
  }

  /* ---- 배경 ---- */
  async function setArt(file, faces, scope) {
    const asset = await A.add(file);
    change(doc => faces.forEach(f => { doc.faces[f].art = {asset: asset.id, scope, zoom: 1, dx: 0, dy: 0}; }));
  }
  function moveArt(key, value) { // 전체에 이어진 그림은 세 면을 함께 움직여야 이음새가 맞습니다.
    const art = app.doc.faces[app.face].art;
    if (!art) return;
    M.FACES.map(f => app.doc.faces[f].art).filter(a => a && (a === art || (art.scope === 'spread' && a.scope === 'spread' && a.asset === art.asset))).forEach(a => { a[key] = value; });
  }

  /* ---- AI ---- */
  const facesOf = m => m.pair ? ['back', 'front'] : CS.ai.facesFor(m.target);
  async function applyMade(m) {
    const asset = A.get(m.asset);
    if (!asset) return;
    const spine = app.doc.faces.spine;
    const follow = spine.auto && m.pair;
    const tone = follow ? await (m.tone ? A.nearColor(asset, m.tone) : A.deepColor(asset)).catch(() => m.tone || '') : '';
    change(doc => {
      facesOf(m).forEach(f => { doc.faces[f].art = {asset: m.asset, scope: m.pair ? 'pair' : m.target === 'spread' ? 'spread' : 'face', zoom: 1, dx: 0, dy: 0}; });
      if (m.pair) doc.faces.spine.art = null;
      if (!tone) return;
      doc.faces.spine.color = tone;
      // 색을 따로 고르지 않은 책등 문구는 새 바탕에서 잘 보이는 쪽으로 바꿉니다.
      doc.items.forEach(i => { if (i.type === 'text' && i.face === 'spine' && ['#111827', '#ffffff'].includes(i.color)) i.color = inkFor('spine'); });
    });
  }
  async function generate() {
    if (busyAi) return;
    if (app.doc.ai.target === 'spine') { designs.open('spine'); return; }
    if (!CS.ai.supported(app.doc)) return toast('이 비율로는 AI 디자인을 만들 수 없습니다. 규격을 확인해 주세요.', true);
    const {target, tone} = app.doc.ai, sent = M.normalizePrompt(app.doc.ai), started = Date.now();
    // 요청에 아직 남아 있는 색일 때만 책등 색으로 씁니다.
    const extra = {...(CS.ai.paired(app.doc) ? {pair: true} : {}), ...(tone && sent.request.toLowerCase().includes(tone) ? {tone} : {})};
    busyAi = true;
    $('aiGenerate').disabled = true;
    const tick = () => { $('aiGenerate').textContent = `만드는 중… ${Math.round((Date.now() - started) / 1000)}초`; };
    tick(); aiTimer = setInterval(tick, 1000);
    $('aiNote').textContent = '보통 1~2분 걸립니다. 그동안 문구와 이미지를 계속 편집할 수 있습니다.';
    try {
      const asset = await A.add(await CS.ai.generate(app.doc), {name: 'AI 디자인'}), made = {asset: asset.id, target, ...sent, request: sent.request.trim(), ...extra};
      app.doc.made = [made, ...app.doc.made].slice(0, 12);
      await applyMade(made);
      toast({front: '앞표지', back: '뒷표지', spread: '전체 표지'}[target] + ' 디자인을 채웠습니다. 마음에 들면 프롬프트 저장을, 아니면 되돌리기를 누르세요.');
    } catch (error) { fail(error); }
    finally { busyAi = false; clearInterval(aiTimer); touched(); render(); }
  }

  /* ---- 작업 열기 ---- */
  function replaceDoc(doc) {
    app.doc = doc; undo = []; redo = []; pending = null;
    app.sel.clear(); app.view = 'spread'; app.face = 'front'; app.zoom = 1;
    T.loadFor(doc.items).catch(() => {}).finally(() => { fitText(); render(); });
    touched(); render();
  }
  function mayLeave() {
    if (busyAi) { toast('AI 디자인을 만드는 중입니다. 끝난 뒤에 바꿔 주세요.', true); return false; }
    const empty = !app.doc.items.length && M.FACES.every(f => !app.doc.faces[f].art);
    return empty || !dirtyCloud || confirm('지금 작업은 계정에 저장되지 않았습니다. 다른 작업으로 바꾸면 사라집니다. 계속할까요?');
  }
  function opened({doc, failed}, name) {
    replaceDoc(doc); dirtyCloud = false;
    toast(failed ? `${name} 작업을 열었지만 이미지 ${failed}개를 읽지 못했습니다.` : `${name} 작업을 열었습니다.`, Boolean(failed));
  }
  const dateText = value => { const d = value?.toDate ? value.toDate() : null; return d ? d.toLocaleDateString('ko-KR', {month: 'long', day: 'numeric'}) : ''; };
  async function showCloud() {
    $('cloudNote').textContent = '불러오는 중…';
    try {
      const rows = await S.list();
      $('cloudNote').textContent = rows.length ? `계정에 ${rows.length}개 / 최대 ${S.CLOUD_COUNT}개` : '계정에 저장한 작업이 없습니다.';
      $('cloudList').replaceChildren(...rows.map(row => workRow(row.name, row.openable ? `${row.width} × ${row.height}mm · ${dateText(row.updatedAt)}` : '없어진 예전 편집기의 작업', [
        ...(row.openable ? [['열기', async () => { if (mayLeave()) opened(await S.open(row), row.name); }]] : []),
        ['삭제', async () => { if (!confirm(`“${row.name}” 작업을 계정에서 지울까요?`)) return; await S.remove(row); if (app.doc.cloudId === row.id) app.doc.cloudId = ''; await showCloud(); }]
      ], row.id === app.doc.cloudId)));
    } catch (error) { console.warn(error); $('cloudNote').textContent = '저장한 작업을 불러오지 못했습니다. ' + friendly(error); }
  }
  function workRow(title, detail, acts, current) {
    const row = make('div', 'cs-work-row' + (current ? ' on' : '')), copy = make('div');
    copy.append(make('strong', '', title), make('small', '', detail));
    row.append(copy, ...acts.map(([label, act]) => { const b = make('button', '', label); b.type = 'button'; b.addEventListener('click', () => working(b, '…', act)); return b; }));
    return row;
  }

  /* ---- 저장하기 창 ---- */
  function openExport() {
    stage.finishEdit();
    const found = M.check(app.doc, id => A.get(id), T.layout);
    $('exportState').textContent = '';
    const hasSpine = Boolean(M.geometry(app.doc.spec).spine);
    $('exportSpineRow').hidden = !hasSpine;
    if (!hasSpine && document.querySelector('input[name="layout"][value="spine"]').checked) document.querySelector('input[name="layout"][value="spread"]').checked = true;
    $('checkList').replaceChildren(...(found.length ? found.map(row => {
      const li = make('li', row.level);
      if (!row.item && !row.face) { li.textContent = row.message; return li; }
      const b = make('button', '', row.message);
      b.type = 'button';
      b.addEventListener('click', () => {
        $('exportDialog').close(); app.view = 'spread'; app.face = row.face;
        if (row.item) app.select([row.item]); else { openTool('bg'); render(); }
      });
      li.append(b);
      return li;
    }) : [make('li', 'ok', '눈에 띄는 문제가 없습니다.')]));
    $('exportDialog').showModal();
  }
  async function runExport(kind) {
    const button = $(kind === 'pdf' ? 'exportPdf' : 'exportPng'), layout = document.querySelector('input[name="layout"]:checked').value;
    const name = app.doc.name.trim() || '표지', progress = text => { $('exportState').textContent = text; };
    const ok = await working(button, '만드는 중…', async () => {
      if (kind === 'pdf') CS.exporter.download(await CS.exporter.pdf(app.doc, {layout, marks: $('markOn').checked, progress}), `${name}${layout === 'faces' ? '_면별' : layout === 'spread' ? '_펼침' : '_' + M.FACE_NAMES[layout]}.pdf`);
      else for (const view of layout === 'faces' ? M.geometry(app.doc.spec).order : [layout]) {
        const {blob, dpi} = await CS.exporter.png(app.doc, {view, progress});
        CS.exporter.download(blob, `${name}_${view === 'spread' ? '펼침' : M.FACE_NAMES[view]}_${dpi}dpi.png`);
      }
      return true;
    });
    progress(ok ? '저장했습니다. 내려받은 파일을 열어 한 번 더 확인해 주세요.' : '저장하지 못했습니다. ' + $('toast').textContent);
  }

  /* ---- 입력 연결 ---- */
  function bind() {
    all('[data-tool]').forEach(b => b.addEventListener('click', () => { openTool(b.dataset.tool); render(); if (app.tool === 'work') showCloud(); }));
    $('sizePreset').append(...Object.entries(M.SIZES).map(([key, s]) => new Option(`${s[0]} · ${s[1]} × ${s[2]}mm`, key)), new Option('직접 입력', 'custom'));
    $('sizePreset').addEventListener('change', event => { const s = M.SIZES[event.target.value]; if (s) change(doc => { doc.spec.w = s[1]; doc.spec.h = s[2]; }); });
    $('paperPreset').append(...Object.entries(M.PAPERS).map(([key, p]) => new Option(`${p[0]} · ${p[1]}mm`, key)), new Option('직접 입력', 'custom'));
    $('paperPreset').addEventListener('change', event => { const p = M.PAPERS[event.target.value]; if (p) change(doc => { doc.spec.sheet = p[1]; }); });
    all('input[data-spec]').forEach(node => node.addEventListener('change', () => {
      change(doc => { doc.spec = M.normalizeSpec({...doc.spec, [node.dataset.spec]: node.value === '' ? doc.spec[node.dataset.spec] : node.value}); });
      node.value = app.doc.spec[node.dataset.spec];
    }));
    document.querySelector('.cs-seg[data-spec]').addEventListener('click', event => {
      const mode = event.target.closest('button')?.value;
      if (mode) { change(doc => { if (mode === 'manual' && M.spineWidth(doc.spec)) doc.spec.spine = M.spineWidth(doc.spec); doc.spec.spineMode = mode; }); fitView(); render(); }
    });

    $('aiPresets').append(...Object.entries(CS.ai.PRESETS).map(([key, p]) => { const b = make('button', '', p[0]); b.type = 'button'; b.value = key; return b; }));
    all('[data-ai]').forEach(node => {
      const key = node.dataset.ai;
      if (node.matches('textarea')) node.addEventListener('input', () => { app.doc.ai.request = node.value; touched(); });
      else if (node.matches('input')) node.addEventListener('change', () => { app.doc.ai.match = node.checked; touched(); });
      else node.addEventListener('click', event => {
        const value = event.target.closest('button')?.value;
        if (!value) return;
        app.doc.ai[key] = value;
        if (key === 'target') { app.view = value; app.zoom = 1; app.sel.clear(); }
        if (key === 'target' && value !== 'spread') app.face = value;
        touched(); render();
      });
    });
    $('aiGenerate').addEventListener('click', generate);
    prompts = CS.prompts.create({app, $, make, toast, friendly, dateText, touched, render});
    designs = CS.designs.create({app, $, make, toast, change, touched, render, generate, isBusy: () => busyAi});

    const face = () => app.doc.faces[app.face];
    $('bgColor').addEventListener('input', event => { app.begin(); face().color = event.target.value; if (app.face === 'spine') face().auto = false; app.live(); });
    $('bgColor').addEventListener('change', () => app.commit());
    $('bgColorText').addEventListener('change', event => { const c = M.color(event.target.value.replace(/^#?/, '#'), ''); if (c) change(() => { face().color = c; if (app.face === 'spine') face().auto = false; }); event.target.value = face().color; });
    $('spineAutoColor').addEventListener('change', event => change(doc => { doc.faces.spine.auto = event.target.checked; }));
    $('bgPick').addEventListener('click', () => { uploadTarget = {faces: [app.face], scope: 'face'}; $('bgFile').click(); });
    $('bgPickSpread').addEventListener('click', () => { uploadTarget = {faces: M.FACES, scope: 'spread'}; $('bgFile').click(); });
    $('bgFile').addEventListener('change', event => { const file = event.target.files[0]; event.target.value = ''; if (file) setArt(file, uploadTarget.faces, uploadTarget.scope).catch(fail); });
    [['artZoom', 'zoom'], ['artX', 'dx'], ['artY', 'dy']].forEach(([id, key]) => {
      $(id).addEventListener('input', event => { app.begin(); moveArt(key, Number(event.target.value)); app.live(); });
      $(id).addEventListener('change', () => app.commit());
    });
    $('artClear').addEventListener('click', () => change(() => { face().art = null; }));

    $('textAdd').addEventListener('click', event => { const kind = event.target.closest('button')?.value; if (kind) addText(kind); });
    $('shapeAdd').addEventListener('click', event => { const shape = event.target.closest('button')?.value; if (shape) addShape(shape); });
    $('fontSelect').append(...Object.entries(T.FONTS).map(([key, f]) => new Option(f.name, key)));
    all('.cs-panel [data-item]').forEach(bindItem);
    $('fillOn').addEventListener('change', event => change(() => each('shape', i => { i.fill = event.target.checked ? '#0f766e' : ''; if (!i.fill && !i.stroke) i.stroke = '#111827'; })));
    $('strokeOn').addEventListener('change', event => change(() => each('shape', i => { i.stroke = event.target.checked ? '#111827' : ''; if (!i.fill && !i.stroke) i.fill = '#0f766e'; })));
    $('imagePick').addEventListener('click', () => $('imageFile').click());
    $('imageFile').addEventListener('change', event => { const files = [...event.target.files]; event.target.value = ''; addImages(files).catch(fail); });
    all('[data-align]').forEach(b => b.addEventListener('click', () => align(b.dataset.align)));
    all('[data-act]').forEach(b => b.addEventListener('click', () => ({
      front: () => order(app.selected(), 1), back: () => order(app.selected(), -1), copy: () => duplicate(), delete: removeSelected,
      lock: () => change(() => { const lock = !app.selected()[0].locked; app.selected().forEach(i => { i.locked = lock; }); })
    })[b.dataset.act]()));

    $('undoBtn').addEventListener('click', () => travel(undo, redo));
    $('redoBtn').addEventListener('click', () => travel(redo, undo));
    $('guideBtn').addEventListener('click', () => { app.guides = !app.guides; render(); });
    $('zoomIn').addEventListener('click', () => app.setZoom(app.zoom * 1.25));
    $('zoomOut').addEventListener('click', () => app.setZoom(app.zoom / 1.25));
    $('zoomFit').addEventListener('click', () => app.setZoom(1));
    $('exportBtn').addEventListener('click', openExport);
    $('exportClose').addEventListener('click', () => $('exportDialog').close());
    $('exportPdf').addEventListener('click', () => runExport('pdf'));
    $('exportPng').addEventListener('click', () => runExport('png'));
    $('helpBtn').addEventListener('click', () => window.ProgramManualHomeModal?.open?.('ai-design-maker', $('helpBtn')));

    $('docName').addEventListener('input', event => { app.doc.name = event.target.value; touched(); });
    $('cloudSave').addEventListener('click', () => working($('cloudSave'), '저장 중…', async () => {
      stage.finishEdit();
      app.doc.cloudId = await S.save(app.doc);
      dirtyCloud = false; saveNow(); await showCloud(); toast('계정에 저장했습니다.');
    }));
    $('newDoc').addEventListener('click', () => { if (mayLeave()) { replaceDoc(M.newDoc()); dirtyCloud = false; openTool('size'); render(); } });
    $('fileSave').addEventListener('click', () => working($('fileSave'), '만드는 중…', async () => CS.exporter.download(await S.pack(app.doc), (app.doc.name.trim() || '표지') + '.cover.json')));
    $('fileOpen').addEventListener('click', () => $('workFile').click());
    $('workFile').addEventListener('change', event => { const file = event.target.files[0]; event.target.value = ''; if (file && mayLeave()) S.unpack(file).then(r => opened(r, file.name)).catch(fail); });
    $('oldLoad').addEventListener('click', () => working($('oldLoad'), '불러오는 중…', async () => {
      const rows = await S.listOld();
      $('oldList').replaceChildren(...(rows.length ? rows.map(row => workRow(row.title || '제목 없는 표지', `${row.trimWidth} × ${row.trimHeight}mm · ${dateText(row.createdAt)}`, [
        ['가져오기', async () => { if (mayLeave()) { opened(await S.openOld(row), row.title || '예전 표지'); dirtyCloud = true; } }]])) : [make('p', 'cs-note', '예전에 저장한 표지가 없습니다.')]));
    }));
    $('logoutBtn').addEventListener('click', async () => { if (busyAi) return toast('AI 디자인을 만드는 중입니다. 끝난 뒤에 로그아웃해 주세요.', true); await saveNow(); await window.auth.signOut(); });

    const scroller = $('scroller');
    ['dragenter', 'dragover'].forEach(name => scroller.addEventListener(name, event => { event.preventDefault(); scroller.classList.add('drop'); }));
    ['dragleave', 'drop'].forEach(name => scroller.addEventListener(name, event => { event.preventDefault(); scroller.classList.remove('drop'); }));
    scroller.addEventListener('drop', event => {
      const files = [...(event.dataTransfer?.files || [])];
      if (!files.length) return;
      const box = stage.svg.getBoundingClientRect(), geo = stage.geo, region = M.viewRegion(geo, app.view);
      const x = region.x + (event.clientX - box.left) / stage.scale, y = region.y + (event.clientY - box.top) / stage.scale;
      const to = app.view === 'spread' ? M.faceAt(geo, x) : app.view;
      addImages(files, {face: to, x: x - geo.faces[to].x, y: y - geo.faces[to].y}).catch(fail);
    });
    document.addEventListener('keydown', keys);
    window.addEventListener('beforeunload', event => { if (timer || busyAi) { saveNow(); event.preventDefault(); } });
    T.onLoad = () => { fitText(); render(); };
  }
  const each = (type, act) => app.selected().filter(i => i.type === type && !i.locked).forEach(act);
  /* 세로 쌓기를 켜고 끌 때 보이던 자리(위쪽 끝과 가운데)를 지킵니다. 책등에서는 끄면 다시 눕힌 글이 됩니다. */
  function turnText(item, before) {
    const seen = visibleAt(before), size = item.size * M.PT, box = M.bounds(M.geometry(app.doc.spec), before), middle = seen.x + box.w / 2;
    item.rot = !item.stack && item.face === 'spine' ? 90 : 0;
    item.auto = true;
    item.w = item.stack ? M.round(size * 1.2, 3) : Math.max(60, size * 1.2);
    item.h = M.round(size * item.line, 3);
    item.x = M.round(middle - item.w / 2, 3);
    item.y = M.round(item.rot ? seen.y + item.w / 2 - item.h / 2 : seen.y, 3);
  }
  function bindItem(node) {
    const key = node.dataset.item, types = {text: 'text', image: 'image', shape: 'shape'}, panel = node.closest('[data-panel]')?.dataset.panel;
    const targets = () => app.selected().filter(i => !i.locked && key in i && (!types[panel] || i.type === panel));
    const write = raw => targets().forEach(item => {
      const before = {...item}, next = M.normalizeItem({...item, [key]: raw});
      if (key === 'x' || key === 'y') next[key] = M.round(before[key] + next[key] - visibleAt(before)[key], 3);
      Object.assign(item, next);
      if (key === 'w' && item.type === 'image') item.h = M.round(before.h * item.w / before.w, 3);
      if (key === 'w' && item.type === 'text') item.auto = false;
      if (key === 'font') item.weight = T.weightFor(item.font, item.weight);
      if (key === 'stack') turnText(item, before);
    });
    if (node.classList.contains('cs-seg')) return node.addEventListener('click', event => { const v = event.target.closest('button')?.value; if (v) change(() => write(v)); });
    if (node.type === 'checkbox') return node.addEventListener('change', () => change(() => write(node.checked)));
    const isCode = node.type === 'text', value = () => isCode ? node.value.trim().replace(/^#?/, '#') : node.value;
    const usable = () => node.tagName === 'TEXTAREA' || (node.value !== '' && (!isCode || /^#[0-9a-f]{6}$/i.test(value())));
    node.addEventListener('input', () => { if (usable()) { app.begin(); write(value()); app.live(); } });
    node.addEventListener('change', () => {
      if (usable()) { app.begin(); write(value()); }
      app.commit();
      const item = targets()[0];
      if (item && node.tagName !== 'TEXTAREA' && key !== 'weight') node.value = shown(item, key);
    });
  }
  function keys(event) {
    if (document.querySelector('dialog[open]') || document.querySelector('.ps-manual-layer.open')) return;
    const typing = event.target.closest?.('input:not([type=range]):not([type=checkbox]):not([type=color]),textarea,select'), ctrl = event.ctrlKey || event.metaKey, key = event.key.toLowerCase();
    if (ctrl && key === 's') { event.preventDefault(); saveNow(); return; }
    if (typing) return;
    if (ctrl && key === 'z') { event.preventDefault(); if (event.shiftKey) travel(redo, undo); else travel(undo, redo); return; }
    if (ctrl && key === 'y') { event.preventDefault(); travel(redo, undo); return; }
    if (ctrl && key === 'd') { event.preventDefault(); duplicate(); return; }
    if (ctrl && key === 'a') { event.preventDefault(); app.select(app.doc.items.filter(i => !i.hidden && !i.locked && (app.view === 'spread' || i.face === app.view)).map(i => i.id)); return; }
    if (!app.sel.size) return;
    if (key === 'delete' || key === 'backspace') { event.preventDefault(); removeSelected(); return; }
    if (key === 'escape') { app.select([]); return; }
    if (key === 'enter' && app.selected().length === 1 && app.selected()[0].type === 'text') { event.preventDefault(); stage.edit(app.selected()[0]); return; }
    const move = {arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1]}[key];
    if (!move || event.target.closest?.('input')) return;
    event.preventDefault();
    const step = event.shiftKey ? 5 : .5;
    change(() => app.selected().filter(i => !i.locked).forEach(i => { i.x = M.round(i.x + move[0] * step, 3); i.y = M.round(i.y + move[1] * step, 3); }));
  }

  /* ---- 시작 ---- */
  async function start(user) {
    let doc = null, note = '';
    $('authMessage').textContent = '작업을 불러오고 있습니다.';
    try { doc = await S.loadLocal(user.uid); }
    catch (error) { console.warn(error); note = '이 브라우저에 저장된 작업을 열지 못했습니다'; }
    uid = user.uid;
    app.doc = doc || M.newDoc(); dirtyCloud = Boolean(doc);
    undo = []; redo = []; pending = null; app.sel.clear();
    $('userName').textContent = user.displayName || user.email || '사용자';
    $('authGate').hidden = true; $('studio').hidden = false;
    if (!started) {
      started = true;
      stage = CS.stage.create({scroller: $('scroller'), board: $('board'), app});
      bind(); openTool('size');
    }
    if (note) $('saveState').textContent = note;
    fitView(); render();
    T.loadFor([{type: 'text', font: 'pretendard', weight: 700}, ...app.doc.items])
      .catch(() => toast('글꼴을 내려받지 못했습니다. 인터넷 연결을 확인하고 새로고침해 주세요.', true))
      .finally(() => { fitText(); render(); });
  }
  function gate(message, login) { $('studio').hidden = true; $('authGate').hidden = false; $('authMessage').textContent = message; $('authLogin').hidden = !login; }
  function authorize() {
    if (!window.auth) return gate('로그인 모듈을 불러오지 못했습니다. 새로고침해 주세요.', true);
    window.auth.onAuthStateChanged(async user => {
      if (!user) { uid = ''; app.doc = M.newDoc(); return gate('표지 디자인 제작을 사용하려면 로그인해 주세요.', true); }
      try {
        const access = await window.ProgramAccess.getAccess(user);
        if (!access.approved) return gate('관리자 승인 후 사용할 수 있습니다.', false);
        await start(user);
      } catch (error) { console.error(error); gate('사용 권한을 확인하지 못했습니다. 잠시 후 새로고침해 주세요.', true); }
    });
  }
  CS.app = app;
  authorize();
})();
