/* 표지 디자인 제작 — 디자인 고르기. 심플한 표지 요청을 미리 적어 두고, 제목·색·그림 소재만 바꿔 쓰게 합니다. */
(() => {
  'use strict';
  const CS = window.CoverStudio = window.CoverStudio || {};
  const M = CS.model, T = CS.text, NS = 'http://www.w3.org/2000/svg';

  const GROUPS = {color: '색면', shape: '도형', line: '선', picture: '그림 한 점', texture: '질감·사진'};
  const PALETTES = [
    ['민트', '#ffffff', '#3db199', '#111827'], ['네이비', '#f7f5f0', '#1f3354', '#d9a441'], ['테라코타', '#faf4ec', '#c4623f', '#2f3e46'],
    ['숲', '#f4f3ec', '#2f5d50', '#d8b26e'], ['먹', '#f5f4f1', '#22252b', '#c8452f'], ['하늘', '#f6f9fb', '#4c86b8', '#f0b35a'],
    ['와인', '#f8f3ef', '#7a2e3d', '#c9a27c'], ['라벤더', '#f7f5fa', '#6f63a6', '#e58f7b']
  ];

  /* 그림 소재가 든 문장에서 받침에 맞는 조사를 고릅니다. */
  const last = word => { const code = word.trim().charCodeAt(word.trim().length - 1); return code >= 0xac00 && code <= 0xd7a3 ? (code - 0xac00) % 28 : 0; };
  const eul = word => word + (last(word) ? '을' : '를');
  const span = (n, fn) => Array.from({length: n}, (_, i) => fn(i, n > 1 ? i / (n - 1) : 0));
  const wave = (y, high, turns, shift = 0) => span(25, (i, t) => [t, y + Math.sin((t * turns + shift) * Math.PI * 2) * high]);
  const under = points => [...points, [1, 1], [0, 1]];
  const arc = (cx, cy, r, from, to, k = 1.414) => span(25, (i, t) => { const a = (from + (to - from) * t) * Math.PI / 180; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r / k]; });

  /* 미리보기 그림: 위치와 크기는 면의 가로·세로 비율(0~1), 원의 반지름과 선 굵기는 면의 가로 비율입니다.
     ['r',x,y,w,h,색,진하기] 사각형 · ['c',x,y,반지름,색,진하기] 원 · ['g',…] 번지는 원 · ['p',점들,색,진하기] 면 · ['l',점들,색,굵기] 선
     문구 자리 text: x·w 문구 칸, y 기준 높이, v 기준이 위·가운데·아래 중 어디인지, on 문구 아래에 깔린 색 */
  const DESIGNS = [
    {
      key: 'mint-panel', name: '색 바탕에 흰 판', group: 'color', colors: ['#ffffff', '#3db199'], bg: ['main', 'main'],
      front: [['r', .1, .075, .8, .85, 'paper']], text: {x: .19, w: .62, y: .2, v: 'top', on: 'paper', orgY: .86},
      ask: c => `앞표지: 전체를 주색 ${c.main} 한 가지로 평평하게 칠하고, 한가운데에 가로 80%, 세로 85% 크기의 바탕색 ${c.paper} 직사각형 판을 똑바로 놓습니다. 판의 네 변 여백은 좌우가 같고 위아래가 같습니다. 판 안은 완전히 비웁니다.
뒷표지: 앞표지와 똑같은 주색 ${c.main}으로 전체를 평평하게 칠하고 비워 둡니다.`
    },
    {
      key: 'two-part', name: '위아래로 나눈 색', group: 'color', colors: ['#f7f5f0', '#1f3354'], bg: ['paper', 'main'],
      front: [['r', 0, 0, 1, .62, 'main']], text: {x: .1, w: .8, y: .54, v: 'bottom', on: 'main', orgOn: 'paper'},
      ask: c => `앞표지: 위쪽 62%는 주색 ${c.main}, 아래쪽 38%는 바탕색 ${c.paper}로 가로선 하나를 경계로 똑바로 나눕니다. 두 색면 모두 비워 둡니다.
뒷표지: 주색 ${c.main} 한 가지로 전체를 평평하게 칠합니다.`
    },
    {
      key: 'side-band', name: '왼쪽 세로 띠', group: 'color', colors: ['#faf4ec', '#c4623f'], bg: ['paper', 'main'],
      front: [['r', 0, 0, .2, 1, 'main']], text: {x: .29, w: .62, y: .13, v: 'top', on: 'paper'},
      ask: c => `앞표지: 바탕색 ${c.paper} 위에, 왼쪽 가장자리에 붙은 폭 20%의 세로 띠를 주색 ${c.main}으로 위에서 아래까지 칠합니다. 오른쪽 80%는 완전히 비웁니다.
뒷표지: 주색 ${c.main} 한 가지로 전체를 평평하게 칠합니다.`
    },
    {
      key: 'base-block', name: '아래 색 받침', group: 'color', colors: ['#f4f3ec', '#2f5d50'], bg: ['paper', 'paper'],
      front: [['r', 0, .72, 1, .28, 'main']], back: [['r', 0, .72, 1, .28, 'main']], text: {x: .1, w: .8, y: .14, v: 'top', on: 'paper', orgOn: 'main'},
      ask: c => `앞표지: 바탕색 ${c.paper} 위에, 아래쪽 28%만 주색 ${c.main}으로 평평하게 칠합니다. 경계는 똑바른 가로선이고 위쪽은 완전히 비웁니다.
뒷표지: 앞표지와 같은 높이에서 아래쪽 28%를 같은 주색으로 칠해, 펼쳤을 때 한 줄로 이어져 보이게 합니다.`
    },
    {
      key: 'solid', name: '단색에 짧은 선', group: 'color', colors: ['#f5f4f1', '#22252b', '#c8452f'], bg: ['main', 'main'],
      front: [['r', .1, .1, .14, .006, 'point']], text: {x: .1, w: .8, y: .15, v: 'top', on: 'main'},
      ask: c => `앞표지: 전체를 주색 ${c.main} 한 가지로 평평하게 칠합니다. 왼쪽 위, 가로 10%·세로 10% 지점에서 시작하는 짧고 굵은 가로선 하나만 포인트색 ${c.point}로 놓습니다. 선 길이는 표지 폭의 14%입니다. 나머지는 완전히 비웁니다.
뒷표지: 주색 ${c.main} 한 가지로 전체를 평평하게 칠합니다.`
    },
    {
      key: 'diagonal', name: '사선 분할', group: 'color', colors: ['#f6f9fb', '#4c86b8'], bg: ['paper', 'main'],
      front: [['p', [[0, 1], [0, .74], [1, .48], [1, 1]], 'main']], text: {x: .1, w: .8, y: .12, v: 'top', on: 'paper', orgOn: 'main'},
      ask: c => `앞표지: 바탕색 ${c.paper} 위에, 왼쪽 가장자리 74% 높이에서 오른쪽 가장자리 48% 높이로 올라가는 곧은 사선을 긋고 그 아래를 모두 주색 ${c.main}으로 평평하게 칠합니다. 사선 위쪽은 완전히 비웁니다.
뒷표지: 주색 ${c.main} 한 가지로 전체를 평평하게 칠합니다.`
    },
    {
      key: 'big-circle', name: '큰 원 하나', group: 'shape', colors: ['#f7f5f0', '#1f3354'], bg: ['paper', 'paper'],
      front: [['c', .72, .74, .52, 'main']], text: {x: .1, w: .8, y: .1, v: 'top', on: 'paper', orgY: .47},
      ask: c => `앞표지: 바탕색 ${c.paper} 위에 주색 ${c.main}으로 꽉 찬 큰 원 하나만 놓습니다. 원의 지름은 표지 폭보다 조금 크고, 오른쪽 아래로 치우쳐 일부가 오른쪽 가장자리 밖으로 잘립니다. 원은 표지 높이의 절반 아래에만 있고 위쪽 절반은 완전히 비웁니다.
뒷표지: 바탕색 ${c.paper}만 평평하게 칠하고 비워 둡니다.`
    },
    {
      key: 'half-sun', name: '떠오르는 반원', group: 'shape', colors: ['#faf4ec', '#c4623f', '#2f3e46'], bg: ['paper', 'paper'],
      front: [['p', arc(.5, .8, .36, 180, 360), 'main'], ['r', 0, .8, 1, .2, 'point']], back: [['r', 0, .8, 1, .2, 'point']], text: {x: .1, w: .8, y: .12, v: 'top', on: 'paper', align: 'center', orgOn: 'point'},
      ask: c => `앞표지: 바탕색 ${c.paper} 위에, 아래쪽 20%를 포인트색 ${c.point}로 평평하게 칠합니다. 그 경계선 위 한가운데에 지름이 표지 폭의 72%인 반원을 주색 ${c.main}으로 올려, 해가 떠오르는 모습처럼 보이게 합니다. 위쪽 절반은 완전히 비웁니다.
뒷표지: 아래쪽 20%만 같은 포인트색으로 칠해 앞표지와 한 줄로 이어지게 하고 나머지는 바탕색으로 비웁니다.`
    },
    {
      key: 'two-circles', name: '겹친 두 원', group: 'shape', colors: ['#f7f5fa', '#6f63a6', '#e58f7b'], bg: ['paper', 'paper'],
      front: [['c', .39, .64, .27, 'main', .88], ['c', .63, .64, .27, 'point', .82]], text: {x: .1, w: .8, y: .12, v: 'top', on: 'paper', align: 'center'},
      ask: c => `앞표지: 바탕색 ${c.paper} 위, 아래쪽 가운데(세로 64% 높이)에 크기가 같은 원 두 개를 가로로 나란히 놓아 절반쯤 겹칩니다. 왼쪽 원은 주색 ${c.main}, 오른쪽 원은 포인트색 ${c.point}이고, 겹친 부분만 두 색이 섞여 짙게 보입니다. 원 지름은 표지 폭의 절반보다 조금 큽니다. 위쪽 40%는 완전히 비웁니다.
뒷표지: 바탕색 ${c.paper}만 평평하게 칠하고 비워 둡니다.`
    },
    {
      key: 'arches', name: '겹겹 아치', group: 'shape', colors: ['#f4f3ec', '#2f5d50', '#d8b26e'], bg: ['paper', 'main'],
      front: [['p', [[.14, 1], [.14, .72], ...arc(.5, .72, .36, 180, 360), [.86, 1]], 'main'], ['p', [[.25, 1], [.25, .74], ...arc(.5, .74, .25, 180, 360), [.75, 1]], 'paper'], ['p', [[.35, 1], [.35, .76], ...arc(.5, .76, .15, 180, 360), [.65, 1]], 'point']],
      text: {x: .1, w: .8, y: .1, v: 'top', on: 'paper', align: 'center', orgY: .4},
      ask: c => `앞표지: 바탕색 ${c.paper} 위, 아래쪽 가운데에 위가 둥근 아치 세 겹을 안으로 겹쳐 놓습니다. 바깥 아치는 주색 ${c.main}, 가운데 아치는 바탕색 ${c.paper}, 안쪽 아치는 포인트색 ${c.point}입니다. 아치는 표지 아래 가장자리에서 바로 올라오고 전체 폭은 표지 폭의 72%, 높이는 표지의 절반을 넘지 않습니다. 좌우가 똑같이 대칭입니다.
뒷표지: 주색 ${c.main} 한 가지로 전체를 평평하게 칠합니다.`
    },
    {
      key: 'quarters', name: '사분원 타일', group: 'shape', colors: ['#f7f5f0', '#1f3354', '#d9a441'], bg: ['paper', 'paper'],
      front: [0, 1, 2, 3].flatMap(i => [0, 1].map(j => ['p', [[(i + (j ? 1 : 0)) / 4, .646 + (j ? 1 : 1) * .177 + j * .177], ...arc((i + (j ? 1 : 0)) / 4, .823 + j * .177, .25, j ? 180 : 270, j ? 270 : 360)], (i + j) % 3 === 1 ? 'point' : 'main'])),
      text: {x: .1, w: .8, y: .1, v: 'top', on: 'paper', orgY: .52},
      ask: c => `앞표지: 바탕색 ${c.paper} 위, 아래쪽 35%에 정사각형 칸을 가로 4개, 세로 2줄로 빈틈없이 깔고 칸마다 사분원(원을 넷으로 나눈 조각)을 하나씩 넣습니다. 조각 방향은 줄마다 다르고, 색은 주색 ${c.main}이 대부분이며 두세 개만 포인트색 ${c.point}입니다. 위쪽 65%는 완전히 비웁니다.
뒷표지: 바탕색 ${c.paper}만 평평하게 칠하고 비워 둡니다.`
    },
    {
      key: 'one-dot', name: '점 하나', group: 'shape', colors: ['#f5f4f1', '#c8452f'], bg: ['paper', 'paper'],
      front: [['c', .5, .36, .075, 'main']], text: {x: .1, w: .8, y: .54, v: 'top', on: 'paper', align: 'center'},
      ask: c => `앞표지: 바탕색 ${c.paper}로 전체를 평평하게 칠하고, 가로 가운데·세로 36% 높이에 주색 ${c.main}으로 꽉 찬 작은 원 하나만 놓습니다. 원의 지름은 표지 폭의 15%입니다. 그 밖에는 아무것도 없습니다.
뒷표지: 바탕색 ${c.paper}만 평평하게 칠하고 비워 둡니다.`
    },
    {
      key: 'steps', name: '올라가는 막대', group: 'shape', colors: ['#f6f9fb', '#1f3354', '#f0b35a'], bg: ['paper', 'main'],
      front: span(5, i => ['r', .1 + i * .165, .86 - i * .075, .14, .14 + i * .075, i === 4 ? 'point' : 'main']), text: {x: .1, w: .8, y: .1, v: 'top', on: 'paper', orgY: .4},
      ask: c => `앞표지: 바탕색 ${c.paper} 위, 아래 가장자리에서 바로 올라오는 세로 막대 다섯 개를 같은 폭, 같은 간격으로 놓습니다. 왼쪽이 가장 낮고 오른쪽으로 갈수록 일정하게 높아지며, 가장 높은 막대도 표지 높이의 45%를 넘지 않습니다. 앞의 네 개는 주색 ${c.main}, 마지막 하나만 포인트색 ${c.point}입니다. 위쪽 절반은 완전히 비웁니다.
뒷표지: 주색 ${c.main} 한 가지로 전체를 평평하게 칠합니다.`
    },
    {
      key: 'corner-squares', name: '모서리 사각형', group: 'shape', colors: ['#f8f3ef', '#7a2e3d', '#c9a27c'], bg: ['paper', 'paper'],
      front: [['r', .52, 0, .48, .34, 'main'], ['r', .34, .22, .3, .212, 'point', .92]], text: {x: .1, w: .8, y: .54, v: 'top', on: 'paper'},
      ask: c => `앞표지: 바탕색 ${c.paper} 위, 오른쪽 위 모서리에 딱 붙은 정사각형 하나를 주색 ${c.main}으로 놓습니다. 한 변은 표지 폭의 48%입니다. 그 왼쪽 아래 모서리에 조금 작은 정사각형을 포인트색 ${c.point}로 살짝 겹쳐 놓습니다. 아래쪽 절반은 완전히 비웁니다.
뒷표지: 바탕색 ${c.paper}만 평평하게 칠하고 비워 둡니다.`
    },
    {
      key: 'frame', name: '가는 테두리', group: 'line', colors: ['#f7f5f0', '#1f3354'], bg: ['paper', 'paper'],
      front: [['l', [[.08, .057], [.92, .057], [.92, .943], [.08, .943], [.08, .057]], 'main', .006]], back: [['l', [[.08, .057], [.92, .057], [.92, .943], [.08, .943], [.08, .057]], 'main', .006]],
      text: {x: .17, w: .66, y: .4, v: 'middle', on: 'paper', align: 'center', font: 'myeongjo', orgY: .87},
      ask: c => `앞표지: 바탕색 ${c.paper} 위에, 가장자리에서 표지 폭의 8%만큼 안쪽으로 들어온 가는 직사각형 테두리 선 하나를 주색 ${c.main}으로 그립니다. 선은 아주 가늘고 굵기가 똑같으며 네 모서리는 직각입니다. 테두리 안은 완전히 비웁니다.
뒷표지: 앞표지와 똑같은 테두리 선 하나만 그립니다.`
    },
    {
      key: 'fine-grid', name: '모눈과 칸 하나', group: 'line', colors: ['#f6f9fb', '#4c86b8', '#f0b35a'], bg: ['paper', 'paper'],
      front: [...span(9, i => ['l', [[i / 8, .47], [i / 8, 1]], 'main', .003]), ...span(7, i => ['l', [[0, .47 + i * .0884], [1, .47 + i * .0884]], 'main', .003]), ['r', .625, .6468, .125, .0884, 'point']],
      text: {x: .1, w: .8, y: .1, v: 'top', on: 'paper', orgY: .38},
      ask: c => `앞표지: 바탕색 ${c.paper} 위, 아래쪽 53%에만 아주 가는 주색 ${c.main} 선으로 정사각형 모눈을 그립니다. 가로 8칸이고 칸 크기는 모두 같습니다. 오른쪽 가운데쯤의 칸 하나만 포인트색 ${c.point}로 꽉 채웁니다. 위쪽 47%는 완전히 비웁니다.
뒷표지: 바탕색 ${c.paper}만 평평하게 칠하고 비워 둡니다.`
    },
    {
      key: 'contour', name: '등고선', group: 'line', colors: ['#f4f3ec', '#2f5d50'], bg: ['paper', 'main'],
      front: span(11, i => ['l', wave(.56 + i * .042, .03 + i * .002, 1.1, i * .045), 'main', .004]), text: {x: .1, w: .8, y: .1, v: 'top', on: 'paper', orgY: .42},
      ask: c => `앞표지: 바탕색 ${c.paper} 위, 아래쪽 절반에 지도의 등고선처럼 부드럽게 휘는 가는 선 열한 줄을 주색 ${c.main}으로 그립니다. 선끼리 닿지 않고 간격과 굵기가 고르며, 왼쪽 끝에서 오른쪽 끝까지 끊기지 않습니다. 위쪽 절반은 완전히 비웁니다.
뒷표지: 주색 ${c.main} 한 가지로 전체를 평평하게 칠합니다.`
    },
    {
      key: 'stripes', name: '굵어지는 가로줄', group: 'line', colors: ['#f5f4f1', '#22252b'], bg: ['paper', 'paper'],
      front: span(8, i => ['r', 0, .5 + i * .063, 1, .004 + i * .0065, 'main']), text: {x: .1, w: .8, y: .1, v: 'top', on: 'paper', orgY: .4},
      ask: c => `앞표지: 바탕색 ${c.paper} 위, 아래쪽 절반에 주색 ${c.main} 가로줄 여덟 개를 왼쪽 끝에서 오른쪽 끝까지 똑바로 긋습니다. 맨 위 줄은 아주 가늘고 아래로 갈수록 일정하게 굵어집니다. 위쪽 절반은 완전히 비웁니다.
뒷표지: 바탕색 ${c.paper}만 평평하게 칠하고 비워 둡니다.`
    },
    {
      key: 'rays', name: '부챗살 선', group: 'line', colors: ['#f7f5f0', '#1f3354', '#d9a441'], bg: ['main', 'main'],
      front: span(13, (i, t) => { const a = (182 + t * 86) * Math.PI / 180; return ['l', [[1, 1], [1 + Math.cos(a) * 1.05, 1 + Math.sin(a) * 1.05 / 1.414]], 'point', .004]; }), text: {x: .1, w: .7, y: .1, v: 'top', on: 'main', orgY: .32, orgX: .1},
      ask: c => `앞표지: 전체를 주색 ${c.main}으로 평평하게 칠합니다. 오른쪽 아래 모서리의 한 점에서 가는 직선 열세 개가 부챗살처럼 일정한 각도로 왼쪽과 위쪽으로 퍼져 나갑니다. 선은 포인트색 ${c.point}이고 길이가 모두 같아 끝이 둥근 호를 이룹니다. 표지 위쪽 30%는 완전히 비웁니다.
뒷표지: 주색 ${c.main} 한 가지로 전체를 평평하게 칠합니다.`
    },
    {
      key: 'dot-fade', name: '작아지는 점', group: 'line', colors: ['#f7f5fa', '#6f63a6'], bg: ['paper', 'main'],
      front: span(8, j => span(9, i => ['c', .1 + i * .1, .97 - j * .0707, .036 - j * .0042, 'main'])).flat(), text: {x: .1, w: .8, y: .1, v: 'top', on: 'paper', orgY: .38},
      ask: c => `앞표지: 바탕색 ${c.paper} 위, 아래쪽 55%에 주색 ${c.main} 동그란 점을 가로 9개, 세로 8줄로 가지런히 놓습니다. 맨 아래 줄 점이 가장 크고 위로 한 줄씩 올라갈수록 일정하게 작아져 자연스럽게 사라집니다. 위쪽은 완전히 비웁니다.
뒷표지: 주색 ${c.main} 한 가지로 전체를 평평하게 칠합니다.`
    },
    {
      key: 'one-line', name: '한 줄로 그린 그림', group: 'picture', colors: ['#faf4ec', '#2f3e46'], subject: '나뭇가지 하나', bg: ['paper', 'paper'],
      front: [['l', [[.3, .93], [.36, .82], [.45, .72], [.52, .6], [.6, .5]], 'main', .007], ...[[.36, .82, -1], [.42, .755, 1], [.47, .69, -1], [.52, .6, 1], [.56, .55, -1]].map(([x, y, d]) => ['l', [[x, y], ...span(13, (i, t) => [x + d * (.17 * Math.sin(t * Math.PI / 2)) + d * .03 * Math.sin(t * Math.PI * 2), y - .075 * (1 - Math.cos(t * Math.PI)) / 1]), [x, y]], 'main', .005])],
      text: {x: .1, w: .8, y: .1, v: 'top', on: 'paper', font: 'myeongjo', orgY: .92, orgX: .1},
      ask: c => `앞표지: 바탕색 ${c.paper} 위, 아래쪽 절반 가운데에 ${eul(c.subject)} 주색 ${c.main}의 가는 펜 선으로만 단순하게 그립니다. 선 굵기는 고르고 칠과 명암은 없으며, 꼭 필요한 선만 남깁니다. 그림은 표지 폭의 절반 크기이고 위쪽 절반은 완전히 비웁니다.
뒷표지: 바탕색 ${c.paper}만 평평하게 칠하고 비워 둡니다.`
    },
    {
      key: 'ridges', name: '겹친 풍경', group: 'picture', colors: ['#f6f9fb', '#35648c'], subject: '산 능선', bg: ['paper', 'paper'],
      front: [['p', under(wave(.62, .035, 1.2, .1)), 'main', .28], ['p', under(wave(.71, .04, 1, .45)), 'main', .5], ['p', under(wave(.81, .035, 1.4, .8)), 'main', 1]], back: [['p', under(wave(.62, .035, 1.2, .9)), 'main', .28], ['p', under(wave(.71, .04, 1, .45)), 'main', .5], ['p', under(wave(.81, .035, 1.4, .4)), 'main', 1]],
      text: {x: .1, w: .8, y: .12, v: 'top', on: 'paper', orgOn: 'main'},
      ask: c => `앞표지: 바탕색 ${c.paper}의 빈 하늘 아래, 표지 아래쪽 40%에 ${eul(c.subject)} 세 겹의 평평한 색면으로만 단순하게 표현합니다. 색은 모두 주색 ${c.main} 계열이고 먼 것은 옅게, 가까운 것은 짙게 칠합니다. 나무, 구름, 해, 새 같은 다른 것은 넣지 않습니다. 위쪽 60%는 완전히 비웁니다.
뒷표지: 같은 풍경이 같은 높이로 이어지게 그립니다.`
    },
    {
      key: 'cut-paper', name: '오려 붙인 모양', group: 'picture', colors: ['#f4f3ec', '#2f5d50', '#d8b26e'], subject: '커다란 잎 한 장', bg: ['paper', 'main'],
      front: [['p', [...span(21, (i, t) => [.24 + .56 * t - .2 * Math.sin(t * Math.PI), .93 - .44 * t - .1 * Math.sin(t * Math.PI)]), ...span(21, (i, t) => [.8 - .56 * t + .2 * Math.sin(t * Math.PI), .49 + .44 * t + .1 * Math.sin(t * Math.PI)])], 'main'], ['l', [[.24, .93], [.72, .553]], 'paper', .008]],
      text: {x: .1, w: .8, y: .1, v: 'top', on: 'paper', orgY: .4},
      ask: c => `앞표지: 바탕색 ${c.paper} 위, 아래쪽 절반에 ${eul(c.subject)} 색종이를 가위로 오려 붙인 것처럼 단순한 덩어리로 크게 놓습니다. 색은 주색 ${c.main}이 대부분이고 작은 부분 하나에만 포인트색 ${c.point}를 씁니다. 안쪽 무늬와 명암은 없고 윤곽만 또렷합니다. 위쪽 45%는 완전히 비웁니다.
뒷표지: 주색 ${c.main} 한 가지로 전체를 평평하게 칠합니다.`
    },
    {
      key: 'paper-layers', name: '겹친 종이', group: 'texture', colors: ['#f6f9fb', '#4c86b8'], bg: ['paper', 'paper'],
      front: [['p', under(wave(.58, .05, .8, .15)), 'main', .22], ['p', under(wave(.68, .05, .8, .35)), 'main', .45], ['p', under(wave(.78, .045, .8, .55)), 'main', .7], ['p', under(wave(.88, .035, .8, .75)), 'main', 1]], text: {x: .1, w: .8, y: .12, v: 'top', on: 'paper', orgY: .44},
      ask: c => `앞표지: 바탕색 ${c.paper} 종이 위, 아래쪽 45%에 물결 모양으로 자른 종이 네 장을 차례로 겹쳐 놓은 모습입니다. 색은 주색 ${c.main} 계열로 위쪽 종이는 옅고 아래로 갈수록 짙습니다. 종이 사이에는 아주 얇고 부드러운 그림자만 있습니다. 위쪽 절반은 완전히 비웁니다.
뒷표지: 바탕색 ${c.paper} 종이만 비워 둡니다.`
    },
    {
      key: 'linen', name: '천 질감 단색', group: 'texture', colors: ['#f4ead8', '#7a2e3d'], bg: ['main', 'main'],
      front: [...span(34, i => ['l', [[0, i / 33], [1, i / 33]], 'paper', .001]), ...span(24, i => ['l', [[i / 23, 0], [i / 23, 1]], 'paper', .001]), ['r', .2, .235, .6, .26, 'paper']], back: [...span(34, i => ['l', [[0, i / 33], [1, i / 33]], 'paper', .001]), ...span(24, i => ['l', [[i / 23, 0], [i / 23, 1]], 'paper', .001])],
      text: {x: .25, w: .5, y: .365, v: 'middle', on: 'paper', orgOn: 'main', align: 'center', font: 'myeongjo', size: .05},
      ask: c => `앞표지: 전체가 주색 ${c.main}의 고운 천(북클로스)으로 싸인 양장본 표지입니다. 올이 고르고 촘촘하게 보이되 얼룩과 주름은 없습니다. 위쪽 가운데(세로 23~50% 높이)에 가로 60% 크기의 바탕색 ${c.paper} 종이 이름표 하나만 똑바로 붙어 있고, 이름표 안은 비어 있습니다.
뒷표지: 같은 주색 천 질감만 있고 비어 있습니다.`
    },
    {
      key: 'soft-blend', name: '은은한 색 번짐', group: 'texture', colors: ['#fbf3ec', '#e08a76', '#6f63a6'], bg: ['paper', 'paper'],
      front: [['g', .3, .9, .75, 'main', .85], ['g', .9, .72, .6, 'point', .6]], back: [['g', .7, .95, .7, 'main', .35]], text: {x: .1, w: .8, y: .12, v: 'top', on: 'paper', orgY: .92, orgX: .1},
      ask: c => `앞표지: 바탕색 ${c.paper}에서 시작해 아래로 갈수록 주색 ${c.main}과 포인트색 ${c.point}가 안개처럼 부드럽게 번지는 그러데이션입니다. 경계선, 도형, 반짝임이 전혀 없고 고운 종이 입자만 아주 약하게 느껴집니다. 위쪽 절반은 바탕색에 가깝게 비워 둡니다.
뒷표지: 같은 색 번짐을 훨씬 옅게 넣습니다.`
    },
    {
      key: 'photo-window', name: '사진 한 칸', group: 'texture', colors: ['#f5f4f1', '#22252b'], subject: '안개 낀 호수', bg: ['paper', 'main'],
      front: [['r', .1, .4, .8, .5, 'main', .22], ['p', [[.1, .72], [.3, .62], [.48, .7], [.66, .6], [.9, .7], [.9, .9], [.1, .9]], 'main', .4], ['r', .1, .78, .8, .12, 'main', .3]], text: {x: .1, w: .8, y: .1, v: 'top', on: 'paper', orgY: .34},
      ask: c => `앞표지: 바탕색 ${c.paper} 위, 아래쪽에 직사각형 사진 한 장만 놓습니다. 사진은 좌우 여백이 10%씩이고 세로 40~90% 높이를 차지하며 모서리는 직각입니다. 사진 내용은 ${c.subject}이고, 색이 차분하고 대비가 낮은 고요한 실제 사진입니다. 사진 위쪽은 바탕색으로 완전히 비웁니다.
뒷표지: 주색 ${c.main} 한 가지로 전체를 평평하게 칠합니다.`
    },
    {
      key: 'hanji-ink', name: '한지와 먹', group: 'texture', colors: ['#f3ecdd', '#2a2926', '#b83a2a'], bg: ['paper', 'paper'],
      front: [['l', arc(.5, .68, .25, -60, 262), 'main', .045], ['c', .8, .86, .025, 'point']], text: {x: .12, w: .76, y: .12, v: 'top', on: 'paper', align: 'center', font: 'batang', weight: 700, orgY: .92},
      ask: c => `앞표지: 닥나무 섬유가 은은하게 비치는 바탕색 ${c.paper} 한지 위, 아래쪽 가운데에 굵은 붓으로 한 번에 그은 먹빛 동그라미 하나를 주색 ${c.main}으로 놓습니다. 끝이 조금 덜 이어지고 붓 자국이 살아 있습니다. 오른쪽 아래에 포인트색 ${c.point}의 작은 점 하나를 찍습니다. 글자나 도장 글씨는 없습니다. 위쪽 절반은 완전히 비웁니다.
뒷표지: 같은 한지 질감만 비워 둡니다.`
    }
  ];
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
    const dialog = $('designDialog'), SAMPLE = {title: '책 제목', sub: '부제목', org: '기관 이름'};
    let group = 'all', design = null, pick = null, edited = false, exact = false;
    const wordOf = role => app.doc.items.find(i => i.role === role)?.text || '';
    const ownText = () => app.doc.items.some(i => i.type === 'text' && !i.role && !i.hidden && i.face === 'front');
    const words = () => $('designWords').checked ? {title: $('designName').value, sub: $('designSub').value, org: $('designOrg').value} : {title: '', sub: '', org: ''};

    function drawList() {
      [...$('designGroups').children].forEach(b => { const on = b.value === group; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
      const spec = M.normalizeSpec({w: 210, h: 297, spineMode: 'none'});
      $('designList').replaceChildren(...DESIGNS.filter(d => group === 'all' || d.group === group).map(d => {
        const b = make('button', 'cs-design'), now = app.doc.design?.key === d.key;
        b.type = 'button'; b.value = d.key; b.setAttribute('aria-label', d.name + (now ? ' (지금 쓰는 디자인)' : ' 고르기')); b.classList.toggle('on', now);
        b.append(preview(d, SAMPLE, spec, {}, {spread: false}), make('span', '', d.name));
        b.addEventListener('click', () => choose(d, now ? app.doc.design : {}));
        return b;
      }));
    }
    function step(two) { $('designPick').hidden = two; $('designEdit').hidden = !two; dialog.scrollTop = 0; }
    function choose(next, raw) {
      design = next; pick = colorsOf(design, raw); edited = false;
      if (raw.key && app.doc.ai.request.trim() && app.doc.ai.request.trim() !== requestOf(design, pick).trim()) edited = true;
      $('designEditTitle').textContent = design.name;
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
      const w = words(), shown = $('designWords').checked && !w.title.trim() ? {...w, title: '책 제목'} : w, {spec} = app.doc, spine = M.spineWidth(spec);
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
