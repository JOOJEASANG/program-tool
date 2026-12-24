/* 표지 디자인 제작 — 자동 저장(이 브라우저), 내 작업과 내 프롬프트(계정), 백업 파일, 예전 표지 보관함. */
(() => {
  'use strict';
  const CS = window.CoverStudio = window.CoverStudio || {};
  const M = CS.model, A = CS.assets;
  const FORMAT = 'program-studio-cover', PRESET = 'cover-studio';
  const CLOUD_LIMIT = 30 * 1024 * 1024, CLOUD_COUNT = 8, PROMPT_COUNT = 30;

  /* ---- 이 브라우저 자동 저장 ---- */
  let opening = null;
  const wait = request => new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
  function database() {
    if (!opening) {
      const request = indexedDB.open('program-studio-cover', 1);
      request.onupgradeneeded = () => { request.result.createObjectStore('docs'); request.result.createObjectStore('assets'); };
      opening = wait(request).catch(error => { opening = null; throw error; });
    }
    return opening;
  }
  const done = tx => new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = tx.onabort = () => reject(tx.error || new Error('저장 공간을 확인해 주세요.')); });
  async function saveLocal(uid, doc) {
    const db = await database(), used = M.usedAssets(doc), tx = db.transaction(['docs', 'assets'], 'readwrite'), finished = done(tx);
    const assets = tx.objectStore('assets'), keys = assets.getAllKeys(IDBKeyRange.bound(uid + ':', uid + ':\uffff'));
    keys.onsuccess = () => {
      // 다른 창이 지웠을 수도 있으므로 저장소에 실제로 있는 파일을 기준으로 채우고 비웁니다.
      const have = new Set(keys.result.map(key => key.slice(uid.length + 1)));
      used.forEach(id => { const asset = A.get(id); if (asset && !have.has(id)) assets.put({name: asset.name, blob: asset.blob}, uid + ':' + id); });
      have.forEach(id => { if (!used.has(id)) assets.delete(uid + ':' + id); });
    };
    tx.objectStore('docs').put(JSON.stringify(doc), uid);
    await finished;
  }
  async function loadLocal(uid) {
    const db = await database(), raw = await wait(db.transaction('docs').objectStore('docs').get(uid));
    if (!raw) return null;
    const doc = M.normalizeDoc(JSON.parse(raw));
    await Promise.all([...M.usedAssets(doc)].map(async id => {
      const row = await wait(db.transaction('assets').objectStore('assets').get(uid + ':' + id));
      if (!row) return;
      try { await A.add(row.blob, {id, name: row.name}); } catch (error) { console.warn('저장된 표지 이미지를 열지 못했습니다.', id, error); }
    }));
    return doc;
  }

  /* ---- 파일 하나로 묶기 ---- */
  const base64 = blob => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
    reader.onerror = () => reject(new Error('파일을 읽지 못했습니다.'));
    reader.readAsDataURL(blob);
  });
  async function pack(doc) {
    // 만든 디자인은 표지에 쓰고 있는 것만 넣습니다. 그림은 어차피 들어가고, 프롬프트를 다시 쓸 수 있습니다.
    const used = M.usedAssets(doc, false), clean = {...doc, made: doc.made.filter(m => used.has(m.asset)), cloudId: ''}, assets = [];
    for (const id of used) {
      const asset = A.get(id);
      if (asset) assets.push({id, name: asset.name, data: await base64(asset.blob)});
    }
    return new Blob([JSON.stringify({format: FORMAT, v: 1, doc: clean, assets})], {type: 'application/json'});
  }
  async function unpack(blob) {
    let data;
    try { data = JSON.parse(await blob.text()); } catch (_) { throw new Error('표지 작업 파일이 아니거나 손상되었습니다.'); }
    if (data?.format !== FORMAT) throw new Error('표지 디자인 제작에서 저장한 파일이 아닙니다.');
    const doc = M.normalizeDoc(data.doc), used = M.usedAssets(doc, false), names = new Map();
    for (const row of Array.isArray(data.assets) ? data.assets.slice(0, 200) : []) {
      if (!M.safeId(row?.id) || !used.has(row.id) || names.has(row.id)) continue;
      try {
        const raw = atob(String(row.data || '')), bytes = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
        // 열려 있는 작업의 파일과 겹치지 않게 새 이름을 붙입니다.
        names.set(row.id, (await A.add(new Blob([bytes]), {name: row.name})).id);
      } catch (_) { /* 아래에서 빠진 파일 수로 알려 줍니다. */ }
    }
    const rename = holder => { if (holder && names.has(holder.asset)) holder.asset = names.get(holder.asset); };
    M.FACES.forEach(face => rename(doc.faces[face].art));
    doc.items.forEach(rename);
    doc.made = doc.made.filter(m => names.has(m.asset)); doc.made.forEach(rename);
    doc.cloudId = '';
    return {doc, failed: [...used].filter(id => !names.has(id)).length};
  }

  /* ---- 내 작업(계정) ---- */
  const user = () => { const u = window.auth?.currentUser; if (!u) throw new Error('로그인이 필요합니다.'); return u; };
  const services = () => { if (!window.db || !window.storage) throw new Error('저장소에 연결하지 못했습니다. 새로고침해 주세요.'); return {db: window.db, storage: window.storage}; };
  const projects = () => services().db.collection('users').doc(user().uid).collection('design_projects');
  async function list() {
    const snapshot = await projects().orderBy('updatedAt', 'desc').limit(40).get(), rows = [];
    snapshot.forEach(row => rows.push(row.data()));
    // 없어진 예전 편집기의 작업도 보관 수에 들어가므로 지울 수 있게 함께 보여 줍니다.
    return rows.map(row => ({...row, openable: row.presetId === PRESET}));
  }
  async function save(doc, {asNew = false} = {}) {
    const me = user(), {storage} = services();
    const id = !asNew && doc.cloudId ? doc.cloudId : 'cover-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    const ref = projects().doc(id), before = await ref.get();
    if (!before.exists && (await list()).length >= CLOUD_COUNT) throw new Error(`내 작업은 ${CLOUD_COUNT}개까지 보관합니다. 쓰지 않는 작업을 지운 뒤 다시 저장해 주세요.`);
    const blob = await pack(doc);
    if (blob.size > CLOUD_LIMIT) throw new Error('이미지 용량이 커서 계정에 저장할 수 없습니다(30MB까지). “백업 파일 받기”로 내 컴퓨터에 저장해 주세요.');
    const path = `design_projects/${me.uid}/${id}/r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}.design.json`;
    const file = storage.ref(path);
    await file.put(blob, {contentType: 'application/json', customMetadata: {ownerUid: me.uid, format: 'program-studio-design-project'}});
    const now = window.firebase.firestore.Timestamp.now(), old = before.exists ? before.data() : null;
    try {
      await ref.set({
        id, name: (doc.name.trim() || '제목 없는 표지').slice(0, 120), presetId: PRESET, width: doc.spec.w, height: doc.spec.h,
        storagePath: path, size: blob.size, updatedAt: now, createdAt: old?.createdAt || now
      });
    } catch (error) { file.delete().catch(() => {}); throw error; }
    if (old?.storagePath && old.storagePath !== path) storage.ref(old.storagePath).delete().catch(() => {});
    return id;
  }
  async function download(path) {
    const response = await fetch(await services().storage.ref(path).getDownloadURL());
    if (!response.ok) throw new Error('저장된 파일을 내려받지 못했습니다.');
    return response.blob();
  }
  async function open(row) {
    const result = await unpack(await download(row.storagePath));
    result.doc.cloudId = row.id;
    if (!result.doc.name) result.doc.name = row.name;
    return result;
  }
  async function remove(row) {
    await projects().doc(row.id).delete();
    services().storage.ref(row.storagePath).delete().catch(() => {});
  }

  /* ---- 내 프롬프트(계정) ---- */
  // 자리 번호가 곧 기록 이름입니다. 규칙에서 p00~p29만 받으므로 한 사람이 30개를 넘길 수 없습니다.
  const slots = Array.from({length: PROMPT_COUNT}, (_, i) => 'p' + String(i).padStart(2, '0'));
  const prompts = () => services().db.collection('users').doc(user().uid).collection('cover_prompts');
  const samePrompt = (a, b) => JSON.stringify(M.normalizePrompt(a)) === JSON.stringify(M.normalizePrompt(b));
  function normalizeRow(raw) {
    return {
      ...M.normalizePrompt(raw), id: String(raw?.id || ''), name: String(raw?.name || '').slice(0, 60) || '이름 없는 프롬프트',
      thumb: A.isThumb(raw?.thumb) ? raw.thumb : '', createdAt: raw?.createdAt || null, updatedAt: raw?.updatedAt || null
    };
  }
  async function listPrompts() {
    const snapshot = await prompts().orderBy('updatedAt', 'desc').limit(PROMPT_COUNT).get(), rows = [];
    snapshot.forEach(row => rows.push(normalizeRow(row.data())));
    return rows;
  }
  /* 같은 프롬프트가 이미 있으면 새로 늘리지 않고 이름과 그림만 고칩니다. id를 주면 그 기록을 고칩니다. */
  async function savePrompt(entry) {
    const rows = await listPrompts(), old = entry.id ? rows.find(r => r.id === entry.id) : rows.find(r => samePrompt(r, entry));
    if (entry.id && !old) throw new Error('이 프롬프트는 이미 지워졌습니다. 목록을 다시 열어 주세요.');
    const id = old ? old.id : slots.find(slot => !rows.some(r => r.id === slot));
    if (!id) throw new Error(`프롬프트는 ${PROMPT_COUNT}개까지 저장합니다. 쓰지 않는 것을 지운 뒤 다시 저장해 주세요.`);
    const ref = prompts().doc(id), now = window.firebase.firestore.Timestamp.now();
    if (!old && (await ref.get()).exists) throw new Error('저장하는 사이 목록이 바뀌었습니다. 저장을 다시 눌러 주세요.');
    await ref.set({
      id, name: (String(entry.name || '').trim() || '이름 없는 프롬프트').slice(0, 60), ...M.normalizePrompt(entry),
      thumb: A.isThumb(entry.thumb) ? entry.thumb : old?.thumb || '', updatedAt: now, createdAt: old?.createdAt || now
    });
    return id;
  }
  const removePrompt = id => prompts().doc(id).delete();

  /* ---- 예전 “표지 디자인” 보관함: 배경과 문구, 프롬프트를 새 작업으로 옮깁니다 ---- */
  async function oldRows() {
    const snapshot = await services().db.collection('users').doc(user().uid).collection('ai_design_gallery').orderBy('createdAt', 'desc').limit(60).get(), rows = [];
    snapshot.forEach(row => { const data = row.data(); if ((data.workshop || 'cover') === 'cover') rows.push(data); });
    return rows;
  }
  const listOld = async () => (await oldRows()).filter(row => row.backgroundPath);
  // 예전 편집기가 스타일 칸에 미리 채워 두던 문구의 지문. 고치지 않은 기본 문구는 지금의 ‘종류’가 대신합니다.
  const OLD_DEFAULTS = new Set([
    1997765431, 325050868, -1183521417, -1338708555, 1261197756, 1347700378, 642807818, 287241029,
    202475350, 1549076154, -566823761, 1399833089, 155097529, 1008081061, -332090908, -1160696064
  ]);
  const mark = text => [...text].reduce((h, ch) => (Math.imul(h, 31) + ch.codePointAt(0)) | 0, 7);
  const OLD_LOOKS = {
    visualMode: {editorial: '출판물 같은 편집 디자인', geometry: '도형과 패턴', infographic: '인포그래픽', photo: '사진', illustration: '일러스트', hybrid: '사진과 그래픽을 함께'},
    colorIntensity: {soft: '은은한 색', vivid: '선명한 색', premium: '짙고 고급스러운 색'},
    designMood: {trust: '신뢰감 있는 분위기', refined: '세련된 분위기', warm: '따뜻한 분위기', dynamic: '역동적인 분위기'}
  };
  function oldState(row) { try { return JSON.parse(row.stateJson || '{}') || {}; } catch (_) { return {}; } }
  function convertOldPrompt(row, old = oldState(row)) {
    const line = value => String(value || '').trim(), style = line(row.prompt || old.stylePrompt), preset = {premium: 'report', forum: 'event'}[row.presetId] || row.presetId;
    const looks = Object.entries(OLD_LOOKS).map(([key, words]) => words[old[key]]).filter(Boolean);
    if (/^#[0-9a-f]{6}$/i.test(line(old.primaryColor)) && line(old.primaryColor).toLowerCase() !== '#315c8c') looks.push('주조색 ' + line(old.primaryColor));
    return M.normalizePrompt({
      preset, quality: row.qualityMode, title: old.titleSpace,
      request: [OLD_DEFAULTS.has(mark(style)) ? '' : style, line(old.additionalPrompt), line(old.theme) && '주제: ' + line(old.theme), looks.join(', ')].filter(Boolean).join('\n')
    });
  }
  async function listOldPrompts() {
    return (await oldRows()).map(row => ({...convertOldPrompt(row), name: String(row.title || '예전 표지').slice(0, 60), imagePath: String(row.imagePath || ''), createdAt: row.createdAt}));
  }
  const fileUrl = path => services().storage.ref(path).getDownloadURL();
  function convertOld(row) {
    const old = oldState(row), doc = M.newDoc(), spread = row.coverMode === 'spread' || row.coverMode === 'frontBack';
    doc.name = String(row.title || '').slice(0, 80);
    doc.ai = {...doc.ai, ...convertOldPrompt(row, old), target: spread ? 'spread' : row.coverMode === 'back' ? 'back' : 'front'};
    doc.spec = M.normalizeSpec({
      w: row.trimWidth || old.trimW, h: row.trimHeight || old.trimH, bleed: old.bleed, safe: old.safeZone,
      spineMode: row.coverMode === 'frontBack' ? 'none' : 'manual', spine: old.spine
    });
    const geo = M.geometry(doc.spec), ink = M.color(old.textColor, '#164e6d'), safe = doc.spec.safe, wide = doc.spec.w - safe * 2;
    const text = (face, value, extra) => {
      if (!String(value || '').trim()) return;
      doc.items.push(M.normalizeItem({type: 'text', face, text: value, color: ink, x: safe, w: wide, h: 10, ...extra}));
    };
    if (row.coverMode !== 'back') text('front', old.title, {y: doc.spec.h * .2, size: 36, weight: 800});
    if (row.coverMode !== 'front') text('back', old.backText, {y: doc.spec.h * .2, size: 12, weight: 500});
    (Array.isArray(old.customFields) ? old.customFields : []).slice(0, 12).forEach((field, i) =>
      text(field?.surface === 'back' ? 'back' : 'front', field?.value, {y: doc.spec.h * .55 + i * 9, size: 14, weight: 500}));
    if (geo.faces.spine && row.coverMode === 'spread') ['spineTop', 'spineMiddle', 'spineBottom'].forEach((key, i) => {
      const w = doc.spec.h / 3 - safe, size = M.clamp(geo.spine * .5 / M.PT, 6, 24), h = size * M.PT * 1.3;
      text('spine', old[key], {w, h, x: geo.spine / 2 - w / 2, y: doc.spec.h * (i * 2 + 1) / 6 - h / 2, rot: 90, size, align: ['left', 'center', 'right'][i]});
    });
    return {doc, faces: spread ? M.FACES : [row.coverMode === 'back' ? 'back' : 'front'], scope: spread ? 'spread' : 'face'};
  }
  async function openOld(row) {
    const asset = await A.add(await download(row.backgroundPath), {name: '예전 표지 배경'}), {doc, faces, scope} = convertOld(row);
    faces.forEach(face => { doc.faces[face].art = {asset: asset.id, scope, zoom: 1, dx: 0, dy: 0}; });
    doc.made = [{asset: asset.id, target: doc.ai.target, ...M.normalizePrompt(doc.ai)}];
    return {doc, failed: 0};
  }

  CS.store = {
    saveLocal, loadLocal, pack, unpack, list, save, open, remove, listOld, openOld, convertOld, CLOUD_COUNT,
    listPrompts, savePrompt, removePrompt, samePrompt, convertOldPrompt, listOldPrompts, fileUrl, download, PROMPT_COUNT
  };
})();
