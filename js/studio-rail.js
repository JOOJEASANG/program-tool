// 작업 프로그램 공통 도구 막대. 왼쪽에서 고른 도구의 설정만 패널에 보여 준다.
// 화면마다 필요한 것은 아래 SCREENS 한 곳에만 적는다. 기존 설정 칸은 그대로 두고 보이기만 바꾼다.
(() => {
  'use strict';
  const root = document.documentElement;
  const rail = document.querySelector('.ps-rail');
  if (!rail || root.dataset.studioRail) return;

  const ICONS = {
    home: 'M3.5 11 12 4l8.5 7M6 9.5V20h12V9.5M10 20v-5.5h4V20',
    file: 'M12 15.5V4.5M7.5 9 12 4.5 16.5 9M4.5 15.5v4h15v-4',
    rotate: 'M4.5 12a7.5 7.5 0 1 0 2.4-5.5M4.5 4v4.5H9',
    move: 'M12 3.5v17M3.5 12h17M9.5 6 12 3.5 14.5 6M9.5 18l2.5 2.5 2.5-2.5M6 9.5 3.5 12 6 14.5M18 9.5l2.5 2.5-2.5 2.5',
    crop: 'M7 2.5V17h14.5M2.5 7H17v14.5',
    insert: 'M5 6.5V4.5h9v2M9.5 4.5V15M7.5 15h4M14.5 12.5h6v7h-6zM17.5 14v4M15.5 16h4',
    output: 'M6.5 8.5v-5h11v5M6.5 17h-3V8.5h17V17h-3M6.5 13.5h11v7h-11z',
    grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
    paper: 'M6 3h8.5L19 7.5V21H6zM14 3v5h5',
    trim: 'M7.5 3v4.5H3M16.5 3v4.5H21M7.5 21v-4.5H3M16.5 21v-4.5H21M10 10h4v4h-4z',
    sides: 'M12 3v18M9.5 6H4v12h5.5M14.5 6H20v12h-5.5',
    number: 'M9.5 4 7.5 20M16.5 4l-2 16M4.5 9.5h16M3.5 15h16',
    list: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
    marks: 'M5 3.5h14v17H5zM8.5 7.5h7M8.5 16.5h7',
    kind: 'M12 3.5 20.5 8 12 12.5 3.5 8zM3.5 12 12 16.5 20.5 12M3.5 16 12 20.5 20.5 16',
    ruler: 'M3 16 16 3l5 5L8 21zM7 12l2 2M10.5 8.5l2 2M14 5l2 2',
    check: 'M5 3.5h14v17H5zM8.5 12.5l2.5 2.5 4.5-5.5',
    pages: 'M8 3.5h7l4 4V17H8zM15 3.5v4h4M5 7v13.5h10.5',
    book: 'M12 6.5C10 5 7.5 4.5 3.5 4.5v13.5c4 0 6.5.5 8.5 2 2-1.5 4.5-2 8.5-2V4.5c-4 0-6.5.5-8.5 2zM12 6.5V20',
    fold: 'M12 4v16M12 4 4 7v13.5l8-3.5M12 4l8 3v13.5L12 17M7 11.5h2M15 11.5h2',
    swap: 'M4 8.5h14M14.5 5 18 8.5 14.5 12M20 15.5H6M9.5 12 6 15.5 9.5 19',
    bleed: 'M3.5 3.5h17v17h-17zM7.5 7.5h9v9h-9z',
    save: 'M4.5 4.5h12l3 3v12h-15zM8 4.5v5h7v-5M8 19.5v-6h8v6',
    folder: 'M3.5 6h6l2 2.5h9V19h-17z',
    help: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17M9.7 9.5a2.4 2.4 0 1 1 3.4 2.6c-.8.4-1.1.9-1.1 1.7M12 16.6h.01',
    logout: 'M10.5 4H4.5v16h6M15 8l4 4-4 4M19 12H9.5'
  };

  // tools: [이름표, 그림, 막대 글자, 패널 제목, 한 줄 설명]. 이름표는 설정 칸의 data-ps-tool과 짝이다.
  const SCREENS = {
    'pdf-edit': {
      manual: 'pdf-editor-advanced',
      panel: '.advanced-sidebar', home: '#advancedHomeBtn',
      end: [['#advancedSessionSaveBtn', 'save', '저장'], ['#advancedSessionLoadBtn', 'folder', '불러오기'], ['#logoutBtn', 'logout', '로그아웃']],
      tools: [
        ['file', 'file', '파일', '파일', '편집할 PDF를 올립니다.'],
        ['rotate', 'rotate', '회전', '회전·정렬', '선택한 페이지의 방향과 기울기를 맞춥니다.'],
        ['move', 'move', '크기·위치', '크기·위치', '페이지 안에서 내용의 크기와 자리를 옮깁니다.'],
        ['crop', 'crop', '자르기', '자르기·지우기', '가장자리를 잘라내거나 필요 없는 부분을 덮습니다.'],
        ['insert', 'insert', '삽입', '글자·이미지 삽입', '지금 보는 페이지에 글자나 이미지를 올립니다.'],
        ['paper', 'paper', '용지·여백', '출력 용지·여백', '저장할 PDF의 용지, 재단 크기, 여백을 정합니다.'],
        ['head', 'marks', '머리말', '머리말·꼬리말', '모든 페이지에 같은 문구를 넣습니다.'],
        ['number', 'number', '쪽번호', '쪽번호', '페이지 번호의 자리와 모양을 정합니다.']
      ]
    },
    'smart-print': {
      manual: 'smart-print-layout',
      panel: '.sidebar', home: '#smartHomeBtn',
      end: [['#smartSessionSaveBtn', 'save', '저장'], ['#smartSessionLoadBtn', 'folder', '불러오기'], ['#logoutBtn', 'logout', '로그아웃']],
      tools: [
        ['file', 'file', '파일', '파일', '용지에 채울 PDF나 이미지를 올립니다.'],
        ['trim', 'trim', '완성 크기', '완성 크기', '잘라 낸 뒤의 크기와 원본 맞춤 방법을 정합니다.'],
        ['paper', 'paper', '용지', '출력 용지', '인쇄할 용지와 여백, 제품 사이 간격을 정합니다.'],
        ['sides', 'sides', '단면·양면', '단면·양면', '뒷면 인쇄와 용지 넘김 방향, 재단표시를 정합니다.'],
        ['number', 'number', '넘버링', '자동 넘버링', '배치된 인쇄물마다 이어지는 번호를 찍습니다.'],
        ['data', 'list', '명단 인쇄', '명단으로 인쇄', '엑셀 명단으로 한 사람씩 다른 인쇄물을 만듭니다.']
      ]
    },
    'bleed': {
      manual: 'design-bleed',
      panel: '.ps-panel', home: '#enhancerHomeBtn',
      end: [['#logoutBtn', 'logout', '로그아웃']],
      tools: [
        ['file', 'file', '파일', '파일', '도련이 없는 완성 파일을 올립니다.'],
        ['trim', 'trim', '완성 크기', '완성 크기', '잘라 낸 뒤의 크기를 정합니다.'],
        ['bleed', 'bleed', '도련', '도련', '잘라 낼 때를 대비한 바깥 여분을 정합니다.']
      ]
    },
    'pdf-tools': {
      manual: 'pdf-suite',
      panel: '#suiteTools', home: '#suiteHomeBtn',
      end: [['#logoutBtn', 'logout', '로그아웃']],
      tools: [
        ['all', 'grid', '모든 기능', '', ''],
        ['pages', 'pages', '페이지', '페이지', '합치고, 나누고, 순서를 바꿉니다.'],
        ['convert', 'swap', '변환', '변환', '이미지와 글자로 바꾸거나 그 반대로 합니다.'],
        ['print', 'output', '인쇄 준비', '인쇄 준비', '원고를 깨끗하게 고치고 크게 나눠 찍습니다.'],
        ['check', 'check', '검사·보안', '검사·보안', '문제를 찾고, 용량을 줄이고, 암호를 다룹니다.']
      ]
    },
    'print-checker': {
      manual: 'print-checker',
      panel: '.sidebar', home: '#checkerHomeBtn',
      end: [['#printCheckerSessionSaveBtn', 'save', '저장'], ['#printCheckerSessionLoadBtn', 'folder', '불러오기'], ['#logoutBtn', 'logout', '로그아웃']],
      tools: [
        ['kind', 'kind', '종류', '인쇄물 종류', '종류를 고르면 그에 맞는 안내선이 나옵니다.'],
        ['spec', 'ruler', '크기', '완성 크기', '잘라 낸 뒤의 크기와 여백을 정합니다. 단위는 mm입니다.'],
        ['file', 'file', '파일', '인쇄 파일', '완성한 파일을 올려 안내선과 견줍니다.']
      ]
    },
    'pdf-layout': {
      manual: () => (root.classList.contains('pdf-booklet-workflow-active') ? 'pdf-booklet' : 'pdf-editor'),
      panel: '.layout-panel', home: '#layoutHomeBtn',
      end: [['#navSessionBtn', 'save', '저장'], ['#navSessionLoadBtn', 'folder', '불러오기'], ['#navLogout', 'logout', '로그아웃']],
      tools: [
        ['file', 'file', '파일', '파일', '배치할 PDF나 이미지를 올립니다.'],
        ['nup', 'grid', '배치', '페이지 배치', '용지 한 면에 페이지를 어떻게 놓을지 정합니다.'],
        ['book', 'book', '책 크기', '책 크기', '다 만든 책 한 쪽의 크기와 원본 가장자리를 정합니다.'],
        ['paper', 'paper', '용지·여백', '출력 용지·여백', '저장할 PDF의 용지, 방향, 여백을 정합니다.'],
        ['trim', 'trim', '재단선', '재단선·도련', '완성 크기 바깥에 재단선과 도련 자리를 둡니다.'],
        ['folio', 'number', '쪽번호', '책 쪽번호', '펼쳤을 때 보이는 책 쪽마다 번호를 찍습니다.'],
        ['bind', 'fold', '제본', '제본·인쇄', '빈 쪽의 자리, 저장할 부분, 종이 밀림을 정합니다.'],
        ['mark', 'marks', '워터마크', '워터마크', '모든 쪽에 옅은 글자를 겹쳐 넣습니다.'],
        ['head', 'list', '머리말', '머리말·꼬리말', '모든 쪽의 위아래에 같은 문구를 넣습니다.'],
        ['number', 'number', '쪽번호', '쪽번호', '쪽번호의 자리와 모양을 정합니다.']
      ]
    }
  };

  const screen = SCREENS[root.dataset.suiteScreen];
  const panel = screen && document.querySelector(screen.panel);
  if (!panel) return;

  const icon = name => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;
  const buttons = new Map();
  let active = '';

  function dress(node, name, text) {
    node.innerHTML = `${icon(name)}<span>${text}</span>`;
    node.removeAttribute('title');
    node.setAttribute('aria-label', text);
    return node;
  }

  const head = document.createElement('header');
  head.className = 'ps-panel-head';
  head.innerHTML = '<h2></h2><p></p>';
  panel.prepend(head);
  panel.classList.add('ps-panel');

  const home = document.querySelector(screen.home);
  if (home) rail.append(dress(home, 'home', '홈'));
  for (const [id, name, text] of screen.tools) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.psOpen = id;
    dress(button, name, text);
    button.addEventListener('click', () => show(id));
    buttons.set(id, button);
    rail.append(button);
  }
  const space = document.createElement('i');
  space.className = 'ps-rail-space';
  rail.append(space);
  const help = document.createElement('button');
  help.type = 'button';
  help.id = 'studioHelpBtn';
  dress(help, 'help', '사용방법');
  help.addEventListener('click', openManual);
  const ends = screen.end.map(([selector, name, text]) => {
    const node = document.querySelector(selector);
    return node && dress(node, name, text);
  }).filter(Boolean);
  ends.splice(-1, 0, help); // 로그아웃 바로 앞
  rail.append(...ends);

  // 설명서는 처음 열 때 내려받는다.
  function openManual() {
    const show = () => window.ProgramManualHomeModal.open(typeof screen.manual === 'function' ? screen.manual() : screen.manual, help);
    if (window.ProgramManualHomeModal) return show();
    const script = document.createElement('script');
    script.src = '/js/program-manuals/home-modal.js?v=20261223-2';
    script.onload = show;
    script.onerror = () => script.remove();
    document.head.append(script);
  }

  // 고른 도구의 칸만 남긴다. 이름표 없는 칸은 바로 앞 칸을 따른다.
  // 칸 안에 다른 도구의 칸이 들어 있으면 그 안에서도 같은 방법으로 가른다.
  function sort(parent, first) {
    let last = first;
    let any = false;
    for (const child of parent.children) {
      if (child === head || child.classList.contains('ps-panel-foot')) continue;
      const own = child.dataset.psTool || last;
      if (parent === panel) last = own;
      let on = own === active;
      if (child.querySelector('[data-ps-tool]')) on = sort(child, own);
      child.classList.toggle('ps-off', !on);
      any = any || on;
    }
    return any;
  }

  function show(id) {
    const tool = screen.tools.find(item => item[0] === id);
    if (!tool) return;
    active = id;
    for (const [key, button] of buttons) button.setAttribute('aria-pressed', String(key === id));
    head.firstChild.textContent = tool[3];
    head.lastChild.textContent = tool[4];
    sort(panel, screen.tools[0][0]);
    panel.scrollTop = 0;
    root.dataset.studioRail = id;
    window.dispatchEvent(new CustomEvent('studio-rail-change', { detail: id }));
  }

  // 숨어 있는 칸을 보여 줘야 할 때 다른 스크립트가 부른다.
  function reveal(node) {
    const owner = node?.closest?.('[data-ps-tool]')?.dataset.psTool;
    if (owner && owner !== active) show(owner);
  }

  let waiting = 0;
  new MutationObserver(() => {
    if (waiting) return;
    waiting = requestAnimationFrame(() => { waiting = 0; sort(panel, screen.tools[0][0]); });
  }).observe(panel, { childList: true, subtree: true });

  window.StudioRail = Object.freeze({ show, reveal, get active() { return active; } });
  show(screen.tools[0][0]);
})();
