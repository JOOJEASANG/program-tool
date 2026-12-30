/* 표지 디자인 제작 — 내 프롬프트 창. 잘 나온 AI 요청을 이름과 작은 그림으로 저장하고, 다른 표지에서 다시 불러옵니다. */
(() => {
  'use strict';
  const CS = window.CoverStudio = window.CoverStudio || {};
  const M = CS.model, A = CS.assets, S = CS.store;
  const presetName = key => (CS.ai.PRESETS[key] || CS.ai.PRESETS.other)[0];
  // 그림이 없는 칸에 브라우저가 깨진 그림 표시를 그리지 않게 합니다.
  const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  const TITLES = {auto: '', top: '문구 자리 위', middle: '문구 자리 가운데', bottom: '문구 자리 아래'};
  const summary = p => [presetName(p.preset), TITLES[p.title], p.quality === 'high' ? '고품질' : ''].filter(Boolean).join(' · ');
  const nameFor = p => p.request.trim().split(/[\n,.]/)[0].slice(0, 24).trim() || `${presetName(p.preset)} 표지`;

  function create({app, $, make, toast, friendly, dateText, touched, render}) {
    let rows = null, entry = null;
    const dialog = $('promptDialog');

    /* 대화 창이 떠 있는 동안에는 바깥 알림이 가려지므로 창 안에 씁니다. */
    function note(text, bad = false) { $('promptNote').textContent = text; $('promptNote').classList.toggle('bad', bad); }
    async function working(button, label, job) {
      const before = button.textContent;
      button.disabled = true; button.textContent = label;
      try { await job(); return true; }
      catch (error) { console.error(error); note(friendly(error), true); $('promptNote').scrollIntoView({block: 'nearest'}); return false; }
      finally { button.disabled = false; button.textContent = before; }
    }
    /* 만든 디자인의 프롬프트. 종류를 기억하지 못하는 예전 기록은 지금 고른 종류를 그대로 씁니다. */
    const ofMade = made => M.normalizePrompt({...app.doc.ai, ...made});
    const madeLike = p => app.doc.made.find(m => A.get(m.asset) && S.samePrompt(ofMade(m), p));

    /* ---- 불러오기 ---- */
    function use(p, source = dialog, recommended = false) {
      const next = M.normalizePrompt(p), {ai} = app.doc;
      if (!CS.ai.PRESETS[next.preset]) next.preset = 'other';
      const written = ai.request.trim(), kept = !written || written === next.request.trim()
        || app.doc.made.some(m => m.request.trim() === written) || rows?.some(r => r.request.trim() === written);
      if (!kept && !confirm('지금 적어 둔 요청은 저장하지 않았습니다. 불러온 프롬프트로 바꿀까요?')) return;
      Object.assign(ai, next);
      if (recommended) { app.doc.design = null; ai.tone = ''; ai.target = target; app.view = target; app.face = target === 'spread' ? 'front' : target; app.zoom = 1; app.sel.clear(); }
      source.close(); touched(); render();
      toast('프롬프트를 불러왔습니다. 디자인 만들기를 누르면 이 내용으로 새로 그립니다.');
    }

    /* ---- 저장 칸 ---- */
    async function openForm(p, {asset = null, reuse = false} = {}) {
      const now = entry = {...M.normalizePrompt(p), id: p.id || '', name: p.name || nameFor(M.normalizePrompt(p)), thumb: p.thumb || ''};
      $('promptForm').hidden = false; $('promptReuse').hidden = !reuse;
      $('promptName').value = now.name;
      $('promptText').textContent = now.request || '요청 문구 없이 종류만 고른 프롬프트입니다.';
      $('promptMeta').textContent = summary(now);
      picture(now.thumb);
      $(reuse ? 'promptReuse' : 'promptName').focus();
      if (asset) {
        now.thumb = await A.thumb(asset.url).catch(() => '');
        if (entry === now) picture(now.thumb);
      }
    }
    function picture(src) { $('promptThumb').hidden = !src; if (src) $('promptThumb').src = src; else $('promptThumb').removeAttribute('src'); }
    function closeForm() { entry = null; $('promptForm').hidden = true; }
    const save = () => working($('promptSave'), '저장 중…', async () => {
      if (!entry) return;
      entry.name = $('promptName').value.trim() || nameFor(entry);
      const {name} = entry;
      await S.savePrompt(entry);
      closeForm(); await load();
      note(`“${name}” 프롬프트를 저장했습니다. 어느 표지에서든 불러올 수 있습니다.`);
    });

    /* ---- 목록 ---- */
    function card(p, acts) {
      const row = make('article', 'cs-prompt'), copy = make('div'), buttons = make('div', 'cs-prompt-acts'), when = dateText(p.updatedAt || p.createdAt);
      const image = make('img');
      image.alt = ''; image.src = p.thumb || BLANK;
      buttons.append(...acts.map(([label, act]) => {
        const b = make('button', '', label);
        b.type = 'button'; b.setAttribute('aria-label', `${p.name} ${label}`);
        b.addEventListener('click', () => act(b));
        return b;
      }));
      copy.append(make('strong', '', p.name), make('small', '', [summary(p), when].filter(Boolean).join(' · ')), make('p', '', p.request || '요청 문구 없음'), buttons);
      row.append(image, copy);
      return row;
    }
    function draw() {
      $('promptList').replaceChildren(...rows.map(p => card(p, [
        ['불러오기', () => use(p)],
        ['이름 바꾸기', () => { openForm(p); $('promptName').select(); }],
        ['지우기', b => {
          if (!confirm(`“${p.name}” 프롬프트를 지울까요?`)) return;
          working(b, '…', async () => { await S.removePrompt(p.id); if (entry?.id === p.id) closeForm(); await load(); });
        }]
      ])));
    }
    async function load() {
      rows = await S.listPrompts();
      draw();
      const same = entry && !entry.id && rows.find(p => S.samePrompt(p, entry));
      if (same) {
        if ($('promptName').value === entry.name) $('promptName').value = same.name;
        Object.assign(entry, {id: same.id, name: same.name});
        return note(`이미 “${same.name}” 이름으로 저장한 프롬프트입니다. 저장을 누르면 이름과 그림만 바뀝니다.`);
      }
      if (rows.length) note(`저장한 프롬프트 ${rows.length}개 / 최대 ${S.PROMPT_COUNT}개`);
      else note('아직 저장한 프롬프트가 없습니다.' + (entry ? '' : ' 잘 나온 디자인 아래의 ‘프롬프트’를 눌러 저장해 보세요.'));
    }
    async function keepOld(p) {
      let thumb = '';
      if (p.imagePath) try {
        const {url} = await A.loadImage(await S.download(p.imagePath));
        try { thumb = await A.thumb(url); } finally { URL.revokeObjectURL(url); }
      } catch (error) { console.warn('예전 표지 그림을 읽지 못해 프롬프트만 저장합니다.', error); }
      await S.savePrompt({...p, thumb});
      await load();
    }
    const showOld = () => working($('promptOld'), '찾는 중…', async () => {
      const found = await S.listOldPrompts();
      const cards = found.map(p => {
        const node = card(p, [['불러오기', () => use(p)], ['내 프롬프트에 저장', async b => {
          if (await working(b, '저장 중…', () => keepOld(p))) { b.disabled = true; b.textContent = '저장했습니다'; }
        }]]);
        if (p.imagePath) S.fileUrl(p.imagePath).then(url => { node.querySelector('img').src = url; }).catch(() => {});
        return node;
      });
      $('promptOldList').replaceChildren(...(cards.length ? cards : [make('p', 'cs-note', '예전에 저장한 표지가 없습니다.')]));
    });

    function open() {
      rows = null; closeForm(); $('promptList').replaceChildren(); $('promptOldList').replaceChildren();
      note('불러오는 중…');
      dialog.showModal();
      load().catch(error => { console.error(error); note('저장한 프롬프트를 불러오지 못했습니다. ' + friendly(error), true); });
    }
    /* ---- 추천 프롬프트: 정적 목록이므로 계정 저장이나 AI 호출 없이 검색·선택 ---- */
    const catalog = CS.promptCatalog, recommend = $('recommendDialog'), scroll = $('recommendScroll');
    const relist = () => { showRecommendations(); scroll.scrollTop = 0; }; // 조건을 바꾸면 목록을 처음부터 보여 줍니다.
    let group = 'all', choice = null, target = 'spread', listTop = 0;
    const requestFor = p => target === 'spread' ? p.request : p.request.split('\n').filter(row => !row.startsWith(target === 'front' ? '뒷표지:' : '앞표지:')).join('\n');
    function syncTargets() {
      $('recommendTarget').replaceChildren(...['front','back','spread'].map(face => {
        const b = make('button', '', face === 'spread' ? '전체 펼침' : M.FACE_NAMES[face]); b.type = 'button'; b.value = face;
        b.classList.toggle('on', face === target); b.setAttribute('aria-pressed', String(face === target));
        b.addEventListener('click', () => { target = face; syncTargets(); if (choice) $('recommendText').textContent = requestFor(choice); else relist(); }); return b;
      }));
    }
    function showRecommendations() {
      choice = null;
      $('recommendDetail').hidden = true;
      $('recommendList').hidden = false;
      const filtered = catalog.search(group, $('recommendSearch').value);
      $('recommendCount').textContent = `추천 프롬프트 ${filtered.length}개 / 전체 ${catalog.PROMPTS.length}개`;
      [...$('recommendGroups').children].forEach(button => {
        const on = button.value === group;
        button.classList.toggle('on', on); button.setAttribute('aria-pressed', String(on));
      });
      $('recommendList').replaceChildren(...(filtered.length ? filtered.map(p => {
        const button = make('button', 'cs-recommend-card');
        button.type = 'button'; button.value = p.id;
        button.append(make('small', '', catalog.GROUPS[p.group]), make('strong', '', p.name), make('p', '', requestFor(p).split('\n')[0].replace(/^(앞표지|뒷표지): /, '')));
        button.addEventListener('click', () => {
          listTop = scroll.scrollTop; choice = p; $('recommendList').hidden = true; $('recommendDetail').hidden = false;
          $('recommendName').textContent = p.name; $('recommendMeta').textContent = [presetName(p.preset), TITLES[p.title]].filter(Boolean).join(' · ');
          $('recommendText').textContent = requestFor(p); $('recommendUse').focus({preventScroll: true}); scroll.scrollTop = 0;
        });
        return button;
      }) : [make('p', 'cs-note', '검색 조건에 맞는 프롬프트가 없습니다.')]));
    }
    $('recommendGroups').append(...Object.entries({all: '전체', ...catalog.GROUPS}).map(([key, label]) => {
      const button = make('button', '', label); button.type = 'button'; button.value = key; return button;
    }));
    $('recommendOpen').addEventListener('click', () => {
      target = app.doc.ai.target === 'spine' ? 'spread' : app.doc.ai.target; syncTargets();
      group = 'all'; $('recommendSearch').value = ''; showRecommendations(); recommend.showModal(); scroll.scrollTop = 0;
    });
    $('recommendGroups').addEventListener('click', event => {
      const button = event.target.closest('button');
      if (button) { group = button.value; relist(); }
    });
    $('recommendSearch').addEventListener('input', relist);
    $('recommendBack').addEventListener('click', () => { showRecommendations(); scroll.scrollTop = listTop; }); // 보던 자리로 돌아갑니다.
    $('recommendClose').addEventListener('click', () => recommend.close());
    $('recommendUse').addEventListener('click', () => {
      if (choice) use({...choice, quality: app.doc.ai.quality}, recommend, true);
    });
    $('promptOpen').addEventListener('click', open);
    $('promptKeep').addEventListener('click', () => {
      const now = M.normalizePrompt({...app.doc.ai, request: app.doc.ai.request.trim()}), made = madeLike(now);
      open(); openForm(now, {asset: made && A.get(made.asset)});
    });
    $('promptForm').addEventListener('submit', event => { event.preventDefault(); save(); });
    $('promptReuse').addEventListener('click', () => { if (entry) use(entry); });
    $('promptOld').addEventListener('click', showOld);
    $('promptClose').addEventListener('click', () => dialog.close());
    return {showMade(made) { open(); openForm(ofMade(made), {asset: A.get(made.asset), reuse: true}); }};
  }

  CS.prompts = {create, summary, nameFor};
})();
