// PDF 유틸리티 화면: 왼쪽에서 분류와 도구를 고르면 오른쪽에 그 도구의 작업 카드가 열린다.
// 한 번 연 도구는 그대로 두고 숨기기만 하므로, 다른 도구를 보고 와도 올린 파일과 결과가 남는다.
(() => {
  'use strict';
  const GROUPS = [['pages', '페이지'], ['convert', '변환'], ['print', '인쇄 준비'], ['check', '검사·보안']];
  const tools = window.PdfSuiteTools.list;
  const root = document.documentElement;
  const $ = id => document.getElementById(id);
  const opened = new Map();
  const last = new Map();
  let current = null;

  const icon = path => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;

  function toolButton(tool) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'suite-tool';
    button.dataset.pdfTool = tool.id;
    button.innerHTML = `${icon(tool.icon)}<span><b>${tool.name}</b><small>${tool.text}</small></span>`;
    button.addEventListener('click', () => open(tool.id));
    return button;
  }

  function open(id, { rail = true } = {}) {
    const tool = tools.find(item => item.id === id);
    if (!tool) return false;
    current = tool;
    last.set(tool.group, id);
    root.dataset.pdfTool = tool.id;
    document.querySelectorAll('[data-pdf-tool]').forEach(node => {
      if (node !== root) node.setAttribute('aria-pressed', String(node.dataset.pdfTool === tool.id));
    });
    $('suiteTitle').textContent = tool.name;
    $('suiteText').textContent = tool.text;
    if (!opened.has(id)) {
      const host = document.createElement('div');
      host.dataset.tool = id;
      $('suiteStage').append(host);
      opened.set(id, host);
      tool.mount(host);
    }
    for (const [key, host] of opened) host.hidden = key !== id;
    $('suiteOverview').hidden = true;
    if (rail && window.StudioRail?.active !== tool.group) window.StudioRail?.show(tool.group);
    remember(id);
    return true;
  }

  function overview() {
    current = null;
    delete root.dataset.pdfTool;
    $('suiteTitle').textContent = 'PDF 유틸리티';
    $('suiteText').textContent = '하고 싶은 일을 고르면 바로 시작합니다.';
    for (const host of opened.values()) host.hidden = true;
    $('suiteOverview').hidden = false;
    remember('');
  }

  function remember(id) {
    const url = new URL(location.href);
    if (id) url.searchParams.set('tool', id); else url.searchParams.delete('tool');
    history.replaceState(null, '', url);
  }

  for (const [group, title] of GROUPS) {
    const mine = tools.filter(tool => tool.group === group);
    document.querySelector(`#suiteTools [data-ps-tool="${group}"]`).append(...mine.map(toolButton));
    const card = document.createElement('section');
    card.className = 'suite-group';
    card.innerHTML = `<h2>${title}</h2>`;
    card.append(...mine.map(toolButton));
    $('suiteOverview').append(card);
  }

  // 막대에서 분류를 바꾸면 그 분류에서 마지막에 쓰던 도구를, 없으면 첫 도구를 연다.
  window.addEventListener('studio-rail-change', event => {
    const group = event.detail;
    if (group === 'all') return overview();
    if (current?.group !== group) open(last.get(group) || tools.find(tool => tool.group === group).id, { rail: false });
  });

  const asked = new URLSearchParams(location.search).get('tool');
  if (!open(asked)) overview();
  $('logoutBtn').addEventListener('click', () => window.auth?.signOut().then(() => location.replace('/')));

  window.PdfSuite = Object.freeze({ open, overview, get tool() { return current?.id || ''; } });
})();
