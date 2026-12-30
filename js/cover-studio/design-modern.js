/* 표지 디자인 제작 — 모던 보고서 묶음. 밝은 바탕, 화면 밖으로 이어지는 큰 도형, 두세 가지 색으로 그린 원본 디자인입니다.
   좌표는 표지 폭을 1로 본 정사각 눈금(A4 높이 약 1.414)으로 쓰고, 마지막에 면 비율(0~1)로 바꿉니다. 화면(DOM)에 의존하지 않습니다. */
(() => {
  'use strict';
  const CS = window.CoverStudio = window.CoverStudio || {};
  const H = 297 / 210, INK = '#081a33', WHITE = '#ffffff';

  /* ---- 색: 사용자가 고른 세 가지 색에서 옅은 색과 짙은 색을 만듭니다. ---- */
  const tint = t => ['paper', 'main', t], dark = t => ['main', INK, t], warm = t => ['paper', 'point', t];
  const seq = (n, fn) => Array.from({length: n}, (_, i) => fn(i, n > 1 ? i / (n - 1) : 0));

  /* ---- 기본 도형 ---- */
  const flat = points => points.map(([x, y]) => [x, y / H]);
  const rect = (x, y, w, h, color, alpha = 1) => ['r', x, y / H, w, h / H, color, alpha];
  const dot = (x, y, r, color, alpha = 1) => ['c', x, y / H, r, color, alpha];
  const poly = (points, color, alpha = 1) => ['p', flat(points), color, alpha];
  const curve = path => path.map(([cmd, ...v]) => [cmd, ...v.map((n, i) => i % 2 ? n / H : n)]);
  const fill = (path, color, alpha = 1) => ['b', curve(path), color, alpha];
  const stroke = (path, color, width = .004, alpha = 1) => ['s', curve(path), color, width, alpha];
  const line = (points, color, width = .004, alpha = 1) => ['l', flat(points), color, width, alpha];
  const Q = .5522847498;
  const round = (cx, cy, r) => [['M', cx + r, cy], ['C', cx + r, cy + Q * r, cx + Q * r, cy + r, cx, cy + r], ['C', cx - Q * r, cy + r, cx - r, cy + Q * r, cx - r, cy],
    ['C', cx - r, cy - Q * r, cx - Q * r, cy - r, cx, cy - r], ['C', cx + Q * r, cy - r, cx + r, cy - Q * r, cx + r, cy], ['Z']];
  /* 꺾이는 곳을 둥글린 선. 닫으면 모서리가 둥근 면이 됩니다. */
  function bend(points, radius, closed = false) {
    const n = points.length, out = [], toward = (a, b, d) => { const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [a[0] + (b[0] - a[0]) * d / len, a[1] + (b[1] - a[1]) * d / len]; };
    points.forEach((p, i) => {
      const r = Array.isArray(radius) ? radius[i] : radius;
      if (!closed && (i === 0 || i === n - 1) || !r) { out.push([out.length ? 'L' : 'M', ...p]); return; }
      const a = toward(p, points[(i + n - 1) % n], r), b = toward(p, points[(i + 1) % n], r), c = toward(p, a, r * .45), d = toward(p, b, r * .45);
      out.push([out.length ? 'L' : 'M', ...a], ['C', ...c, ...d, ...b]);
    });
    if (closed) out.push(['Z']);
    return out;
  }
  const dots = (x, y, cols, rows, gap, r, color, alpha = 1) => seq(cols, i => seq(rows, j => dot(x + i * gap, y + j * gap, r, color, alpha))).flat();
  const hatch = (x, y, count, gap, dx, dy, color, width = .005) => seq(count, i => line([[x, y + i * gap], [x + dx, y + dy + i * gap]], color, width));
  /* 위에서 아래(또는 왼쪽에서 오른쪽)로 이어지는 색 변화. 겹쳐 칠해 띠 사이에 틈이 비치지 않습니다. */
    const fade = (x, y, w, h, from, to, across = false, n = 48) => seq(n, (i, t) => across ? rect(x + w * i / n, y, w * (1 - i / n), h, [from, to, t]) : rect(x, y + h * i / n, w, h * (1 - i / n), [from, to, t]));
  /* 정사각 칸 하나를 채우는 사분원. 모서리: 0 왼위 1 오른위 2 오른아래 3 왼아래 */
  function quarter(x, y, s, corner, color, alpha = 1) {
    const [cx, cy, sx, sy] = [[x, y, 1, 1], [x + s, y, -1, 1], [x + s, y + s, -1, -1], [x, y + s, 1, -1]][corner];
    return fill([['M', cx, cy], ['L', cx + sx * s, cy], ['C', cx + sx * s, cy + sy * s * Q, cx + sx * s * Q, cy + sy * s, cx, cy + sy * s], ['Z']], color, alpha);
  }
  /* 마주 보는 두 모서리가 둥근 잎 모양 칸 */
  const petal = (x, y, s, flip, color, alpha = 1) => fill(bend([[x, y], [x + s, y], [x + s, y + s], [x, y + s]], flip ? [s, 0, s, 0] : [0, s, 0, s], true), color, alpha);
  const hexagon = (cx, cy, r, turn = 30) => seq(6, i => { const a = (turn + i * 60) * Math.PI / 180; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; });
  const loop = points => [['M', ...points[0]], ...points.slice(1).map(p => ['L', ...p]), ['Z']];
  const hexRing = (cx, cy, r, w, color, alpha = 1) => fill([...loop(hexagon(cx, cy, r)), ...loop(hexagon(cx, cy, r - w).reverse())], color, alpha);

  /* ---- 선 아이콘: 가로세로 24칸 안에 그린 뒤 원하는 크기로 옮깁니다. ---- */
  const circle = (cx, cy, r) => round(cx, cy, r);
  const seg = (...points) => [['M', ...points[0]], ...points.slice(1).map(p => ['L', ...p])];
  const ICONS = {
    chart: [seg([3, 3], [3, 21], [21, 21]), seg([7, 21], [7, 14]), seg([12, 21], [12, 10]), seg([17, 21], [17, 6]), seg([6, 9], [11, 5], [14, 6.5], [20, 2])],
    doc: [seg([5, 2], [14, 2], [19, 7], [19, 22], [5, 22], [5, 2]), seg([14, 2], [14, 7], [19, 7]), seg([8, 11], [16, 11]), seg([8, 14.5], [16, 14.5]), seg([8, 18], [13, 18])],
    bulb: [[['M', 9, 17], ['C', 9, 14.5, 5.5, 13, 5.5, 8.8], ['C', 5.5, 5, 8.4, 2, 12, 2], ['C', 15.6, 2, 18.5, 5, 18.5, 8.8], ['C', 18.5, 13, 15, 14.5, 15, 17], ['Z']], seg([9, 19.5], [15, 19.5]), seg([10.5, 22], [13.5, 22]), seg([12, 17], [12, 10])],
    target: [circle(11, 13, 9), circle(11, 13, 5), circle(11, 13, 1.2), seg([11, 13], [20, 4]), seg([17, 4], [20, 4], [20, 7])],
    people: [circle(12, 7, 3.4), [['M', 5.5, 20], ['C', 5.5, 10.6, 18.5, 10.6, 18.5, 20], ['Z']], circle(4.2, 9.5, 2.1), circle(19.8, 9.5, 2.1), [['M', 1, 18], ['C', 1, 14.8, 2.4, 13.6, 4.6, 13.6]], [['M', 23, 18], ['C', 23, 14.8, 21.6, 13.6, 19.4, 13.6]]],
    gear: [circle(12, 12, 6.4), circle(12, 12, 2.6), ...seq(8, i => { const a = i * Math.PI / 4; return seg([12 + 6.4 * Math.cos(a), 12 + 6.4 * Math.sin(a)], [12 + 9.8 * Math.cos(a), 12 + 9.8 * Math.sin(a)]); })],
    globe: [circle(12, 12, 9.5), [['M', 12, 2.5], ['C', 6.4, 6.5, 6.4, 17.5, 12, 21.5]], [['M', 12, 2.5], ['C', 17.6, 6.5, 17.6, 17.5, 12, 21.5]], seg([2.5, 12], [21.5, 12]), seg([4, 7], [20, 7]), seg([4, 17], [20, 17])],
    leaf: [[['M', 4, 20], ['C', 1.5, 9, 9, 3, 21, 3], ['C', 21, 15, 15, 22, 4, 20], ['Z']], [['M', 2, 23], ['C', 5, 17, 9, 12.5, 15, 9]]],
    chat: [seg([3, 4], [21, 4], [21, 16.5], [11, 16.5], [6.5, 21], [6.5, 16.5], [3, 16.5], [3, 4]), seg([7, 8.5], [17, 8.5]), seg([7, 12], [14, 12])],
    house: [seg([2.5, 11.5], [12, 3], [21.5, 11.5]), seg([5, 9.5], [5, 21], [19, 21], [19, 9.5]), seg([10, 21], [10, 14.5], [14, 14.5], [14, 21])],
    lens: [circle(10, 10, 7), seg([15, 15], [21.5, 21.5]), seg([7, 11.5], [9.5, 9], [11, 10.5], [13.5, 7.5])],
    check: [circle(12, 12, 9.5), seg([7.5, 12.5], [10.8, 15.8], [16.8, 8.8])]
  };
  const icon = (name, cx, cy, size, color, width = .0036, alpha = 1) => ICONS[name].map(path =>
    stroke(path.map(([cmd, ...v]) => [cmd, ...v.map((n, i) => (n - 12) * size / 24 + (i % 2 ? cy : cx))]), color, width, alpha));
  const badge = (name, cx, cy, r, back, front) => [dot(cx, cy, r, back), ...icon(name, cx, cy, r * 1.05, front, r * .055)];

  const design = (key, name, colors, say, bg, front, back, layout, ask, reverse, also = ['report']) => ({
    key, name, colors, say, bg, front, back, group: 'modern', collection: 'modern', also,
    text: {x: .1, w: .72, y: .1, v: 'top', on: bg[0], end: .42, orgY: .93, size: .092, weight: 800, titleLine: 1.16, titleGap: -2, subFirst: true, subInk: 'main', subScale: .46, subWeight: 700, titleSubGap: .16, subGap: -1, subLine: 1.25, orgSize: .03, orgWeight: 700, ...layout},
    ask: c => `앞표지: 바탕색 ${c.paper}, 주색 ${c.main}, 포인트색 ${c.point}만 쓰는 현대적인 기업·기관 보고서 표지. ${ask} 색은 주색의 짙고 옅은 단계와 포인트색으로 제한하고, 경계는 또렷한 평면 벡터 도형으로 표현합니다. 제목을 놓을 넓은 여백은 완전히 비우고 글자는 넣지 않습니다.\n뒷표지: 같은 색과 도형으로 ${reverse} 나머지는 비웁니다.`
  });

  const BLUE = ['#ffffff', '#1f6fc2', '#f28c28'], TEAL = ['#ffffff', '#0b8574', '#f2a33a'], NAVY = ['#ffffff', '#1d4f91', '#e8562a'], SKY = ['#ffffff', '#2f86d1', '#1cb5a3'];
  const list = [];

  /* 1. 길 따라 놓인 아이콘 */
  {
    const px = .54, top = .13, r = .095, y0 = .5, step = r * 2, right = .84, left = .36;
    const half = (x, y, side) => [['M', x, y], ['C', x + side * r * 1.33, y, x + side * r * 1.33, y + step, x, y + step]];
    list.push(design('mo-road', '로드맵 · 이어지는 길', TEAL, ['지원정책\n만족도 조사', '2027', '중소기업지원센터'], ['paper', 'paper'], [
      ...fade(px, top, 1 - px, H - top - .09, dark(.35), tint(.62)),
      line([[0, y0], [px, y0]], 'main', .0045), line([[px, y0], [right, y0]], WHITE, .0045), stroke(half(right, y0, 1), WHITE, .0045),
      line([[right, y0 + step], [px, y0 + step]], WHITE, .0045), line([[px, y0 + step], [left, y0 + step]], 'main', .0045), stroke(half(left, y0 + step, -1), 'main', .0045),
      line([[left, y0 + step * 2], [px, y0 + step * 2]], 'main', .0045), line([[px, y0 + step * 2], [right, y0 + step * 2]], WHITE, .0045), stroke(half(right, y0 + step * 2, 1), WHITE, .0045),
      line([[right, y0 + step * 3], [px, y0 + step * 3]], WHITE, .0045), line([[px, y0 + step * 3], [.42, y0 + step * 3]], 'main', .0045), dot(.42, y0 + step * 3, .012, 'point'),
      line([[.70, y0], [.70, .385]], WHITE, .003), dot(.70, y0, .010, WHITE), ...icon('people', .70, .32, .105, WHITE),
      ...badge('target', right + .068, y0 + r, .052, 'point', WHITE), ...badge('doc', left - .068, y0 + step + r, .058, 'main', WHITE),
      line([[.66, y0 + step], [.66, y0 + step + .055]], WHITE, .003), dot(.66, y0 + step, .010, WHITE), ...icon('bulb', .66, y0 + step + .108, .085, WHITE),
      ...badge('chart', right + .068, y0 + step * 2 + r, .052, WHITE, 'main'), ...icon('gear', .66, y0 + step * 2 + .095, .085, WHITE)
    ], [...fade(0, 1.13, .46, H - 1.13, dark(.35), tint(.62)), line([[0, 1.24], [.46, 1.24]], WHITE, .0045), line([[.46, 1.24], [.7, 1.24]], 'main', .0045), dot(.7, 1.24, .012, 'point')],
    {x: .085, w: .41, y: .1, end: .325, size: .066, orgY: .945},
    '오른쪽 46%에 위에서 아래로 짙은 주색에서 옅은 주색으로 바뀌는 세로 색면을 두고, 왼쪽 가장자리에서 시작한 가는 선 하나가 색면을 드나들며 S자로 세 번 굽이칩니다. 굽이마다 사람·전구·과녁·문서·그래프 선 아이콘을 하나씩 놓습니다.', '왼쪽 아래에 작은 색면과 가로로 이어진 가는 선 하나만 놓고'));
  }

  /* 2. 사분원 조각 */
  {
    const s = .25, y = H - s * 3;
    list.push(design('mo-quarter', '사분원 모듈', ['#ffffff', '#2f7fd0', '#f4a340'], ['지역사회\n실태조사', '2027년', '한국지역연구원'], ['paper', 'paper'], [
      quarter(0, 0, s, 3, tint(.3)), quarter(0, 0, s * .66, 0, 'main'), petal(0, s, s, false, dark(.62)), ...dots(.045, s * 2 + .06, 5, 4, .045, .0055, tint(.45)),
      quarter(0, y, s, 2, tint(.32)), petal(s, y, s, true, dark(.62)), quarter(s * 2, y, s, 3, 'main'),
      quarter(0, y + s, s, 1, dark(.62)), rect(s, y + s, s, s, 'main'), dot(s * 1.5, y + s * 1.5, s * .27, 'paper'), petal(s * 2, y + s, s, false, tint(.42)), quarter(s * 3, y + s, s, 2, 'point'),
      petal(0, y + s * 2, s, true, 'main'), quarter(s, y + s * 2, s, 0, tint(.3)), quarter(s * 2, y + s * 2, s, 1, 'main'), petal(s * 3, y + s * 2, s, false, dark(.62)),
      ...dots(s * 3 + .045, y + .05, 5, 4, .045, .0055, tint(.45))
    ], [petal(s * 3, H - s, s, true, dark(.62)), quarter(s * 2, H - s, s, 2, tint(.35)), quarter(s * 3, H - s * 2, s, 2, 'main'), ...dots(s * 2 + .045, H - s * 2 + .05, 5, 4, .045, .0055, tint(.4))],
    {x: .34, w: .58, y: .125, align: 'right', end: .4, orgY: .455},
    '표지 폭을 네 칸으로 나눈 정사각 격자에 맞춰 사분원과 잎 모양 조각을 아래쪽 절반과 왼쪽 위 모서리에 배치합니다. 조각마다 남색, 주색, 하늘색을 번갈아 쓰고 단 한 조각만 포인트색입니다. 빈 칸 두 곳에는 작은 점무늬를 둡니다. 오른쪽 위는 비웁니다.', '오른쪽 아래에 같은 조각 서너 개만 놓고'));
  }

  /* 3. 육각 고리 */
  {
    const r = .19, w = .036, dx = r * Math.sqrt(3), at = (cx, cy, color, k = 1) => hexRing(cx, cy, r * k, w * k, color);
    list.push(design('mo-hexagon', '육각 고리', BLUE, ['기술혁신\n성과보고서', '2027', '미래기술원'], ['paper', 'paper'], [
      poly(hexagon(.99, .22, .30), tint(.09)), poly(hexagon(.10, 1.33, .30), tint(.09)),
      at(.78, .30, 'main'), at(.78 + dx / 2, .30 + r * 1.5, 'point'), at(.78 + dx / 2, .30 - r * 1.5, tint(.42)), poly(hexagon(.78, .30, .085), dark(.55)),
      at(.70, 1.06, 'point'), at(.70 + dx, 1.06, tint(.42)), at(.70 + dx / 2, 1.06 + r * 1.5, 'main'), at(.70 - dx / 2, 1.06 + r * 1.5, dark(.55)), poly(hexagon(.70 + dx, 1.06, .085), 'main'), poly(hexagon(.70 + dx / 2, 1.06 + r * 1.5, .085), 'point'),
      at(.045, .30, tint(.32), .6), poly(hexagon(.70 - dx, 1.06, .05), 'main')
    ], [poly(hexagon(.05, 1.2, .3), tint(.09)), at(.10, 1.12, 'main'), at(.10 + dx / 2, 1.12 + r * 1.5, 'point'), at(.10 - dx / 2, 1.12 + r * 1.5, dark(.55))],
    {x: .1, w: .62, y: .37, end: .60, orgY: .67},
    '벌집처럼 맞닿는 굵은 육각 고리를 오른쪽 위에 세 개, 오른쪽 아래에 네 개 놓아 일부가 재단선 밖으로 나가게 합니다. 고리는 짙은 남색, 주색, 하늘색, 포인트색으로 번갈아 칠하고 일부 가운데에 작은 육각형을 채웁니다. 가운데 왼쪽은 비웁니다.', '왼쪽 아래 모서리에 육각 고리 세 개만 놓고', ['report', 'business']));
  }

  /* 4. 꺾인 띠 */
  {
    const w = .088, band = (points, color, radius = .09) => [stroke(bend(points, radius), 'paper', w + .034), stroke(bend(points, radius), color, w)];
    list.push(design('mo-ribbon', '교차하는 띠', ['#ffffff', '#1766b5', '#f08a1d'], ['경영성과\n보고서', '2027', '한빛산업'], ['paper', 'paper'], [
      ...band([[-.1, .62], [.40, 1.12], [.02, 1.5]], 'point'), ...band([[-.1, .20], [.23, .53], [-.1, .86]], 'main'),
      ...band([[.0, 1.52], [.62, .90], [1.1, 1.38]], 'main'), ...band([[.36, 1.52], [.62, 1.26], [.90, 1.54]], tint(.45)),
      dot(.62, 1.08, .021, 'point')
    ], [...band([[1.1, .72], [.76, 1.06], [1.1, 1.40]], 'main'), ...band([[1.1, 1.02], [.66, 1.46]], 'point')],
    {x: .33, w: .59, y: .13, align: 'right', end: .36, orgY: .405},
    '폭이 일정한 굵은 띠 네 줄이 45도로 올라오고 내려가다 둥글게 꺾입니다. 띠는 왼쪽 가장자리와 아래 가장자리 밖에서 들어오며, 서로 겹치는 곳에는 바탕색 틈을 두어 위아래로 엮인 것처럼 보입니다. 주색 두 줄, 포인트색 한 줄, 옅은 주색 한 줄입니다.', '오른쪽 아래에 꺾인 띠 두 줄만 놓고', ['report', 'business']));
  }

  /* 5. 삼각 모자이크 */
  {
    const s = .2, y = .70, tri = (i, j, up, color) => { const x = i * s, t = y + j * s; return poly([[[x, t], [x + s, t], [x, t + s]], [[x + s, t], [x + s, t + s], [x, t + s]], [[x, t], [x + s, t], [x + s, t + s]], [[x, t], [x + s, t + s], [x, t + s]]][up], color); };
    list.push(design('mo-triangle', '삼각 모자이크', ['#ffffff', '#2479b8', '#f39a3c'], ['학교 교육과정\n운영 계획', '2027학년도', '푸른초등학교'], ['paper', 'paper'], [
      tri(0, 0, 3, dark(.45)), tri(0, 1, 2, 'main'), tri(0, 1, 3, tint(.55)), tri(1, 0, 3, tint(.45)), tri(1, 1, 0, dark(.45)), tri(1, 1, 1, 'main'), tri(0, 2, 0, tint(.28)),
      tri(2, 1, 2, 'point'), tri(2, 1, 3, dark(.45)), tri(2, 2, 0, 'main'), tri(1, 2, 2, tint(.45)), tri(3, 1, 1, tint(.45)), tri(3, 2, 0, 'point'), tri(3, 2, 1, dark(.45)), tri(2, 2, 1, tint(.28)),
      tri(4, 0, 1, tint(.28)), tri(4, 1, 0, 'main'), tri(4, 1, 1, tint(.55)), tri(4, 2, 2, 'main'), tri(3, 3, 2, tint(.28)), tri(4, 3, 0, 'point'),
      ...hatch(.62, .60, 5, .016, .10, -.05, tint(.55), .0035)
    ], [poly([[1, .98], [1, 1.18], [.8, 1.18]], tint(.45)), poly([[.8, 1.18], [1, 1.18], [1, 1.38]], dark(.45)), poly([[.8, 1.18], [1, 1.38], [.8, 1.38]], 'main'), poly([[.6, 1.38], [.8, 1.18], [.8, 1.38]], 'point')],
    {x: .1, w: .78, y: .11, end: .39},
    '세로 가운데 아래에 왼쪽 끝에서 오른쪽 끝까지 직각삼각형을 맞물려 이은 넓은 띠를 놓습니다. 삼각형은 짙은 남색, 주색, 하늘색, 아주 옅은 하늘색이고 세 조각만 포인트색입니다. 띠의 위아래 가장자리는 들쭉날쭉하게 비워 가볍게 보이게 합니다.', '오른쪽 아래 모서리에 삼각형 네 개만 모아 놓고', ['report', 'textbook']));
  }

  /* 6. 큰 호 */
  list.push(design('mo-arc', '크게 도는 호', ['#ffffff', '#12808f', '#f2a541'], ['지속가능경영\n보고서', '2027', '푸른에너지'], ['paper', 'paper'], [
    fill(round(.36, 1.02, .80), dark(.72)), fill(round(.30, 1.06, .80), 'main'), fill(round(.245, 1.095, .79), tint(.45)), fill(round(.19, 1.125, .775), 'point'), fill(round(.165, 1.14, .768), 'paper'),
    ...dots(.80, 1.24, 4, 3, .04, .005, tint(.5))
  ], [fill(round(1.16, 1.36, .56), dark(.72)), fill(round(1.20, 1.39, .555), 'main'), fill(round(1.24, 1.42, .55), 'point'), fill(round(1.255, 1.43, .547), 'paper')],
  {x: .1, w: .62, y: .46, end: .72, orgY: .93, size: .085},
  '표지 폭보다 큰 원의 호가 왼쪽 위에서 오른쪽 아래로 크게 돌아 나갑니다. 호는 짙은 색, 주색, 옅은 주색, 가는 포인트색 순서로 겹치며 위쪽과 오른쪽이 가장 두껍고 끝으로 갈수록 초승달처럼 가늘어집니다. 호 안쪽은 완전히 비웁니다.', '오른쪽 아래 모서리에 같은 호의 작은 일부만 놓고', ['report', 'business']));

  /* 7. 기울인 면 */
  {
    const edge = [[-.1, .14], [.70, .14], [.42, .74], [-.1, .74]];
    list.push(design('mo-slab', '기울인 면과 띠', NAVY, ['중장기\n발전계획', '2027~2031', '기획조정실'], ['paper', 'paper'], [
      fill(bend(edge, [0, .09, .11, 0], true), dark(.45)),
      stroke(bend([[1.1, .19], [.86, .19], [.535, .885], [-.1, .885]], [0, .13, .15, 0]), 'point', .10),
      stroke(bend([[1.1, .335], [.965, .335], [.655, 1.0], [-.1, 1.0]], [0, .10, .15, 0]), tint(.22), .022),
      ...hatch(.09, .245, 4, .026, .13, 0, tint(.6), .005)
    ], [stroke(bend([[-.1, 1.21], [.40, 1.21], [.58, .82], [1.1, .82]], [0, .13, .13, 0]), 'point', .06), fill(bend([[-.1, 1.27], [.47, 1.27], [.40, 1.5], [-.1, 1.5]], [0, .07, 0, 0], true), dark(.45))],
    {x: .36, w: .56, y: .72, align: 'right', end: .895, orgY: .955, size: .085, start: .70},
    '위쪽 절반에 오른쪽 변이 비스듬하고 모서리가 둥근 짙은 남색 면을 왼쪽 가장자리에 붙여 놓고, 그 변을 따라 굵은 포인트색 띠 하나가 오른쪽 위에서 들어와 비스듬히 내려온 뒤 왼쪽으로 빠져나갑니다. 띠 바깥에 아주 옅은 가는 띠를 한 줄 더 둡니다. 아래쪽은 비웁니다.', '아래쪽에 둥글게 꺾인 띠 한 줄과 작은 남색 면만 놓고', ['report', 'business']));
  }

  /* 8. 쌓은 육면체 */
  {
    const r = .098, dx = r * Math.sqrt(3), cx = i => .06 + i * dx / 2, cube = (i, y, kind = 0) => {
      const x = cx(i), a = dx / 2, h = r / 2, T = [[x, y - r], [x + a, y - h], [x, y], [x - a, y - h]], L = [[x - a, y - h], [x, y], [x, y + r], [x - a, y + h]], R = [[x, y], [x + a, y - h], [x + a, y + h], [x, y + r]];
      const lines = (face, color) => { const [p, q, , s] = face, m = face[2]; return seq(6, (k, t) => { const u = .08 + t * .84; return line([[p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u], [s[0] + (m[0] - s[0]) * u, s[1] + (m[1] - s[1]) * u]], color, .0042); }); };
      return [[poly(T, tint(.28)), poly(L, 'main'), poly(R, dark(.6))], [poly(T, warm(.35)), poly(L, 'point'), poly(R, dark(.6))], [poly(T, tint(.18)), poly(L, tint(.5)), ...lines(R, 'main')], [poly(T, 'main'), ...lines(L, dark(.4)), poly(R, tint(.4))]][kind];
    };
    const base = 1.385, row = j => base - j * r * 1.5;
    list.push(design('mo-cube', '쌓아 올린 육면체', ['#ffffff', '#2a7fd4', '#f59b32'], ['디지털 전환\n추진 전략', '2027', '정보화전략팀'], ['paper', 'paper'], [
      ...cube(10, row(4), 2), ...cube(9, row(3), 0), ...cube(11, row(3), 3), ...cube(6, row(2), 2), ...cube(8, row(2), 3), ...cube(10, row(2), 1), ...cube(3, row(1), 3), ...cube(5, row(1), 0), ...cube(7, row(1), 2), ...cube(9, row(1), 0), ...cube(11, row(1), 2),
      ...cube(0, row(0), 0), ...cube(2, row(0), 2), ...cube(4, row(0), 1), ...cube(6, row(0), 0), ...cube(8, row(0), 3), ...cube(10, row(0), 0),
      ...hatch(.80, .56, 4, .02, .09, -.052, tint(.5), .004)
    ], [...cube(1, row(1), 2), ...cube(0, row(0), 0), ...cube(2, row(0), 3), ...cube(4, row(0), 1)],
    {x: .1, w: .78, y: .11, end: .39, orgY: .455},
    '비스듬히 내려다본 같은 크기의 육면체를 오른쪽 아래에 계단처럼 쌓아 올립니다. 왼쪽은 한 단, 오른쪽으로 갈수록 높아집니다. 면은 짙은 남색, 주색, 하늘색으로 칠하고 일부 면은 가는 평행선 무늬이며 두 개만 포인트색입니다. 위쪽 절반은 비웁니다.', '왼쪽 아래에 육면체 네 개만 쌓아 놓고', ['report', 'business']));
  }

  /* 9. 비스듬한 막대 */
  {
    const slant = (x, y, w, h, color, alpha = 1) => poly([[x, y], [x + w, y], [x + w - h * .58, y + h], [x - h * .58, y + h]], color, alpha);
    list.push(design('mo-slant', '올라가는 사선 막대', ['#ffffff', '#1f9cc7', '#e86fa8'], ['신규 사업\n제안서', '2027', '모아컴퍼니'], ['paper', 'paper'], [
      slant(.94, .70, .30, .80, tint(.18)), slant(.44, 1.0, .20, .50, tint(.18)), slant(.60, .80, .15, .56, 'main'), slant(.78, .90, .12, .60, tint(.45)), slant(.93, .80, .10, .36, 'point'),
      slant(.32, 1.08, .13, .40, tint(.45)), slant(.46, 1.14, .12, .40, dark(.4)), slant(.66, 1.10, .16, .40, tint(.65)), slant(.98, 1.03, .18, .46, dark(.4)), slant(.83, 1.20, .14, .30, 'point', .9), slant(.13, 1.18, .10, .30, 'main'), slant(.23, 1.27, .08, .20, 'point'),
      slant(.50, .94, .035, .10, 'point'), slant(.83, .74, .03, .09, dark(.4))
    ], [slant(.22, 1.12, .12, .40, 'main'), slant(.36, 1.20, .08, .30, tint(.45)), slant(.08, 1.18, .10, .30, dark(.4)), slant(.46, 1.28, .05, .2, 'point')],
    {x: .1, w: .74, y: .11, end: .42, orgY: .47},
    '아래쪽 절반에 같은 기울기로 누운 평행사변형 막대 열두 개를 길이와 폭을 달리해 겹쳐 놓습니다. 오른쪽으로 갈수록 높이 올라가 성장하는 느낌을 주고, 짙은 색·주색·하늘색 사이에 포인트색 막대 서너 개를 섞습니다. 위쪽은 비웁니다.', '왼쪽 아래에 짧은 사선 막대 네 개만 놓고', ['business', 'report']));
  }

  /* 10. 겹친 마름모 */
  {
    const dia = (cx, cy, r, color, alpha) => poly([[cx, cy - r], [cx + r, cy], [cx, cy + r], [cx - r, cy]], color, alpha);
    list.push(design('mo-prism', '겹쳐 비치는 마름모', ['#ffffff', '#12a387', '#1f6f9f'], ['연구성과\n자료집', '2027', '생활과학연구소'], ['paper', 'paper'], [
      dia(.02, .02, .40, 'main', .55), dia(.36, .10, .30, 'main', .40), dia(.70, .02, .34, 'main', .62), dia(1.0, .22, .30, 'point', .38), dia(.20, .34, .26, 'main', .38), dia(.52, .32, .22, 'point', .30), dia(.80, .42, .24, 'main', .42),
      dia(.03, .52, .20, 'main', .50), dia(.36, .54, .15, 'main', .28), dia(.63, .55, .13, 'main', .22), dia(.98, .60, .16, 'main', .26), dia(.20, .68, .10, 'main', .18), dia(.80, .68, .07, 'point', .35), dia(.47, .13, .13, WHITE, .28), dia(.86, .16, .12, WHITE, .25), dia(.13, .20, .12, WHITE, .22)
    ], [dia(1.0, 1.40, .34, 'main', .55), dia(.74, 1.42, .22, 'point', .32), dia(.98, 1.08, .16, 'main', .30), dia(.52, 1.42, .11, 'main', .22)],
    {x: .28, w: .64, y: .585, align: 'right', end: .82, orgY: .94},
    '위쪽 절반에 크기가 다른 반투명 마름모를 겹쳐 놓습니다. 겹치는 곳은 색이 진해지고, 위로 갈수록 크고 진하며 아래로 갈수록 작고 옅어져 흩어집니다. 주색이 대부분이고 포인트색 마름모 서너 개를 섞습니다. 아래쪽 45%는 비웁니다.', '오른쪽 아래 모서리에 반투명 마름모 서너 개만 겹쳐 놓고', ['report', 'archive']));
  }

  /* 11. 점으로 그린 지구 */
  {
    const R = .60, cx = .86, cy = 1.05, globe = [];
    for (let lat = -84; lat <= 84; lat += 5) for (let lon = -88, step = 5 / Math.max(.2, Math.cos(lat * Math.PI / 180)); lon <= 88; lon += step) {
      const a = lat * Math.PI / 180, b = lon * Math.PI / 180, x0 = Math.cos(a) * Math.sin(b), y0 = -Math.sin(a), z = Math.cos(a) * Math.cos(b), t = -.42, x = x0 * Math.cos(t) - y0 * Math.sin(t), y = x0 * Math.sin(t) + y0 * Math.cos(t);
      const X = cx + x * R, Y = cy + y * R;
      if (z < .06 || X > 1.03 || Y > H + .02) continue;
      // 부드러운 물결 세 개를 더해 대륙처럼 이어진 덩어리를 만듭니다. 실제 지도는 아닙니다.
      const land = Math.sin(lon * .055 + lat * .035 + .6) + Math.sin(lat * .085 - lon * .021 + 1.9) + .7 * Math.sin(lon * .1 - lat * .06);
      if (land > .12) globe.push(dot(X, Y, .0034 + .0078 * z, WHITE, .95)); else globe.push(dot(X, Y, .0018 + .0018 * z, WHITE, .5));
    }
    list.push(design('mo-globe', '점으로 그린 지구', ['#ffffff', '#1a5fb4', '#ffc04d'], ['국제협력\n사업 보고서', '2027', '국제교류재단'], ['main', 'main'], [
      ...fade(0, 0, 1, H, dark(.38), 'main'), ...globe, rect(.1, .1, .11, .012, 'point')
    ], [...fade(0, 0, 1, H, dark(.38), 'main'), ...dots(.72, 1.18, 6, 4, .036, .005, WHITE, .5), rect(.1, .1, .11, .012, 'point')],
    {x: .1, w: .78, y: .105, on: 'main', end: .33, subInk: 'point', orgY: .935},
    '전체를 위가 짙고 아래가 밝은 주색으로 칠하고, 오른쪽 아래에 표지 폭보다 큰 둥근 지구를 흰 점으로만 그립니다. 가운데 점은 크고 가장자리로 갈수록 작아져 둥글게 보이며, 대륙처럼 점이 모인 곳과 작은 점만 있는 곳이 섞입니다. 왼쪽 위에는 짧은 포인트색 막대 하나만 둡니다.', '전체를 같은 주색으로 칠하고 오른쪽 아래에 작은 점무늬만 놓고', ['report', 'business', 'seminar']));
  }

  /* 12. 색 테두리와 삼각 조각 */
  list.push(design('mo-frame', '색 테두리와 삼각 조각', ['#ffffff', '#2d7fc9', '#22b3a6'], ['실태조사\n결과보고서', '2027년', '지역정책연구원'], ['paper', 'paper'], [
    ...fade(0, 0, 1, H, 'point', dark(.12)), poly([[0, 0], [.42, 0], [0, .42]], WHITE, .14), poly([[1, H], [1, .92], [.55, H]], dark(.5), .35), poly([[0, .55], [.10, .72], [0, .9]], WHITE, .12),
    rect(.07, .07, .86, H - .14, 'paper'), poly([[.02, .10], [.22, .10], [.12, .27]], dark(.45), .88), poly([[.10, .035], [.27, .035], [.185, .18]], tint(.6), .75), poly([[.165, .14], [.255, .14], [.21, .215]], 'point'), poly([[.27, .155], [.30, .155], [.285, .18]], 'main'),
    poly([[.95, 1.12], [.95, 1.24], [.85, 1.18]], tint(.35)), poly([[.98, 1.21], [.98, 1.33], [.88, 1.27]], 'main', .9), line([[.80, 1.285], [.84, 1.285], [.82, 1.25], [.80, 1.285]], 'point', .0032), poly([[.045, .94], [.045, 1.02], [.105, .98]], tint(.45)),
    ...hatch(.62, .135, 1, .02, 0, 0, 'paper', .001), ...seq(13, i => line([[.66 + i * .016, .135], [.675 + i * .016, .112]], tint(.55), .003))
  ], [...fade(0, 0, 1, H, 'point', dark(.12)), rect(.07, .07, .86, H - .14, 'paper'), poly([[.95, 1.12], [.95, 1.24], [.85, 1.18]], tint(.35)), poly([[.98, 1.21], [.98, 1.33], [.88, 1.27]], 'main', .9)],
  {x: .18, w: .66, y: .235, end: .55, orgY: .895},
  '가장자리를 따라 포인트색에서 주색으로 바뀌는 테두리를 폭 7%로 두르고 안쪽은 바탕색 판으로 비웁니다. 왼쪽 위 모서리에는 크기가 다른 삼각형 네 개가 테두리와 판에 걸쳐 겹치고, 오른쪽 아래에는 작은 삼각형 세 개가 놓입니다. 위쪽에 짧은 빗금 한 줄을 둡니다.', '같은 테두리와 오른쪽 아래 작은 삼각형 두 개만 놓고'));

  /* 13. 옅은 판과 이어진 동그라미 */
  {
    const chain = [[.80, .62, 'chart'], [.68, .72, 'people'], [.60, .855, 'lens'], [.57, 1.005, 'check']];
    list.push(design('mo-chain', '옅은 판과 아이콘 고리', ['#ffffff', '#0d7d74', '#ef8f5b'], ['사업 평가\n결과보고서', '2027년', '사회복지협의회'], ['paper', 'paper'], [
      poly([[0, .12], [.74, .12], [.74, .27], [.82, .27], [.82, 1.23], [0, 1.23]], tint(.14)), ...dots(.105, .035, 9, 4, .024, .0042, tint(.6)), ...dots(.045, 1.02, 10, 9, .026, .0042, tint(.65)),
      ...chain.flatMap(([x, y, name]) => badge(name, x, y, .062, 'main', WHITE)),
      ...chain.slice(1).flatMap(([x, y], i) => { const [a, b] = chain[i], mx = (x + a) / 2 , my = (y + b) / 2, s = .011; return [line([[mx - s, my], [mx + s, my]], 'point', .005), line([[mx, my - s], [mx, my + s]], 'point', .005)]; }),
      fill(round(1.0, 1.02, .27), tint(.32)), fill(round(1.0, 1.02, .19), 'main'), fill(round(1.0, 1.02, .105), 'paper'), fill(round(1.0, 1.02, .05), 'point'),
      ...hatch(.885, .47, 13, .017, .022, -.016, 'main', .0035), ...hatch(.92, .41, 13, .017, .022, -.016, 'point', .0035)
    ], [poly([[.18, .12], [1, .12], [1, 1.23], [.18, 1.23]], tint(.14)), ...dots(.72, 1.02, 9, 8, .026, .0042, tint(.6))],
    {x: .1, w: .60, y: .135, end: .39, orgY: .945, size: .078},
    '왼쪽에 붙은 아주 옅은 주색 판을 크게 놓고 오른쪽 위 모서리를 네모나게 따냅니다. 판 위에는 흰 선 아이콘이 든 주색 동그라미 네 개가 활처럼 이어지고 사이마다 포인트색 더하기 표시가 있습니다. 오른쪽 가장자리에는 겹친 동심원이 반쯤 잘려 보이며, 모서리에 점무늬와 짧은 빗금을 곁들입니다.', '옅은 주색 판과 점무늬만 놓고', ['report', 'medical']));
  }

  /* 14. 짙은 바탕의 선 그림 */
  {
    const column = [['chart', .79, .30, .22], ['globe', .70, .58, .17], ['gear', .90, .60, .15], ['bulb', .81, .83, .19], ['doc', .66, 1.03, .15], ['target', .88, 1.09, .18], ['people', .72, 1.27, .19]];
    list.push(design('mo-line-icons', '짙은 바탕과 선 그림', ['#ffffff', '#1a56b0', '#5cc3f2'], ['업무 추진\n계획', '2027', '경영지원본부'], ['main', 'main'], [
      rect(0, 0, 1, H, dark(.42)), rect(.56, 0, .44, H, dark(.18)), fill(round(.79, .30, .165), 'main'), fill(round(.88, 1.09, .14), 'main'),
      ...column.flatMap(([name, x, y, size], i) => icon(name, x, y, size, i % 3 === 1 ? 'point' : WHITE, .0062)),
      line([[.79, .43], [.79, .47], [.70, .47], [.70, .485]], 'point', .004), line([[.70, .68], [.70, .83], [.715, .83]], 'point', .004), line([[.81, .94], [.81, .985]], 'point', .004), line([[.72, 1.165], [.66, 1.165], [.66, 1.115]], 'point', .004), rect(.1, .1, .09, .010, 'point')
    ], [rect(0, 0, 1, H, dark(.42)), rect(0, 0, .16, H, dark(.18)), ...['chart', 'globe', 'gear', 'bulb'].flatMap((name, i) => icon(name, .08, .92 + i * .12, .072, i % 2 ? 'point' : WHITE, .0034))],
    {x: .1, w: .42, y: .11, on: 'main', end: .42, size: .072, subInk: 'point', orgY: .93},
    '전체를 짙은 남색으로 칠하고 오른쪽 44%는 조금 밝은 세로 면으로 나눕니다. 그 위에 그래프·지구·톱니바퀴·전구·문서·과녁·사람을 굵기가 같은 흰색과 포인트색 선 그림으로 크게 놓고 가는 선으로 서로 잇습니다. 왼쪽은 비웁니다.', '전체를 짙은 남색으로 칠하고 왼쪽 가장자리에 작은 선 그림 네 개만 세로로 놓고', ['report', 'business']));
  }

  /* 15. 겹친 꺾쇠 */
  {
    const chev = (x, y, s, w, color, alpha = 1) => poly([[x, y - s], [x + w, y - s], [x + w + s, y], [x + w, y + s], [x, y + s], [x + s, y]], color, alpha);
    list.push(design('mo-chevron', '앞으로 향하는 꺾쇠', ['#ffffff', '#1593d0', '#f39c12'], ['주요업무\n추진계획', '2027년', '행정지원과'], ['paper', 'paper'], [
      poly([[0, .20], [.50, .70], [0, 1.20]], tint(.10)), chev(-.30, .70, .43, .17, 'main'), chev(-.30, .70, .22, .07, dark(.55)), poly([[0, .60], [.10, .70], [0, .80]], 'point'),
      chev(.12, 1.18, .12, .05, tint(.45)), chev(.21, 1.18, .12, .05, 'point'), ...dots(.76, .10, 6, 4, .028, .0045, tint(.5))
    ], [chev(.62, 1.14, .24, .10, 'main'), chev(.62, 1.14, .12, .045, 'point'), poly([[1, .88], [.88, 1.14], [1, 1.40]], tint(.12))],
    {x: .43, w: .49, y: .40, align: 'right', end: .64, start: .36, orgY: .93, size: .078},
    '왼쪽 가장자리에서 오른쪽을 가리키는 커다란 꺾쇠를 주색으로 놓고, 그 안에 짙은 꺾쇠와 포인트색 삼각형을 차례로 겹쳐 점점 작아지게 합니다. 바깥에는 아주 옅은 삼각 면이 한 겹 더 있습니다. 왼쪽 아래에 작은 꺾쇠 두 개, 오른쪽 위 모서리에 점무늬를 둡니다. 오른쪽 가운데는 비웁니다.', '오른쪽 아래에 꺾쇠 두 개만 겹쳐 놓고', ['report', 'business']));
  }

  /* 16. 위쪽 정보 띠 */
  list.push(design('mo-infoband', '정보 그림 띠', ['#ffffff', '#3c9be0', '#ff9f45'], ['통계로 보는\n우리 지역', '2027', '통계정보과'], ['paper', 'paper'], [
    rect(0, 0, 1, .66, tint(.42)), ...[.30, .42, .36, .52, .46, .60].map((h, i) => rect(.06 + i * .155, .66 - h * .62, .105, h * .62, i === 3 ? 'point' : [dark(.5), 'main', dark(.25)][i % 3])),
    line([[.02, .47], [.112, .40], [.267, .31], [.422, .35], [.577, .235], [.732, .275], [.887, .15], [1.02, .10]], WHITE, .008), ...[[.112, .40], [.267, .31], [.422, .35], [.577, .235], [.732, .275], [.887, .15]].flatMap(([x, y]) => [dot(x, y, .019, WHITE), dot(x, y, .010, dark(.5))]),
    ...icon('people', .13, .20, .13, dark(.5), .0055), ...icon('house', .355, .15, .11, dark(.5), .0055), rect(0, .66, 1, .016, dark(.5)), rect(.1, 1.235, .30, .004, dark(.5))
  ], [rect(0, 1.16, 1, H - 1.16, tint(.42)), rect(0, 1.144, 1, .016, dark(.5)), ...[.10, .16, .13].map((h, i) => rect(.66 + i * .10, H - h, .07, h, [dark(.5), 'main', 'point'][i]))],
  {x: .1, w: .8, y: .54, end: .82, orgY: .935},
  '위쪽 47%를 옅은 주색으로 칠하고 그 위에 높이가 다른 막대 여섯 개를 바닥에 붙여 세웁니다. 하나만 포인트색입니다. 흰 꺾은선이 막대 위를 지나 오른쪽 위로 올라가고 꼭짓점마다 동그라미가 있으며, 왼쪽 위에 사람과 집 선 그림이 있습니다. 띠 아래는 굵은 선으로 마감하고 완전히 비웁니다.', '아래쪽에 옅은 띠와 작은 막대 세 개만 놓고'));

  /* 17. 둥근 막대 */
  {
    const pill = (x, y, len, w, color) => line([[x, y], [x + len * .7071, y - len * .7071]], color, w);
    list.push(design('mo-pill', '흐르는 둥근 막대', ['#ffffff', '#3a63d8', '#ff7a59'], ['청년정책\n종합 안내서', '2027', '청년지원센터'], ['paper', 'paper'], [
      pill(.62, .30, .62, .13, 'main'), pill(.50, .13, .34, .085, tint(.35)), pill(.92, .36, .30, .10, 'point'), pill(.86, .56, .30, .055, tint(.35)), pill(.60, .47, .05, .085, 'point'),
      pill(-.06, 1.34, .46, .14, dark(.45)), pill(.10, 1.44, .52, .13, 'main'), pill(-.04, 1.10, .13, .085, 'point'), pill(.42, 1.40, .34, .085, tint(.35)), pill(.52, 1.18, .05, .055, 'point')
    ], [pill(.70, 1.42, .44, .13, 'main'), pill(.92, 1.42, .30, .10, 'point'), pill(.58, 1.38, .16, .07, tint(.35))],
    {x: .1, w: .8, y: .40, end: .635, orgY: .93, orgAlign: 'right'},
    '양 끝이 둥근 굵은 막대가 45도로 나란히 흐릅니다. 오른쪽 위 모서리와 왼쪽 아래 모서리에 각각 대여섯 개씩 모여 있고 길이와 굵기가 서로 다르며 일부는 재단선 밖으로 이어집니다. 짙은 남색, 주색, 하늘색, 포인트색을 고르게 섞고 가운데는 비웁니다.', '오른쪽 아래 모서리에 둥근 막대 세 개만 놓고', ['report', 'seminar']));
  }

  /* 18. 이어지는 들판 */
  {
    const hill = (a, b, c, d, color) => fill([['M', -.02, a], ['C', .28, b, .62, c, 1.02, d], ['L', 1.02, H + .02], ['L', -.02, H + .02], ['Z']], color);
    const furrow = seq(9, (i, t) => stroke([['M', -.02, 1.19 + t * .30], ['C', .28, 1.05 + t * .26, .62, 1.25 + t * .22, 1.02, 1.09 + t * .34]], WHITE, .0028, .45));
    list.push(design('mo-field', '들판과 선 그림', ['#ffffff', '#4b9a4a', '#e9a02d'], ['귀농·귀촌\n지원 안내', '2027', '농업기술센터'], ['paper', 'paper'], [
      fill(round(.76, .80, .13), 'point'), hill(.93, .80, 1.02, .82, tint(.35)), hill(1.05, 1.12, .84, .96, 'main'), hill(1.18, 1.04, 1.24, 1.08, dark(.35)), ...furrow,
      ...icon('house', .24, .845, .16, dark(.35), .0055), ...icon('leaf', .49, .80, .11, dark(.35), .0055)
    ], [hill(1.20, 1.10, 1.28, 1.14, 'main'), hill(1.30, 1.22, 1.36, 1.24, dark(.35))],
    {x: .1, w: .78, y: .11, end: .385, orgY: .435},
    '아래쪽 45%에 완만한 들판 세 겹을 옅은 색에서 짙은 색으로 겹칩니다. 가장 앞의 들판에는 밭고랑처럼 가는 흰 곡선이 나란히 흐르고, 능선 뒤로 포인트색 둥근 해가 반쯤 보이며 능선 위에 집과 잎 선 그림을 하나씩 놓습니다. 위쪽은 비웁니다.', '아래쪽에 낮은 들판 두 겹만 놓고', ['report', 'archive']));
  }

  CS.designModern = list;
})();
