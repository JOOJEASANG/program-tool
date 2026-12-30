/* 표지 디자인 제작 — 여백이 넓고 색을 아껴 쓴 차분한 디자인 묶음(보고서·제안·행사·자료집·대학·보건·교회·작품집). 모두 직접 그린 원본 벡터 디자인입니다. */
(() => {
  'use strict';
  const CS = window.CoverStudio;
  const {H, WHITE, tint, dark, warm, seq, rect, dot, poly, fill, stroke, line, round, bend, fade, turn, place, ring, arcPath, arc, wedge, oval, box, panel, smooth, leaf, pick, design} = CS.designKit;
  const list = [], add = (...args) => list.push(design(...args));
  /* 두 색 사이를 촘촘히 이어 부드러운 빛을 만드는 동심원 */
  const glow = (x, y, r, from, to, n = 26) => seq(n, (i, t) => dot(x, y, r * (1 - i / n), [from, to, t]));
  /* 가운데 정렬 제목: 명조 계열과 넓은 여백 */
  const centered = {x: .14, w: .72, align: 'center', font: 'myeongjo', weight: 800, titleGap: 0, titleLine: 1.32, subFont: 'pretendard', subWeight: 500, subGap: 4, titleSubGap: .34, subScale: .38, size: .078};
  const frame = (m, color, w) => stroke(box(m, m, 1 - m * 2, H - m * 2), color, w);

  /* 네 고리가 물린 작은 매듭 */
  const knot = (x, y, r) => [...[[0, -1], [1, 0], [0, 1], [-1, 0]].map(([a, b]) => ring(x + a * r * .72, y + b * r * .72, r, r * .09, 'point')), dot(x, y, r * .16, 'main')];

  /* ==== 보고서 ==== */
  add('report', 'rp-frame', '가는 테두리와 매듭', ['#faf8f3', '#2f3e55', '#b08d57'], ['연차 보고서', '2027 ANNUAL REPORT', '한울문화재단'], ['paper', 'paper'], [
    frame(.055, 'main', .0022), frame(.068, 'point', .0012), ...knot(.5, 1.02, .030), line([[.34, 1.02], [.42, 1.02]], 'main', .0018), line([[.58, 1.02], [.66, 1.02]], 'main', .0018)
  ], [frame(.055, 'main', .0022), frame(.068, 'point', .0012), ...knot(.5, 1.24, .020)],
  {...centered, y: .37, v: 'middle', start: .2, end: .60, orgY: .885},
  '가장자리에서 조금 안쪽에 아주 가는 이중 테두리를 두릅니다. 가운데 아래에는 원 네 개가 서로 물린 작은 매듭 무늬와 양옆의 짧은 선만 둡니다. 나머지는 모두 비웁니다.', '같은 이중 테두리와 아래쪽 작은 매듭 무늬만 놓고', ['academic', 'archive']);
  {
    const rows = seq(19, (i, t) => rect(0, .74 + .66 * t ** .62, 1, .0022 + t * .0016, 'point', .30 + t * .65));
    add('report', 'rp-horizon', '짙은 바탕의 수평선', ['#ffffff', '#23324a', '#c4a873'], ['중장기\n경영 전략', '2027–2031', '기획조정실'], ['main', 'main'], [
      ...glow(.72, .74, .20, 'main', ['main', 'point', .92], 30), rect(0, .74, 1, .8, dark(.35)), ...rows
    ], [rect(0, 1.16, 1, .3, dark(.35)), ...seq(9, (i, t) => rect(0, 1.16 + .24 * t ** .62, 1, .0024, 'point', .3 + t * .6))], {on: 'main', subInk: 'point', end: .37, orgY: .42},
    '주색 바탕 가운데쯤에 수평선을 두고, 그 위로 은은하게 빛나는 반원 하나가 반쯤 떠 있습니다. 수평선 아래에는 가는 포인트색 가로줄이 아래로 갈수록 촘촘해지는 잔잔한 물결처럼 이어집니다. 위쪽은 비웁니다.', '아래쪽에 가는 가로줄 아홉 개만 놓고', ['business']);
  }
  {
    const x = .30;
    add('report', 'rp-column', '세로 색면과 가는 선', ['#faf9f6', '#4a5a55', '#b98f5f'], ['업무 추진\n결과 보고', '2027', '경영지원본부'], ['paper', 'paper'], [
      rect(-.02, 0, x + .02, H, 'main'), rect(x - .075, 0, .0022, H, 'paper', .55), rect(x - .055, 0, .0022, H, 'paper', .35), rect(x, 0, .012, H, 'point'), fill(arcPath(x, 1.10, .17, 90, 270).concat([['Z']]), 'paper', .14), fill(arcPath(x + .012, 1.10, .17, -90, 90).concat([['Z']]), 'point', .20)
    ], [rect(.94, 0, .08, H, 'main'), rect(.928, 0, .012, H, 'point')], {x: .40, w: .52, y: .13, end: .46, orgY: .925},
    '왼쪽 30%를 주색 세로 면으로 채우고 오른쪽 경계에 포인트색 가는 띠를 붙입니다. 면 안에는 아주 가는 세로선 두 줄이 있고, 아래쪽에는 경계를 사이에 두고 양쪽 농도가 다른 옅은 원 하나가 걸쳐 있습니다. 오른쪽은 비웁니다.', '오른쪽 끝에 좁은 세로 면과 포인트색 띠만 놓고', ['business', 'archive']);
  }
  {
    const lengths = [.30, .46, .38, .58, .52, .72, .64, .84, .77];
    add('report', 'rp-bars', '고요한 가로 막대', ['#fbfaf7', '#41566e', '#c08a63'], ['성과 분석\n보고서', '2027', '성과관리팀'], ['paper', 'paper'], [
      ...lengths.map((w, i) => rect(1 - w, .72 + i * .062, w + .02, .030, i === 5 ? 'point' : ['paper', 'main', .22 + i * .085])), ...lengths.map((w, i) => dot(1 - w - .022, .735 + i * .062, .0045, i === 5 ? 'point' : 'main', .7))
    ], lengths.slice(0, 4).map((w, i) => rect(1 - w * .6, 1.16 + i * .046, w * .6 + .02, .022, i === 2 ? 'point' : ['paper', 'main', .3 + i * .14])), {},
    '오른쪽 가장자리에서 시작하는 얇은 가로 막대 아홉 개를 일정한 간격으로 쌓습니다. 아래로 갈수록 길고 짙어지며 한 줄만 포인트색입니다. 막대 왼쪽 끝마다 작은 점이 하나씩 있습니다. 위쪽과 왼쪽은 비웁니다.', '오른쪽 아래에 짧은 가로 막대 네 개만 놓고', ['business']);
  }

  /* ==== 제안·회사 ==== */
  {
    const cols = 14, rows = 13, gx = 1 / cols, gy = .062, lit = (i, j) => pick(i * 3 + 1, j * 5 + 2);
    const slits = (x0, y0, c, r) => seq(c, i => seq(r, j => { const v = lit(i, j); return rect(x0 + (i + .24) * gx, y0 + (j + .16) * gy, gx * .52, gy * .68, v > .90 ? 'point' : v > .80 ? warm(.75) : ['main', WHITE, .06 + v * .10]); })).flat();
    add('business', 'bz-facade', '불 켜진 창', ['#ffffff', '#1f2c3f', '#d8b778'], ['회사 소개서', '2027', '누리건축'], ['main', 'main'], slits(0, .60, cols, rows + 1), slits(1 - gx * 6, H - gy * 4, 6, 5), {on: 'main', subInk: 'point', end: .34, orgY: .39},
    '주색 바탕의 아래쪽 58%에 세로로 긴 작은 창을 가지런한 격자로 채워 밤의 건물 외벽처럼 보이게 합니다. 대부분은 바탕보다 조금 밝은 정도이고 열 개 가운데 하나쯤만 따뜻한 포인트색으로 불이 켜져 있습니다. 위쪽은 비웁니다.', '오른쪽 아래에 창 몇 줄만 놓고');
  }
  {
    const thread = [[-.06, 1.16], [.12, 1.08], [.30, .84], [.50, .76], [.62, .90], [.52, 1.06], [.38, .98], [.46, .80], [.70, .72], [.88, .84], [1.06, .66]];
    add('business', 'bz-thread', '한 줄로 이어진 실', ['#faf8f4', '#39465c', '#b8895a'], ['동반 성장\n제안서', '2027', '이음파트너스'], ['paper', 'paper'], [
      stroke(smooth(thread), 'point', .0062), stroke(smooth(thread.map(([x, y]) => [x + .012, y + .032])), 'main', .0018, .55), dot(.505, .758, .020, 'main'), dot(.505, .758, .008, 'paper'), rect(0, 1.28, 1, .2, 'main'), rect(0, 1.268, 1, .0022, 'point')
    ], [rect(0, 1.28, 1, .2, 'main'), rect(0, 1.268, 1, .0022, 'point'), stroke(smooth([[.52, 1.10], [.66, 1.04], [.76, 1.12], [.70, 1.19], [.64, 1.11], [.78, 1.03], [1.05, 1.08]]), 'point', .0045)], {},
    '가운데 높이에 포인트색 실 한 줄이 왼쪽 끝에서 오른쪽 끝까지 이어지며 중간에서 고리 하나를 만듭니다. 고리 위에 작은 원 하나가 매듭처럼 놓입니다. 맨 아래에는 낮은 주색 띠를 깝니다. 나머지는 비웁니다.', '아래쪽 주색 띠와 작은 고리를 만든 실 한 줄만 놓고', ['report']);
  }
  {
    const shaft = (x, w, y) => [...fade(x, y, w * .5, 1.5 - y, dark(.35), tint(.55), true, 26), ...fade(x + w * .5, y, w * .5, 1.5 - y, tint(.55), dark(.55), true, 26), fill(place(oval(w / 2, w * .13), [x + w / 2, y]), tint(.38)), fill(place(oval(w * .40, w * .095), [x + w / 2, y]), tint(.24))];
    add('business', 'bz-pillars', '음영이 있는 원기둥', ['#f7f6f3', '#566b7d', '#c39a6b'], ['사업 제안서', '2027', '한결컨설팅'], ['paper', 'paper'], [
      ...shaft(.36, .17, 1.12), ...shaft(.555, .17, .92), ...shaft(.75, .17, .70), dot(.445, 1.050, .036, 'point'), rect(0, 1.392, 1, .03, dark(.45))
    ], [...shaft(.74, .15, 1.14), rect(0, 1.392, 1, .03, dark(.45))], {end: .37, orgY: .42},
    '오른쪽 아래에 높이가 다른 매끈한 원기둥 세 개를 나란히 세웁니다. 오른쪽으로 갈수록 높아지고 부드러운 명암으로 둥근 느낌을 냅니다. 가장 낮은 기둥 위에 포인트색 공 하나가 올려져 있습니다. 위쪽과 왼쪽은 비웁니다.', '오른쪽 아래에 원기둥 하나만 놓고', ['report', 'editorial']);
  }
  {
    const seal = (x, y, r, a, b) => [ring(x, y, r, r * .018, a), ring(x, y, r * .90, r * .008, b), ...seq(36, i => { const at = k => turn([[k * r, 0]], [x, y], i * 10)[0]; return line([at(.80), at(i % 3 ? .74 : .66)], b, r * .010); }), poly([[x - r * .30, y + r * .30], [x - r * .30, y - r * .10], [x, y - r * .40], [x + r * .30, y - r * .10], [x + r * .30, y + r * .30]], a), rect(x - r * .06, y + r * .02, r * .12, r * .28, b)];
    add('business', 'bz-seal', '가운데 문장', ['#ffffff', '#3b3a4f', '#b3925f'], ['브랜드 소개', '2027 BRAND BOOK', '온유하우스'], ['paper', 'main'], [...seal(.5, .44, .135, 'main', 'point'), rect(.44, 1.13, .12, .0022, 'point')], seal(.5, .70, .085, 'point', 'paper'),
      {...centered, y: .56, start: .46, end: .76, orgY: .885},
      '위쪽 가운데에 집 모양을 가는 눈금과 이중 원으로 둘러싼 작은 문장 하나를 둡니다. 아래쪽 가운데에는 짧은 포인트색 선 하나만 있습니다. 나머지는 모두 비웁니다.', '주색으로 채운 바탕 가운데에 같은 문장을 작게 놓고', ['report']);
  }

  /* ==== 세미나·행사 ==== */
  {
    const folds = (x0, x1, y, n, low) => seq(n, i => { const w = (x1 - x0) / n, x = x0 + i * w; return [...fade(x, y, w * .62, 1.5, dark(.62), ['main', WHITE, low], true, 14), ...fade(x + w * .62, y, w * .40, 1.5, ['main', WHITE, low], dark(.62), true, 10)]; }).flat();
    add('seminar', 'sm-curtain', '드리운 막', ['#ffffff', '#5b2a35', '#cda873'], ['송년 음악회', '2027. 12. 20. 저녁 7시', '예술의마당'], ['main', 'main'], [
      rect(0, 0, 1, H, dark(.45)), ...folds(0, 1, .62, 9, .13), rect(0, .608, 1, .016, 'point'), rect(0, .630, 1, .0025, 'point', .7)
    ], [rect(0, 0, 1, H, dark(.45)), ...folds(.70, 1, 0, 3, .10)], {on: 'main', subInk: 'point', end: .36, orgY: .405},
    '짙은 주색 바탕의 아래쪽 55%에 세로 주름이 고르게 잡힌 무대 막을 드리웁니다. 주름마다 어두운 골과 밝은 등이 부드럽게 이어지고, 막 위쪽 끝은 포인트색 가는 띠로 마무리합니다. 위쪽은 비웁니다.', '오른쪽 끝에 접힌 막 한 자락만 놓고', ['editorial']);
  }
  {
    const arch = (m, top, base) => [['M', m, base], ['L', m, top + .5 - m], ...arcPath(.5, top + .5 - m, .5 - m, 180, 360).slice(1), ['L', 1 - m, base], ['Z']], sprig = (x, y, k, s) => [stroke([['M', x, y], ['C', x + s * .05 * k, y - .06 * k, x + s * .10 * k, y - .10 * k, x + s * .19 * k, y - .12 * k]], 'main', .0028), ...seq(5, (i, t) => { const px = x + s * (.03 + t * .16) * k, py = y - (.035 + .085 * t ** .7) * k; return [leaf(px, py, .055 * k, .022 * k, s > 0 ? -95 + t * 40 : -85 - t * 40, 'main', .85), leaf(px, py, .050 * k, .020 * k, s > 0 ? 10 : 170, tint(.55))]; }).flat()];
    add('seminar', 'sm-invite', '아치 초대장', ['#fbf8f2', '#5f7266', '#bb9565'], ['가을 초대전', '2027. 10. 15.', '푸른숲갤러리'], ['paper', 'paper'], [
      stroke(arch(.09, .10, 1.31), 'point', .0030), stroke(arch(.112, .122, 1.288), 'point', .0013), ...sprig(.5, 1.18, 1.15, 1), ...sprig(.5, 1.18, 1.15, -1), dot(.5, 1.185, .010, 'point')
    ], [...sprig(.5, 1.24, .8, 1), ...sprig(.5, 1.24, .8, -1), dot(.5, 1.245, .007, 'point')], {...centered, x: .18, w: .64, y: .42, v: 'middle', start: .28, end: .56, orgY: .665, orgSize: .027},
    '가장자리 안쪽에 위가 둥근 큰 아치를 가는 포인트색 이중 선으로 그립니다. 아치 안 아래쪽 가운데에는 양옆으로 벌어진 작은 잎가지 한 쌍을 둡니다. 아치 가운데는 완전히 비웁니다.', '아래쪽 가운데에 작은 잎가지 한 쌍만 놓고', ['church', 'editorial']);
  }
  {
    const seat = (x, y, s, color, alpha = 1) => [panel(x - s * .36, y - s * .34, s * .72, s * .50, s * .14, color, alpha), panel(x - s * .44, y + s * .10, s * .88, s * .20, s * .09, color, alpha)];
    const rowsOf = (y0, rows, one) => seq(rows, j => seq(j % 2 ? 9 : 8, i => { const x = (i + (j % 2 ? 0 : .5)) / 8, y = y0 + j * .112; return [...seat(x, y, .115, ['paper', 'main', .24 + j * .105]), ...(j === one[0] && i === one[1] ? seat(x, y, .117, 'point') : [])]; }).flat()).flat();
    add('seminar', 'sm-seats', '객석의 한 자리', ['#fbfaf7', '#44546a', '#c5835a'], ['명사 초청\n강연회', '2027. 4. 9.', '시민아카데미'], ['paper', 'paper'], rowsOf(.72, 7, [2, 5]), rowsOf(1.24, 2, [0, 6]), {end: .375, orgY: .43},
    '아래쪽 절반에 위에서 본 듯한 단순한 의자를 일곱 줄로 엇갈리게 놓습니다. 뒤쪽 줄은 옅고 앞쪽으로 올수록 짙어지며 단 한 자리만 포인트색입니다. 위쪽은 비웁니다.', '맨 아래에 의자 두 줄만 놓고', ['business']);
  }
  {
    const veil = (n, a, b, color, w, alpha) => seq(n, (i, t) => stroke(smooth(a.map((p, k) => [p[0] + (b[k][0] - p[0]) * t, p[1] + (b[k][1] - p[1]) * t])), color(t), w, alpha));
    const a = [[-.05, 1.22], [.20, .98], [.46, 1.02], [.72, .84], [1.05, .66]], b = [[-.05, 1.02], [.22, 1.18], [.50, .92], [.74, 1.10], [1.05, 1.02]];
    add('seminar', 'sm-veil', '얇게 겹친 물결 천', ['#fcfbf9', '#6b5b7b', '#c9977f'], ['문화예술\n포럼', '2027. 9. 3.', '문화정책연구회'], ['paper', 'paper'], veil(34, a, b, t => ['main', 'point', t], .0026, .75), veil(18, [[.40, 1.40], [.62, 1.22], [.82, 1.28], [1.05, 1.08]], [[.52, 1.42], [.66, 1.36], [.84, 1.16], [1.05, 1.24]], t => ['main', 'point', t], .0024, .7), {},
    '아래쪽 절반에 가는 곡선 서른네 줄이 왼쪽에서 오른쪽으로 흐르며 한 번 꼬여, 얇은 천이 바람에 뒤집히는 듯한 모양을 만듭니다. 색은 주색에서 포인트색으로 조금씩 바뀝니다. 위쪽은 비웁니다.', '오른쪽 아래에 같은 곡선 묶음을 작게 놓고', ['academic', 'editorial']);
  }

  /* ==== 자료집·문집 ==== */
  {
    const weave = seq(48, i => rect(0, i * .0300, 1, .0012, WHITE, .07)).concat(seq(34, i => rect(i * .0300, 0, .0012, H, '#081a33', .07)));
    add('archive', 'ar-cloth', '천 장정과 이름표', ['#f8f3e8', '#3f5a52', '#b9945c'], ['스무 해의 기록', '2007–2027', '한마음회'], ['main', 'main'], [
      ...weave, rect(-.02, 0, .13, H, dark(.38)), rect(.11, 0, .0030, H, 'point'), panel(.235, .25, .645, .50, .004, 'paper'), stroke(box(.252, .267, .611, .466), 'point', .0026), stroke(box(.262, .277, .591, .446), 'point', .0010)
    ], [...weave, rect(.89, 0, .13, H, dark(.38)), rect(.887, 0, .0030, H, 'point')], {...centered, on: 'paper', orgOn: 'main', x: .29, w: .535, y: .352, v: 'middle', start: .215, end: .49, orgY: .90, size: .066, subScale: .44},
    '주색 천으로 감싼 양장본처럼, 바탕에 아주 옅은 올 무늬를 넣고 왼쪽에는 더 짙은 세로 띠를 둡니다. 위쪽 가운데에는 가는 포인트색 이중 선을 두른 바탕색 네모 이름표를 붙이고 안은 비웁니다.', '같은 천 무늬와 오른쪽 세로 띠만 놓고', ['academic', 'church']);
  }
  {
    const s = 1 / 4, h = .172, drawer = (i, j, y0, open) => { const x = i * s, y = y0 + j * h, c = ['main', tint(.82), dark(.14), tint(.90)][(i * 3 + j * 2) % 4]; return [rect(x + .005, y + .005, s - .010, h - .010, open ? 'point' : c), stroke(box(x + .016, y + .016, s - .032, h - .032), WHITE, .0014, .22), panel(x + s * .29, y + .040, s * .42, .040, .003, 'paper', .92), panel(x + s * .40, y + .108, s * .20, .012, .006, dark(.5))]; };
    add('archive', 'ar-drawers', '자료 서랍', ['#f9f6ef', '#7a6a58', '#b27a55'], ['조사 자료\n총람', '2027', '향토사연구회'], ['paper', 'paper'], [rect(0, H - h * 4 - .012, 1, 1, dark(.4)), ...seq(4, i => seq(4, j => drawer(i, j, H - h * 4, i === 2 && j === 1))).flat(2)], [rect(s * 2, H - h - .010, s * 2 + .02, h + .03, dark(.4)), ...drawer(2, 0, H - h, false), ...drawer(3, 0, H - h, true)], {end: .37, orgY: .425},
    '아래쪽 절반을 이름표와 짧은 손잡이가 달린 자료 서랍 열여섯 칸으로 채웁니다. 서랍은 주색의 비슷한 농도로 조금씩 다르고 한 칸만 포인트색입니다. 위쪽은 비웁니다.', '오른쪽 아래에 서랍 두 칸만 놓고', ['report']);
  }
  {
    const trunk = (cx, cy, r, n) => seq(n, (i, t) => { const k = r * (1 - t * .95) , wob = 1 - t * .5; return stroke(smooth(seq(14, a => { const q = a / 14 * Math.PI * 2, d = k * (1 + wob * (.045 * Math.sin(q * 2 + .8) + .028 * Math.sin(q * 3 + 2.1) + .012 * Math.sin(q * 5 + i * .35))); return [cx + d * Math.cos(q) + (1 - t) * .02, cy + d * Math.sin(q)]; }), true), i % 7 === 3 ? 'point' : 'main', i % 4 ? .0020 : .0040, .85); });
    add('archive', 'ar-treering', '나이테', ['#faf7f1', '#6e5a48', '#b5835a'], ['창립 30주년\n기념집', '1997–2027', '느티나무모임'], ['paper', 'paper'], [dot(.70, 1.06, .40, tint(.07)), ...trunk(.68, 1.06, .46, 24)], trunk(.86, 1.26, .20, 13), {},
    '오른쪽 아래에 표지 폭만 한 나이테를 가는 선 스물네 줄로 그립니다. 줄 간격과 굵기가 조금씩 다르고 자연스럽게 일그러진 원이며 몇 줄은 포인트색입니다. 오른쪽은 재단선 밖으로 나갑니다. 위쪽은 비웁니다.', '오른쪽 아래에 작은 나이테만 놓고', ['academic', 'editorial']);
  }
  {
    const ginkgo = (x, y, k, deg, color, vein) => { const at = p => place(p, [x, y], deg), up = a => [k * Math.cos(a), k * Math.sin(a)], A = d => d * Math.PI / 180; return [
      stroke(at([['M', 0, 0], ['C', .02 * k, .30 * k, .10 * k, .52 * k, .26 * k, .74 * k]]), color, .026 * k),
      fill(at([['M', 0, .02 * k], ['C', -.16 * k, -.20 * k, -.52 * k, -.30 * k, ...up(A(202))], ['C', -1.02 * k, -.66 * k, -.78 * k, -.90 * k, ...up(A(236))], ['C', -.40 * k, -1.02 * k, -.16 * k, -1.06 * k, -.05 * k, -.92 * k], ['C', -.03 * k, -.82 * k, -.02 * k, -.74 * k, 0, -.62 * k], ['C', .02 * k, -.74 * k, .03 * k, -.82 * k, .07 * k, -.93 * k], ['C', .20 * k, -1.06 * k, .44 * k, -1.0 * k, ...up(A(306))], ['C', .80 * k, -.86 * k, 1.0 * k, -.62 * k, ...up(A(338))], ['C', .52 * k, -.30 * k, .16 * k, -.20 * k, 0, .02 * k], ['Z']]), color),
      ...seq(21, (i, t) => { const d = 206 + t * 128; return Math.abs(d - 270) < 5 ? null : stroke(at([['M', 0, 0], ['C', .20 * k * Math.cos(A(d * .55 + 121.5)), .26 * k * Math.sin(A(d * .55 + 121.5)), .55 * k * Math.cos(A(d)), .55 * k * Math.sin(A(d)), .88 * k * Math.cos(A(d)), .88 * k * Math.sin(A(d))]]), vein, .0065 * k, .55); }).filter(Boolean)]; };
    add('archive', 'ar-ginkgo', '은행잎 한 장', ['#faf7ef', '#5c5a49', '#c39a4a'], ['가을 문집', '제7집', '글마루독서회'], ['paper', 'paper'], ginkgo(.60, 1.20, .40, -14, 'point', 'paper'), ginkgo(.80, 1.27, .13, 18, 'point', 'paper'), {end: .36, orgY: .415},
    '오른쪽 아래에 부채처럼 펼쳐진 커다란 은행잎 한 장을 조금 기울여 놓습니다. 가운데가 살짝 갈라지고 가는 잎맥이 부챗살처럼 퍼지며 휘어진 잎자루가 달려 있습니다. 나머지는 모두 비웁니다.', '오른쪽 아래에 작은 은행잎 한 장만 놓고', ['editorial', 'church']);
  }

  /* ==== 대학·연구 ==== */
  {
    const laurel = (x, y, k, color) => [1, -1].flatMap(s => [stroke([['M', x + s * .02 * k, y + .20 * k], ['C', x + s * .22 * k, y + .16 * k, x + s * .27 * k, y - .06 * k, x + s * .17 * k, y - .22 * k]], color, .008 * k), ...seq(7, (i, t) => { const a = (78 - t * 112) * Math.PI / 180, px = x + s * .222 * k * Math.cos(a), py = y + .205 * k * Math.sin(a), d = -20 - t * 95; return [leaf(px, py, .085 * k, .032 * k, s > 0 ? d : 180 - d, color), leaf(px, py, .070 * k, .028 * k, s > 0 ? d - 62 : 242 - d, color, .7)]; }).flat()]);
    const open = (x, y, k, color) => [1, -1].flatMap(s => seq(3, i => stroke([['M', x, y + (.05 - i * .022) * k], ['C', x + s * .05 * k, y + (.015 - i * .022) * k, x + s * .10 * k, y + (.015 - i * .022) * k, x + s * .135 * k, y + (.035 - i * .022) * k]], color, .008 * k))).concat([line([[x, y - .005 * k], [x, y + .055 * k]], color, .008 * k)]);
    add('academic', 'ac-classic', '월계수 논문집', ['#ffffff', '#24413a', '#c6a566'], ['학술 논문집', '제18권 제1호', '인문학연구소'], ['main', 'main'], [frame(.06, 'point', .0024), frame(.074, 'point', .0010), ...laurel(.5, .98, .56, 'point'), ...open(.5, .975, .56, 'point')], [frame(.06, 'point', .0024), frame(.074, 'point', .0010)],
      {...centered, on: 'main', subInk: 'point', y: .33, v: 'middle', start: .18, end: .52, orgY: .885},
      '짙은 주색 바탕에 포인트색 가는 이중 테두리를 두릅니다. 아래쪽 가운데에는 펼친 책을 월계수 가지 두 개가 둥글게 감싼 작은 문장을 놓습니다. 위쪽 가운데는 비웁니다.', '같은 이중 테두리만 두르고', ['report', 'archive']);
  }
  {
    const rosette = (cx, cy, r, n, a, b) => seq(n, i => stroke(place(oval(r, r * .42), [cx, cy], i * 180 / n), [a, b, Math.abs(2 * i / n - 1)], .0017, .8));
    add('academic', 'ac-rosette', '회전 문양', ['#fbfaf8', '#3f4a6b', '#b58c63'], ['수리과학\n연구 총서', '2027', '기초과학원'], ['paper', 'paper'], [...rosette(.68, 1.00, .44, 36, 'main', 'point'), dot(.68, 1.00, .012, 'point')], rosette(.84, 1.24, .20, 24, 'main', 'point'), {end: .36, orgY: .415},
    '오른쪽 아래에 가늘고 긴 타원 서른여섯 개를 한 점을 중심으로 조금씩 돌려 겹쳐, 정교한 꽃 모양 회전 문양을 만듭니다. 선은 아주 가늘고 주색에서 포인트색으로 바뀝니다. 오른쪽은 재단선 밖으로 나갑니다. 위쪽은 비웁니다.', '오른쪽 아래에 작은 회전 문양 하나만 놓고', ['report', 'subject']);
  }
  {
    const door = (cx, base, w, h) => [['M', cx - w / 2, base], ['L', cx - w / 2, base - h + w / 2], ...arcPath(cx, base - h + w / 2, w / 2, 180, 360).slice(1), ['L', cx + w / 2, base], ['Z']];
    const hall = (cx, base, w, h, n) => seq(n, (i, t) => { const k = .80 ** i; return fill(door(cx, base - h * .10 * (1 - k), w * k, h * k), i === n - 1 ? 'point' : ['main', 'paper', .10 + t * .82]); });
    add('academic', 'ac-corridor', '빛으로 이어지는 회랑', ['#faf7f0', '#4b566b', '#dcbf8c'], ['인문학\n연구 노트', '2027', '인문대학'], ['paper', 'paper'], [...hall(.62, 1.45, .66, .86, 8)], hall(.82, 1.45, .22, .32, 6), {end: .355, orgY: .41},
    '오른쪽 아래에 위가 둥근 문 모양을 여덟 겹으로 점점 작게 겹쳐, 안쪽으로 깊어지는 회랑처럼 보이게 합니다. 바깥은 짙은 주색이고 안으로 갈수록 밝아지며 가장 안쪽 문은 따뜻한 포인트색입니다. 위쪽은 비웁니다.', '오른쪽 아래에 작은 문 모양 여섯 겹만 놓고', ['church', 'editorial']);
  }
  {
    const phase = (x, y, r, k, light, shade) => { const s = k < 0 ? -1 : 1, bulge = 1 - 2 * Math.min(1, Math.abs(k)), q = .5522847498; return [dot(x, y, r, shade), fill([['M', x, y - r], ['C', x + s * q * r, y - r, x + s * r, y - q * r, x + s * r, y], ['C', x + s * r, y + q * r, x + s * q * r, y + r, x, y + r], ['C', x + s * bulge * q * r, y + r, x + s * bulge * r, y + q * r, x + s * bulge * r, y], ['C', x + s * bulge * r, y - q * r, x + s * bulge * q * r, y - r, x, y - r], ['Z']], light)]; };
    const lit = ['point', WHITE, .35], shade = ['main', WHITE, .10];
    add('academic', 'ac-lunar', '달의 위상', ['#ffffff', '#1e2a3d', '#c9b48a'], ['천문 관측\n기록', '2027', '자연과학대학'], ['main', 'main'], [
      arc(.5, 1.72, .86, 200, 340, 'point', .0018, .6), ...[-.16, -.42, -.75, 1, .75, .42, .16].flatMap((k, i) => { const a = (232 + i * 12.67) * Math.PI / 180, r = [.040, .052, .066, .088, .066, .052, .040][i]; return phase(.5 + .86 * Math.cos(a), 1.72 + .86 * Math.sin(a), r, k, lit, shade); }), ...seq(26, i => dot(pick(i, 4), .56 + pick(i, 9) * .82, .0012 + pick(i, 2) * .0018, WHITE, .5))
    ], [...phase(.82, 1.24, .060, .42, lit, shade)], {on: 'main', subInk: 'point', end: .37, orgY: .42},
    '짙은 주색 밤하늘에 가는 포인트색 호를 하나 그리고, 그 위에 초승달부터 보름달을 거쳐 그믐달까지 달 일곱 개를 차례로 놓습니다. 가운데 보름달이 가장 큽니다. 아주 작은 별 점이 드문드문 있습니다. 위쪽은 비웁니다.', '오른쪽 아래에 반달 하나만 놓고', ['subject', 'editorial']);
  }

  /* ==== 보건·간호 ==== */
  {
    const drop = (x, y, k) => [['M', x, y - k * 1.45], ['C', x + k * .20, y - k * .95, x + k, y - k * .55, x + k, y + k * .08], ['C', x + k, y + k * .62, x + k * .55, y + k, x, y + k], ['C', x - k * .55, y + k, x - k, y + k * .62, x - k, y + k * .08], ['C', x - k, y - k * .55, x - k * .20, y - k * .95, x, y - k * 1.45], ['Z']];
    add('medical', 'md-drop', '맑은 물방울', ['#fafbfb', '#5b8791', '#c6a487'], ['감염 예방\n관리 지침', '2027', '감염관리실'], ['paper', 'paper'], [
      ...seq(6, (i, t) => fill(drop(.66, 1.04 + i * .020, .30 * (1 - i * .135)), ['paper', 'main', .16 + t * .74])), fill(place(oval(.018, .052), [.545, 1.02], 18), WHITE, .7), ...seq(3, i => arc(.66, 1.30, .36 + i * .055, 28, 152, 'main', .0022, .5 - i * .12))
    ], [...seq(4, (i, t) => fill(drop(.84, 1.24 + i * .008, .085 * (1 - i * .18)), ['paper', 'main', .2 + t * .6]))], {end: .36, orgY: .415},
    '오른쪽 아래에 커다란 물방울 하나를 여섯 겹의 농도로 겹쳐 안쪽으로 갈수록 짙어지게 합니다. 왼쪽 위에는 흰 빛 한 점이 있고, 아래에는 가는 물결 호 세 줄이 퍼집니다. 나머지는 비웁니다.', '오른쪽 아래에 작은 물방울 하나만 놓고', ['academic']);
  }
  {
    const breath = (x, w, h, base) => [['M', x - w, base], ['C', x - w * .42, base, x - w * .38, base - h, x, base - h], ['C', x + w * .38, base - h, x + w * .42, base, x + w, base], ['Z']];
    add('medical', 'md-breath', '고른 숨결', ['#fbfaf8', '#6b8a84', '#cfa58f'], ['호흡기 간호\n실무', '2027', '간호교육원'], ['paper', 'paper'], [
      fill(breath(.18, .42, .34, 1.20), 'main', .28), fill(breath(.46, .46, .50, 1.20), 'main', .34), fill(breath(.76, .46, .40, 1.20), 'point', .45), fill(breath(1.0, .36, .26, 1.20), 'main', .30), rect(-.02, 1.20, 1.04, .0030, dark(.3)), ...seq(4, i => rect(-.02, 1.235 + i * .035, 1.04, .0016, 'main', .5 - i * .1))
    ], [fill(breath(.70, .26, .16, 1.28), 'main', .3), fill(breath(.88, .26, .22, 1.28), 'point', .4), rect(-.02, 1.28, 1.04, .0026, dark(.3))], {end: .37, orgY: .425},
    '아래쪽에 가는 수평선을 하나 긋고 그 위에 완만한 종 모양 곡선 네 개를 반투명하게 겹칩니다. 높낮이가 고른 숨결처럼 오르내리고 하나는 포인트색입니다. 수평선 아래에는 더 옅은 가는 선이 이어집니다. 위쪽은 비웁니다.', '아래쪽에 수평선과 낮은 곡선 두 개만 놓고', ['academic', 'report']);
  }
  {
    const cross = (x, y, r, w) => bend([[x - w, y - r], [x + w, y - r], [x + w, y - w], [x + r, y - w], [x + r, y + w], [x + w, y + w], [x + w, y + r], [x - w, y + r], [x - w, y + w], [x - r, y + w], [x - r, y - w], [x - w, y - w]], r * .05, true);
    add('medical', 'md-cross', '옅은 십자 하나', ['#ffffff', '#3f6478', '#b99a78'], ['환자 안전\n관리 규정', '2027', '한빛병원'], ['paper', 'main'], [
      fill(cross(.72, 1.02, .42, .145), tint(.13)), stroke(cross(.68, .98, .42, .145), 'main', .0028), fill(cross(.70, 1.00, .085, .028), 'point'), rect(.10, 1.33, .12, .0030, 'point')
    ], [stroke(cross(.5, .70, .085, .029), 'paper', .0030), fill(cross(.5, .70, .030, .010), 'point'), rect(.46, .84, .08, .0026, 'point')], {end: .36, orgY: .40},
    '오른쪽 아래에 표지 폭의 80%쯤 되는 아주 옅은 십자 모양 하나를 놓고, 같은 모양의 가는 윤곽선을 조금 어긋나게 겹칩니다. 가운데에는 작은 포인트색 십자가, 왼쪽 아래에는 짧은 포인트색 선이 있습니다. 오른쪽은 재단선에서 잘립니다. 위쪽과 왼쪽은 비웁니다.', '주색 바탕 가운데에 작은 십자 윤곽선 하나만 놓고', ['report']);
  }
  {
    const big = (x, y, len, deg, half, other, vein) => { const w = len * .52, at = p => place(p, [x, y], deg), n = 7; return [
      fill(at([['M', 0, 0], ['C', len * .22, -w * .78, len * .68, -w * .74, len, 0], ['Z']]), half), fill(at([['M', 0, 0], ['C', len * .22, w * .78, len * .68, w * .74, len, 0], ['Z']]), other), stroke(at([['M', -len * .16, 0], ['L', len * .98, 0]]), vein, .0052),
      ...seq(n, i => { const t = .08 + i * .095, h = w * .60 * Math.sin(Math.PI * Math.min(1, t + .13)) ** .8; return [-1, 1].map(s => stroke(at([['M', len * t, 0], ['C', len * (t + .06), s * h * .45, len * (t + .11), s * h * .72, len * (t + .17), s * h * .84]]), vein, .0024, .75)); }).flat()]; };
    add('medical', 'md-leaf', '큰 잎 한 장', ['#fafaf6', '#5f7f6c', '#a9b89a'], ['건강 증진\n프로그램', '2027', '건강생활센터'], ['paper', 'paper'], big(.34, 1.40, .98, -52, 'main', dark(.22), tint(.35)), big(.72, 1.38, .32, -58, 'main', dark(.22), tint(.35)), {end: .36, orgY: .41, w: .62},
    '오른쪽 아래에서 위로 비스듬히 뻗은 커다란 잎 한 장을 놓습니다. 가운데 잎맥을 경계로 한쪽은 밝고 다른 쪽은 조금 어두우며 가는 잎맥이 고르게 갈라집니다. 잎끝은 오른쪽 재단선 밖으로 나갑니다. 나머지는 비웁니다.', '오른쪽 아래에 작은 잎 한 장만 놓고', ['editorial', 'church']);
  }

  /* ==== 교회·신앙 ==== */
  {
    const beam = (cx, cy, up, down, side, w) => [...seq(40, (i, t) => { const e = 1.06 - t * .62, c = (1 - t) ** 1.5 * side * .62 + w * .8, tip = [[cx, cy - up * e], [cx + side * e, cy], [cx, cy + down * e], [cx - side * e, cy]], near = [[1, -1], [1, 1], [-1, 1], [-1, -1]]; return fill([['M', ...tip[0]], ...near.map(([sx, sy], q) => { const n = tip[(q + 1) % 4], p = [cx + sx * c, cy + sy * c]; return ['C', ...p, ...p, ...n]; }), ['Z']], ['main', 'point', t ** 1.4 * .62]); }), rect(cx - w / 2, cy - up, w, up + down, ['point', WHITE, .75]), rect(cx - side, cy - w / 2, side * 2, w, ['point', WHITE, .75])];
    add('church', 'ch-light', '어둠 속 십자 빛', ['#ffffff', '#1f2a3a', '#d6b67c'], ['고난주간\n묵상집', '2027', '새빛교회'], ['main', 'main'], beam(.66, .92, .30, .60, .22, .012), beam(.80, 1.17, .11, .20, .075, .006), {on: 'main', subInk: 'point', end: .37, orgY: .42, w: .66},
    '짙은 주색 바탕의 오른쪽 아래에 가늘고 밝은 세로 빛과 가로 빛이 만나 십자가를 이룹니다. 빛줄기 둘레로 포인트색이 은은하게 번집니다. 다른 장식은 없으며 위쪽과 왼쪽은 비웁니다.', '오른쪽 아래에 작은 십자 빛 하나만 놓고');
  }
  {
    const branch = (points, n, k, seed) => { const at = t => { const f = t * (points.length - 1), i = Math.min(points.length - 2, Math.floor(f)), u = f - i; return [points[i][0] + (points[i + 1][0] - points[i][0]) * u, points[i][1] + (points[i + 1][1] - points[i][1]) * u]; }; return [stroke(smooth(points), dark(.35), .0062 * k), ...seq(n, (i, t) => { const [x, y] = at(.06 + t * .92), [p, q] = [at(Math.max(0, .02 + t * .92)), at(Math.min(1, .12 + t * .88))], d = Math.atan2(q[1] - p[1], q[0] - p[0]) * 180 / Math.PI, s = i % 2 ? 1 : -1; return [leaf(x, y, (.135 - t * .035) * k, .036 * k, d + s * (42 - t * 12), i % 3 ? 'main' : dark(.18)), leaf(x, y, (.115 - t * .03) * k, .032 * k, d - s * (58 - t * 14), tint(.62)), ...(i % 4 === seed ? [line([[x, y], [x + .018 * k, y + .050 * k]], dark(.35), .0028 * k), fill(place(oval(.019 * k, .026 * k), [x + .020 * k, y + .072 * k], -14), 'point')] : [])]; }).flat()]; };
    add('church', 'ch-olive', '올리브 가지', ['#faf9f4', '#6b7a55', '#8a6a4a'], ['평화를 위한\n기도문', '2027', '은혜교회'], ['paper', 'paper'], branch([[1.06, 1.22], [.84, 1.12], [.62, 1.02], [.42, .95], [.20, .94]], 15, 1.12, 1), branch([[1.05, 1.28], [.90, 1.23], [.76, 1.21], [.62, 1.24]], 8, .72, 1), {},
    '오른쪽 가장자리에서 왼쪽으로 완만하게 휘며 뻗은 올리브 가지 하나를 아래쪽 가운데에 놓습니다. 길고 뾰족한 잎이 양쪽으로 어긋나게 달리고 작은 열매 몇 개가 매달려 있습니다. 나머지는 모두 비웁니다.', '오른쪽 아래에 짧은 올리브 가지 하나만 놓고', ['medical', 'editorial']);
  }
  {
    const candle = (x, y, k, deep) => [...glow(x, y - .10 * k, .34 * k, 'main', ['main', 'point', .42], 34), ...fade(x - .050 * k, y + .055 * k, .100 * k, 1.5 - y, ['paper', 'point', .28], ['paper', 'main', .42], true, 22), fill(place(oval(.050 * k, .012 * k), [x, y + .055 * k]), ['paper', 'point', .12]), line([[x, y + .052 * k], [x, y + .020 * k]], deep, .005 * k), fill([['M', x, y - .115 * k], ['C', x + .018 * k, y - .065 * k, x + .036 * k, y - .040 * k, x + .030 * k, y - .008 * k], ['C', x + .024 * k, y + .026 * k, x - .024 * k, y + .026 * k, x - .030 * k, y - .008 * k], ['C', x - .036 * k, y - .040 * k, x - .010 * k, y - .065 * k, x, y - .115 * k], ['Z']], 'point'), fill([['M', x, y - .055 * k], ['C', x + .012 * k, y - .030 * k, x + .017 * k, y + .012 * k, x, y + .014 * k], ['C', x - .017 * k, y + .012 * k, x - .012 * k, y - .030 * k, x, y - .055 * k], ['Z']], ['point', WHITE, .8])];
    add('church', 'ch-candle', '촛불 하나', ['#fbf7ee', '#2e2a35', '#dcae68'], ['성탄 전야\n예배', '2027. 12. 24.', '작은빛교회'], ['main', 'main'], candle(.66, 1.02, 1, '#2a211c'), candle(.80, 1.26, .55, '#2a211c'), {on: 'main', subInk: 'point', end: .36, orgY: .41},
    '짙은 주색 바탕의 오른쪽 아래에 굵은 초 하나가 서 있고, 물방울 모양 불꽃 둘레로 포인트색 빛이 둥글고 은은하게 번집니다. 초에는 부드러운 명암이 있습니다. 위쪽과 왼쪽은 비웁니다.', '오른쪽 아래에 작은 촛불 하나만 놓고', ['seminar']);
  }
  {
    const niche = (x, base, w, h) => [['M', x - w / 2, base], ['L', x - w / 2, base - h + w / 2], ...arcPath(x, base - h + w / 2, w / 2, 180, 360).slice(1), ['L', x + w / 2, base], ['Z']];
    add('church', 'ch-niche', '벽감의 십자가', ['#f7f3ea', '#8a7a66', '#5f4a3a'], ['교회 60년사', '1967–2027', '언덕교회'], ['paper', 'paper'], [
      ...seq(5, (i, t) => fill(niche(.5, 1.24 - i * .006, .40 - i * .034, .56 - i * .034), ['paper', 'main', .14 + t * .34])), rect(.4935, .845, .013, .27, 'point'), rect(.442, .915, .116, .013, 'point'), rect(.24, 1.24, .52, .012, tint(.65)), rect(.28, 1.252, .44, .006, tint(.35))
    ], [rect(.4955, 1.12, .009, .16, 'point'), rect(.466, 1.160, .068, .009, 'point')], {...centered, y: .30, v: 'middle', start: .15, end: .46, orgY: .945, size: .080},
    '아래쪽 가운데에 위가 둥근 벽감을 다섯 단계 농도로 안쪽으로 갈수록 짙게 그리고, 그 안에 가늘고 짙은 십자가 하나를 세웁니다. 벽감 아래에는 얇은 받침 선이 있습니다. 위쪽은 비웁니다.', '아래쪽 가운데에 작은 십자가 하나만 놓고', ['archive']);
  }

  /* ==== 작품집·도록 ==== */
  {
    const picture = (x, y, w, h) => [panel(x + .016, y + .022, w, h, .002, dark(.4), .16), rect(x, y, w, h, 'main'), rect(x + .014, y + .014, w - .028, h - .028, 'paper'), rect(x + w * .15, y + h * .13, w * .70, h * .74, tint(.16)), rect(x + w * .15, y + h * .58, w * .70, h * .29, tint(.55)), dot(x + w * .60, y + h * .44, w * .115, 'point')];
    add('editorial', 'ed-frame', '벽에 걸린 액자', ['#f4f1ea', '#4b4a48', '#b5654a'], ['소장품 도록', '2027', '시립미술관'], ['paper', 'paper'], [...picture(.235, .22, .53, .62), rect(0, 1.33, 1, .1, tint(.18))], [...picture(.66, .98, .22, .26), rect(0, 1.33, 1, .1, tint(.18))],
      {...centered, y: .66, start: .62, end: .82, orgY: .90, size: .070},
      '위쪽 가운데에 가는 테두리와 넓은 여백을 둔 액자 하나를 겁니다. 액자 안에는 옅은 하늘과 짙은 땅, 포인트색 원 하나만 있는 단순한 풍경이 있습니다. 액자 뒤에 옅은 그늘이 있고 맨 아래에는 낮은 바닥 띠가 있습니다. 가운데 아래는 비웁니다.', '오른쪽 아래에 작은 액자와 바닥 띠만 놓고', ['seminar']);
  }
  {
    const brush = (cx, cy, r, w, n) => seq(n, (i, t) => { const k = r - w / 2 + w * t, a = -62 + pick(i, 3) * 15, b = 222 + pick(i, 5) * 48 - Math.abs(t - .45) * 40; return arc(cx + (pick(i, 6) - .5) * .008, cy + (pick(i, 7) - .5) * .008, k, a, b, 'main', w / n * (1.05 + pick(i, 8) * 1.3), .55 + pick(i, 9) * .45); });
    add('editorial', 'ed-ink', '붓으로 그린 원', ['#f8f5ee', '#26262a', '#a8443a'], ['서예 전시\n도록', '2027. 11.', '묵향회'], ['paper', 'paper'], [...brush(.58, .98, .29, .105, 26), panel(.86, 1.255, .058, .058, .006, 'point'), stroke(box(.870, 1.265, .038, .038), 'paper', .0024), line([[.889, 1.265], [.889, 1.303]], 'paper', .0024)], [...brush(.80, 1.20, .095, .034, 16)], {font: 'myeongjo', weight: 800, titleGap: 0, titleLine: 1.3, end: .37, orgY: .42},
    '아래쪽 가운데에 먹을 듬뿍 묻힌 붓으로 한 번에 그은 듯한 큰 원 하나를 그립니다. 시작은 짙고 굵으며 끝은 붓털이 갈라져 희끗희끗합니다. 원은 오른쪽 위에서 조금 열려 있습니다. 오른쪽 아래에 작은 포인트색 낙관이 하나 있습니다. 나머지는 비웁니다.', '오른쪽 아래에 작은 붓 원 하나만 놓고', ['archive']);
  }
  {
    const jar = (x, y, r) => { const body = k => smooth([[0, -.90], [.34, -.88], [.80, -.58], [1.0, -.06], [.86, .46], [.44, .86], [0, .90], [-.44, .86], [-.86, .46], [-1.0, -.04], [-.80, -.58], [-.34, -.88]].map(([a, b]) => [x + (a * k - (1 - k) * .34) * r, y + (b * k - (1 - k) * .30) * r]), true); return [fill(place(oval(r * 1.05, r * .11), [x + r * .10, y + r * .90]), dark(.3), .22), rect(x - r * .33, y - r * 1.0, r * .66, r * .22, tint(.30)), fill(place(oval(r * .33, r * .055), [x, y - r * 1.0]), tint(.62)), ...seq(22, (i, t) => fill(body(1 - t * .80), [['paper', 'main', .40], WHITE, t ** .75]))]; };
    add('editorial', 'ed-moonjar', '달항아리', ['#e9e4da', '#7d776d', '#9a6b4f'], ['도자 특별전', '2027. 5.', '한국도자관'], ['paper', 'paper'], [rect(0, 1.24, 1, .3, tint(.32)), ...jar(.60, .985, .30)], [rect(0, 1.24, 1, .3, tint(.32)), rect(0, 1.24, 1, .0030, tint(.55))], {font: 'myeongjo', weight: 800, titleGap: 0, titleLine: 1.3, subInk: 'point', end: .36, orgY: .41},
    '따뜻한 회색 벽과 조금 짙은 받침 면 위에 희고 둥근 달항아리 하나를 놓습니다. 몸통은 완전한 원이 아니라 살짝 일그러졌고 왼쪽 위에서 들어온 빛으로 부드러운 명암이 집니다. 다른 소품은 없습니다. 위쪽은 비웁니다.', '아래쪽에 짙은 받침 면과 가는 경계선만 놓고', ['archive']);
  }
  {
    const lattice = (x, y, w, h, cols, rows) => { const cw = w / cols, ch = h / rows, bar = .0075; return [rect(x, y, w, h, ['paper', 'point', .30]), ...seq(cols + 1, i => rect(x + i * cw - bar / 2, y, bar, h, 'main')), ...[.12, .16, .20, .47, .51, .55, .82, .86, .90].map(t => rect(x, y + h * t - bar / 2, w, bar, 'main')), ...[0, h].map(d => rect(x - .018, y + d - .010, w + .036, .020, dark(.3))), ...[0, w].map(d => rect(x + d - .010, y, .020, h, dark(.3)))]; };
    add('editorial', 'ed-lattice', '한지 창살', ['#faf6ec', '#6a4f3b', '#d9b98a'], ['전통 공예\n작품집', '2027', '공예문화원'], ['paper', 'paper'], [...lattice(.42, .64, .235, .64, 6, 10), ...lattice(.70, .64, .235, .64, 6, 10), rect(-.02, 1.30, 1.04, .020, dark(.3)), rect(-.02, 1.32, 1.04, .2, ['paper', 'main', .30])], [...lattice(.74, 1.02, .16, .26, 4, 6), rect(-.02, 1.30, 1.04, .020, dark(.3)), rect(-.02, 1.32, 1.04, .2, ['paper', 'main', .30])], {font: 'myeongjo', weight: 800, titleGap: 0, titleLine: 1.3, subInk: 'main', end: .37, orgY: .42},
    '오른쪽 아래에 한지를 바른 전통 창 두 짝을 나란히 놓습니다. 가는 세로 살 여러 줄에 가로 살이 위·가운데·아래 세 곳에 세 줄씩 모여 있고 한지에는 따뜻한 빛이 비칩니다. 아래에는 문지방과 낮은 마루가 있습니다. 나머지는 비웁니다.', '오른쪽 아래에 작은 창 한 짝과 문지방만 놓고', ['archive', 'church']);
  }

  CS.designSets = [...(CS.designSets || []), ...list];
})();
