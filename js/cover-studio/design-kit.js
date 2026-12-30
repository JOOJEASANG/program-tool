/* 표지 디자인 제작 — 표지 디자인을 그리는 공통 도구(기본 도형, 선 아이콘, 디자인 틀)입니다.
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
    check: [circle(12, 12, 9.5), seg([7.5, 12.5], [10.8, 15.8], [16.8, 8.8])],
    book: [[['M', 12, 6], ['C', 9.5, 3.8, 5.5, 3.6, 2, 4.4], ['L', 2, 19], ['C', 5.5, 18.2, 9.5, 18.4, 12, 20.6], ['C', 14.5, 18.4, 18.5, 18.2, 22, 19], ['L', 22, 4.4], ['C', 18.5, 3.6, 14.5, 3.8, 12, 6], ['Z']], seg([12, 6], [12, 20.6])],
    pencil: [seg([3, 21], [4.4, 15.6], [16.6, 3.4], [20.6, 7.4], [8.4, 19.6], [3, 21]), seg([13.8, 6.2], [17.8, 10.2]), seg([4.4, 15.6], [8.4, 19.6])],
    ruler: [seg([2, 17], [17, 2], [22, 7], [7, 22], [2, 17]), seg([6, 13], [8.2, 15.2]), seg([9, 10], [12.2, 13.2]), seg([12, 7], [14.2, 9.2]), seg([15, 4], [18.2, 7.2])],
    flask: [seg([9, 2.5], [15, 2.5]), seg([10, 2.5], [10, 9], [3.5, 20], [4.8, 21.8], [19.2, 21.8], [20.5, 20], [14, 9], [14, 2.5]), seg([6.8, 15], [17.2, 15]), circle(10.5, 18.2, .9)],
    heart: [[['M', 12, 21], ['C', 5, 16, 2, 12.4, 2, 8.4], ['C', 2, 2.6, 9.4, 1.6, 12, 6.8], ['C', 14.6, 1.6, 22, 2.6, 22, 8.4], ['C', 22, 12.4, 19, 16, 12, 21], ['Z']]],
    pulse: [seg([1, 12.5], [6.5, 12.5], [9, 5], [13.5, 20], [16, 12.5], [23, 12.5])],
    shield: [[['M', 12, 2], ['C', 14.6, 4, 17.6, 4.8, 21, 5], ['C', 21, 13, 18.4, 18.8, 12, 22], ['C', 5.6, 18.8, 3, 13, 3, 5], ['C', 6.4, 4.8, 9.4, 4, 12, 2], ['Z']], seg([8, 12], [11, 15], [16.2, 9])],
    cap: [seg([1.5, 9], [12, 4], [22.5, 9], [12, 14], [1.5, 9]), [['M', 6, 11.4], ['L', 6, 16.6], ['C', 9, 19.4, 15, 19.4, 18, 16.6], ['L', 18, 11.4]], seg([22.5, 9], [22.5, 16])],
    mic: [bend([[8.5, 2], [15.5, 2], [15.5, 14], [8.5, 14]], 3.4, true), [['M', 5, 10.5], ['C', 5, 20, 19, 20, 19, 10.5]], seg([12, 17.6], [12, 22]), seg([8, 22], [16, 22])],
    calendar: [seg([3, 5], [21, 5], [21, 21], [3, 21], [3, 5]), seg([3, 10], [21, 10]), seg([8, 2.5], [8, 6.8]), seg([16, 2.5], [16, 6.8]), seg([7.5, 14], [10, 14]), seg([14, 14], [16.5, 14]), seg([7.5, 17.6], [10, 17.6])],
    pin: [[['M', 12, 22], ['C', 7, 15.6, 4.5, 12.4, 4.5, 9], ['C', 4.5, -.4, 19.5, -.4, 19.5, 9], ['C', 19.5, 12.4, 17, 15.6, 12, 22], ['Z']], circle(12, 9, 2.8)],
    brief: [bend([[2, 7], [22, 7], [22, 20.5], [2, 20.5]], 1.6, true), seg([8, 7], [8, 3.5], [16, 3.5], [16, 7]), seg([2, 13], [22, 13]), seg([12, 11.4], [12, 14.8])],
    code: [seg([7.5, 6], [2, 12], [7.5, 18]), seg([16.5, 6], [22, 12], [16.5, 18]), seg([13.8, 4], [10.2, 20])]
  };
  const icon = (name, cx, cy, size, color, width = .0036, alpha = 1) => ICONS[name].map(path =>
    stroke(path.map(([cmd, ...v]) => [cmd, ...v.map((n, i) => (n - 12) * size / 24 + (i % 2 ? cy : cx))]), color, width, alpha));
  const badge = (name, cx, cy, r, back, front) => [dot(cx, cy, r, back), ...icon(name, cx, cy, r * 1.05, front, r * .055)];

  /* ---- 여러 묶음에서 함께 쓰는 모양 ---- */
  const rad = deg => deg * Math.PI / 180;
  const turn = (points, [ox, oy], deg) => { const c = Math.cos(rad(deg)), s = Math.sin(rad(deg)); return points.map(([x, y]) => [ox + x * c - y * s, oy + x * s + y * c]); };
  /* 도형 경로 전체를 옮기고 돌립니다. */
  const place = (path, at, deg = 0) => path.map(([cmd, ...v]) => [cmd, ...turn(seq(v.length / 2, i => [v[i * 2], v[i * 2 + 1]]), at, deg).flat()]);
  const ring = (cx, cy, r, w, color, alpha = 1) => stroke(round(cx, cy, r - w / 2), color, w, alpha);
  function arcPath(cx, cy, r, from, to) {
    const n = Math.max(1, Math.ceil(Math.abs(to - from) / 45)), step = rad(to - from) / n, k = 4 / 3 * Math.tan(step / 4) * r, at = a => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
    const out = [['M', ...at(rad(from))]];
    for (let i = 0; i < n; i++) { const a = rad(from) + step * i, b = a + step, p = at(a), q = at(b); out.push(['C', p[0] - k * Math.sin(a), p[1] + k * Math.cos(a), q[0] + k * Math.sin(b), q[1] - k * Math.cos(b), ...q]); }
    return out;
  }
  const arc = (cx, cy, r, from, to, color, width, alpha = 1) => stroke(arcPath(cx, cy, r, from, to), color, width, alpha);
  const wedge = (cx, cy, r, from, to, color, alpha = 1) => fill([...arcPath(cx, cy, r, from, to), ['L', cx, cy], ['Z']], color, alpha);
  const oval = (rx, ry) => round(0, 0, 1).map(([cmd, ...v]) => [cmd, ...v.map((n, i) => n * (i % 2 ? ry : rx))]);
  const box = (x, y, w, h, r = 0) => bend([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], r, true);
  const panel = (x, y, w, h, r, color, alpha = 1) => fill(box(x, y, w, h, r), color, alpha);
  /* 점들을 지나는 매끄러운 곡선 */
  function smooth(points, closed = false) {
    const n = points.length, at = i => closed ? points[(i + n) % n] : points[Math.max(0, Math.min(n - 1, i))], out = [['M', ...points[0]]];
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
      out.push(['C', b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6, c[0] - (d[0] - b[0]) / 6, c[1] - (d[1] - b[1]) / 6, ...c]);
    }
    if (closed) out.push(['Z']);
    return out;
  }
  /* 양 끝이 뾰족한 잎. (x, y)에서 deg 방향으로 자랍니다. */
  const leaf = (x, y, length, width, deg, color, alpha = 1) => fill(place([['M', 0, 0], ['C', length * .28, -width * .68, length * .72, -width * .68, length, 0], ['C', length * .72, width * .68, length * .28, width * .68, 0, 0], ['Z']], [x, y], deg), color, alpha);
  /* 언덕처럼 아래가 채워진 물결 면 */
  const hill = (a, b, c, d, color, alpha = 1) => fill([['M', -.02, a], ['C', .28, b, .62, c, 1.02, d], ['L', 1.02, H + .02], ['L', -.02, H + .02], ['Z']], color, alpha);
  /* 해마다 같은 모양이 나오는 정해진 난수 */
  const pick = (i, j = 0) => { const v = Math.sin(i * 127.1 + j * 311.7 + 7.3) * 43758.5453; return v - Math.floor(v); };

  /* ---- 용도 ---- */
  const KIND = {
    report: '기업·기관 보고서', business: '회사 소개서·제안서', seminar: '세미나·행사 자료집', textbook: '학원 교재', subject: '과목별 교재', archive: '자료집·문집',
    academic: '대학·연구 자료', medical: '보건·간호 교재', church: '교회 인쇄물', editorial: '작품집·전시 도록'
  };
  const BOLD = new Set(['textbook', 'subject']);
  /* 디자인 하나를 정의합니다. 요청 문장은 세 색과 그림 설명을 넣어 저절로 만들어집니다. */
  const design = (group, key, name, colors, say, bg, front, back, layout, ask, reverse, also = []) => ({
    key, name, colors, say, bg, front, back, group, also,
    // 교재는 제목을 크고 굵게, 나머지 용도는 한 단계 작고 차분하게 놓습니다.
    text: {x: .1, w: .78, y: .11, v: 'top', on: bg[0], end: .385, orgY: .44, ...(BOLD.has(group) ? {size: .092, weight: 800} : {size: .084, weight: 700}), titleLine: 1.2, titleGap: -2, subFirst: true, subInk: 'main', subScale: .46, subWeight: 700, titleSubGap: .16, subGap: -1, subLine: 1.25, orgSize: .03, orgWeight: 700, ...layout},
    ask: c => `앞표지: 바탕색 ${c.paper}, 주색 ${c.main}, 포인트색 ${c.point}만 쓰는 현대적인 ${KIND[group]} 표지. ${ask} 색은 주색의 짙고 옅은 단계와 포인트색으로 제한하고, 경계는 또렷한 평면 벡터 도형으로 표현합니다. 제목을 놓을 넓은 여백은 완전히 비우고 글자는 넣지 않습니다.\n뒷표지: 같은 색과 도형으로 ${reverse} 나머지는 비웁니다.`
  });

  CS.designKit = {H, INK, WHITE, KIND, tint, dark, warm, seq, rect, dot, poly, fill, stroke, line, round, bend, dots, hatch, fade, quarter, petal, hexagon, hexRing, icon, badge,
    turn, place, ring, arcPath, arc, wedge, oval, box, panel, smooth, leaf, hill, pick, design};
})();
