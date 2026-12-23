// 사용설명서 창. 작업 화면을 보면서 읽을 수 있도록 오른쪽에서 열리고, 설명서 내용은 처음 열 때 내려받는다.
(() => {
  'use strict';
  if (window.ProgramManualHomeModal) return;

  const VERSION = '20261223-2';
  const PROGRAMS = ['print-checker', 'ai-design-maker', 'design-bleed', 'smart-print-layout', 'pdf-editor', 'pdf-booklet', 'pdf-editor-advanced', 'pdf-suite'];
  const loading = new Map();
  let layer = null;
  let lastFocus = null;

  function node(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined && text !== null) element.textContent = String(text);
    return element;
  }

  function loadScript(src) {
    if (!loading.has(src)) {
      loading.set(src, new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = `${src}?v=${VERSION}`;
        script.onload = resolve;
        script.onerror = () => { script.remove(); loading.delete(src); reject(new Error('설명서를 내려받지 못했습니다. 잠시 뒤 다시 열어 주세요.')); };
        document.head.append(script);
      }));
    }
    return loading.get(src);
  }

  function loadStyle() {
    if (document.getElementById('programManualStyle')) return;
    const link = node('link');
    link.id = 'programManualStyle';
    link.rel = 'stylesheet';
    link.href = `/css/program-manual-home-modal.css?v=${VERSION}`;
    document.head.append(link);
  }

  async function ensureManual(id) {
    if (!PROGRAMS.includes(id)) throw new Error('이 프로그램의 설명서가 없습니다.');
    if (!window.ProgramManuals) await loadScript('/js/program-manuals/catalog.js');
    if (!window.ProgramManuals.get(id)) await loadScript(`/js/program-manuals/${id}.js`);
    return window.ProgramManuals.get(id);
  }

  function build() {
    layer = node('div', 'ps-manual-layer');
    layer.id = 'programManualLayer';
    const dialog = node('section', 'ps-manual-dialog');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', 'programManualLayerTitle');
    const head = node('header', 'ps-manual-head');
    const title = node('h2', '', '사용방법');
    title.id = 'programManualLayerTitle';
    const closeButton = node('button', 'ps-manual-close', '×');
    closeButton.type = 'button';
    closeButton.setAttribute('aria-label', '사용방법 닫기');
    closeButton.addEventListener('click', close);
    head.append(title, closeButton);
    const body = node('div', 'ps-manual-body');
    body.tabIndex = 0;
    dialog.append(head, body);
    layer.append(dialog);
    layer.addEventListener('click', event => { if (event.target === layer) close(); });
    layer.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.stopPropagation(); close(); }
      if (event.key !== 'Tab') return;
      const stops = [closeButton, body, ...body.querySelectorAll('summary')];
      const end = event.shiftKey ? stops[0] : stops.at(-1);
      if (document.activeElement === end) { event.preventDefault(); (event.shiftKey ? stops.at(-1) : stops[0]).focus(); }
    });
    document.body.append(layer);
  }

  function section(title, content) {
    const box = node('section', 'ps-manual-section');
    box.append(node('h3', '', title), content);
    return box;
  }

  function fold(question, answer) {
    const box = node('details');
    box.append(node('summary', '', question), node('p', '', answer));
    return box;
  }

  function terms(entries) {
    const list = node('dl');
    for (const [term, meaning] of entries) list.append(node('dt', '', term), node('dd', '', meaning));
    return list;
  }

  function render(manual) {
    layer.querySelector('h2').textContent = `${manual.name} 사용방법`;
    const parts = [node('p', 'ps-manual-summary', manual.summary)];
    const steps = node('ol', 'ps-manual-steps');
    for (const step of manual.quickStart) {
      const item = node('li');
      item.append(node('strong', '', step.title), node('p', '', step.text));
      steps.append(item);
    }
    parts.push(section('사용 순서', steps));
    for (const group of manual.sections) parts.push(section(group.title, terms(group.items.map(item => [item.label, item.body]))));
    if (manual.troubleshooting?.length) {
      const box = node('div', 'ps-manual-faq');
      box.append(...manual.troubleshooting.map(item => fold(item.q, item.a)));
      parts.push(section('잘 안 될 때', box));
    }
    if (manual.glossary?.length) parts.push(section('용어', terms(manual.glossary)));
    const notes = node('ul');
    notes.append(...manual.before.map(text => node('li', '', text)));
    parts.push(section('알아 두세요', notes), node('p', 'ps-manual-updated', `${manual.updated} 기준`));
    const body = layer.querySelector('.ps-manual-body');
    body.replaceChildren(...parts);
    body.scrollTop = 0;
  }

  async function open(id, trigger = document.activeElement) {
    if (!layer) build();
    loadStyle();
    lastFocus = trigger instanceof HTMLElement ? trigger : null;
    const body = layer.querySelector('.ps-manual-body');
    body.replaceChildren(node('p', 'ps-manual-loading', '설명서를 불러오고 있습니다.'));
    layer.classList.add('open');
    layer.querySelector('.ps-manual-close').focus();
    try {
      render(await ensureManual(id));
    } catch (error) {
      body.replaceChildren(node('p', 'ps-manual-error', error.message));
    }
  }

  function close() {
    if (!layer?.classList.contains('open')) return;
    layer.classList.remove('open');
    lastFocus?.focus();
  }

  window.ProgramManualHomeModal = Object.freeze({ open, close, ensureManual, version: VERSION });
})();
