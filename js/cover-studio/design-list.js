/* 표지 디자인 제작 — 디자인 고르기 창에 나오는 용도, 추천 배색, 디자인 목록. 그림은 design-work.js와 design-study.js에 있습니다. */
(() => {
  'use strict';
  const CS = window.CoverStudio;
  const GROUPS = {
    report: '보고서', business: '제안·회사', seminar: '세미나·행사', textbook: '학원교재', subject: '과목별', archive: '자료집·문집',
    academic: '대학·연구', medical: '보건·간호', church: '교회·신앙', editorial: '작품집·도록'
  };
  const PALETTES = [
    ['민트', '#ffffff', '#3db199', '#111827'], ['네이비', '#f7f5f0', '#1f3354', '#d9a441'], ['테라코타', '#faf4ec', '#c4623f', '#2f3e46'],
    ['숲', '#f4f3ec', '#2f5d50', '#d8b26e'], ['먹', '#f5f4f1', '#22252b', '#c8452f'], ['하늘', '#f6f9fb', '#4c86b8', '#f0b35a'],
    ['와인', '#f8f3ef', '#7a2e3d', '#c9a27c'], ['라벤더', '#f7f5fa', '#6f63a6', '#e58f7b'],
    ['화이트 세이지', '#ffffff', '#91b1a1', '#3b6556'], ['더스티 로즈', '#ffffff', '#ce9ca3', '#85545d'],
    ['샌드 골드', '#f9f7f2', '#b5a079', '#4f4b42'], ['미드나이트', '#f3f1e9', '#22354b', '#c4a16b'],
    ['클린 메디컬', '#ffffff', '#4b9ea5', '#174d60'], ['아이보리 올리브', '#fbfaf5', '#738267', '#c2a879']
  ];
  const order = Object.keys(GROUPS);
  /* 가로로 긴 표지에서 그림을 놓는 방법. 적지 않으면 오른쪽 아래에 하나만 놓고, 양 끝에 닿는 면은 폭 전체로 늘립니다.
     이름 하나는 양 끝에 닿지 않는 도형 모두에 쓰고, 함수는 (도형, [왼쪽, 오른쪽] 범위, 기본 방법)을 받아 도형마다 정합니다. */
  const rects = ([kind], span, auto) => kind === 'r' ? auto : 'once', still = () => 'once';
  const middle = (shape, [a, b], auto) => a < .1 && b > .9 ? 'split' : auto === 'grow' ? auto : 'center', WEFT = '#081a33';
  const WIDE = {
    'rp-rhythm': 'mirror', 'rp-weave': 'repeat', 'sm-moons': 'repeat', 'ar-arches': 'repeat', 'ar-scales': () => 'repeat', 'ac-heatmap': 'mirror', 'tx-tiles': 'repeat', 'ed-paper': 'repeat',
    'ch-cross': 'pull', 'ar-folders': (shape, span, auto) => auto === 'grow' ? 'pull' : 'once', 'ar-photos': () => 'pull', 'md-pulse': (shape, [a, b], auto) => auto === 'grow' ? auto : a <= .005 && b < .8 ? 'pull' : 'once',
    'ch-glass': still, 'ac-planet': still, 'ch-dawn': rects, 'bz-bridge': ([kind, , color], span, auto) => kind === 's' && color === 'main' ? 'once' : auto,
    'tx-notebook': ([kind], [a, b], auto) => auto === 'grow' ? auto : b <= .2 ? 'left' : a < .2 && b > .85 ? 'split' : 'once',
    'rp-frame': middle, 'sm-invite': 'center', 'ac-classic': middle, 'bz-seal': 'center', 'ch-niche': 'center', 'ed-frame': 'center', 'rp-column': 'left', 'bz-facade': 'repeat', 'sm-seats': ([, , color]) => color === 'point' ? 'once' : 'repeat', 'sm-curtain': 'repeat', 'ar-drawers': 'repeat',
    'ar-cloth': (shape, [a, b], auto) => auto === 'grow' ? auto : shape[4] === WEFT ? 'repeat' : b <= .2 ? 'left' : 'grow', 'bz-thread': ([kind], span, auto) => kind === 's' ? 'pull' : auto, 'ac-lunar': rects, 'md-cross': (shape, [a, b], auto) => b < .3 ? 'left' : auto, 'md-breath': 'mirror',
    'sj-korean': ([kind], span, auto) => kind === 'r' && auto === 'once' ? 'repeat' : auto, 'sj-math': ([kind, , , w], span, auto) => kind === 'r' && w < .01 ? 'repeat' : auto
  };
  CS.designSets.forEach(d => { d.wide = WIDE[d.key]; });
  const DESIGNS = [...CS.designSets].sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group));

  CS.designList = {GROUPS, PALETTES, DESIGNS};
})();
