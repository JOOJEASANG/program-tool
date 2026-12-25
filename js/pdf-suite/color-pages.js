// 컬러·흑백 쪽 나누기: 쪽마다 눈에 보이는 색이 있는지 살펴 쪽수를 세고, 컬러 쪽과 흑백 쪽을 따로 저장한다.
// 살펴보기는 브라우저 안에서만 한다. 저장은 tools.js의 takePages가 맡는다.
(() => {
  'use strict';
  const { create, openPdf, esc, baseName } = window.PdfToolPanel;
  const MAX_PAGES = 1000;
  // 색 차이는 한 점의 빨강·초록·파랑 가운데 가장 큰 값에서 가장 작은 값을 뺀 것이다. 회색은 0이다.
  // PDF.js는 먹 100%를 (44, 46, 53)쯤으로 바꾸므로 10 아래는 어느 기준에서도 색으로 보지 않는다.
  const RULES = {
    normal: { name: '보통', gap: 20, area: 1.5 },
    fine: { name: '작은 색도 컬러로', gap: 14, area: 0.2 },
    scan: { name: '스캔한 문서 (누런 종이·색 번짐은 무시)', gap: 48, area: 12, paper: true }
  };

  // 그림 한 장의 색 차이 분포를 센다. whole은 그대로, onPaper는 종이 색을 흰색으로 맞춘 뒤의 분포다.
  function measure(pixels) {
    const count = new Uint32Array(4096);
    const sum = new Float64Array(4096 * 3);
    for (let i = 0; i < pixels.length; i += 4) {
      const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
      if (r < 160 || g < 160 || b < 160) continue;
      const bin = (r >> 4) << 8 | (g >> 4) << 4 | b >> 4;
      count[bin] += 1;
      sum[bin * 3] += r; sum[bin * 3 + 1] += g; sum[bin * 3 + 2] += b;
    }
    let top = 0;
    for (let bin = 1; bin < 4096; bin += 1) if (count[bin] > count[top]) top = bin;
    // 밝은 바탕이 다섯에 하나도 안 되면 종이가 보이지 않는 쪽이다.
    const paper = count[top] * 20 >= pixels.length ? [0, 1, 2].map(at => sum[top * 3 + at] / count[top]) : [255, 255, 255];
    const [pr, pg, pb] = paper.map(value => 255 / value);
    const whole = new Uint32Array(256);
    const onPaper = new Uint32Array(256);
    let ink = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
      if (r < 250 || g < 250 || b < 250) ink += 1;
      whole[Math.max(r, g, b) - Math.min(r, g, b)] += 1;
      const x = Math.min(255, r * pr), y = Math.min(255, g * pg), z = Math.min(255, b * pb);
      onPaper[Math.round(Math.max(x, y, z) - Math.min(x, y, z))] += 1;
    }
    return { whole, onPaper, ink, total: pixels.length / 4 };
  }

  // 색이 있는 넓이(mm²)와, 기준으로 보아 컬러인지.
  function judge(page, ruleName) {
    const rule = RULES[ruleName] || RULES.normal;
    const spread = rule.paper ? page.onPaper : page.whole;
    let dots = 0;
    for (let gap = rule.gap; gap < 256; gap += 1) dots += spread[gap];
    return { color: dots > 0 && dots * page.dotArea >= rule.area, share: dots / page.total };
  }

  // 양면은 1·2쪽, 3·4쪽이 종이 한 장이다. 한 면이라도 컬러면 그 장은 컬러로 찍어야 한다.
  function split(colors, duplex) {
    const withColor = colors.map((color, index) => color || (duplex && Boolean(colors[index % 2 ? index - 1 : index + 1])));
    const pick = wanted => withColor.flatMap((color, index) => (color === wanted ? [index] : []));
    return { withColor, color: pick(true), mono: pick(false) };
  }

  // 0부터 센 쪽을 '1-3, 5'처럼 줄여 적는다.
  function ranges(indexes, dash = '-') {
    const groups = [];
    for (const index of indexes) {
      const last = groups.at(-1);
      if (last && index === last[1] + 1) last[1] = index; else groups.push([index, index]);
    }
    return groups.map(([from, to]) => (from === to ? `${from + 1}` : `${from + 1}${dash}${to + 1}`)).join(', ');
  }

  const won = value => `${Math.round(value).toLocaleString('ko-KR')}원`;
  function price(colorPages, monoPages, colorPrice, monoPrice, copies) {
    if (!(colorPrice > 0 || monoPrice > 0)) return null;
    const one = colorPages * colorPrice + monoPages * monoPrice;
    return { one, copies, all: one * copies };
  }

  async function look(file, progress) {
    progress(null, '파일을 열고 있습니다.');
    const pdf = await openPdf(file);
    try {
      if (pdf.numPages > MAX_PAGES) throw new Error(`${MAX_PAGES.toLocaleString('ko-KR')}쪽까지 살펴볼 수 있습니다. ‘페이지 골라 저장’으로 나누어 올려 주세요.`);
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d', { willReadFrequently: true });
      const small = document.createElement('canvas');
      const pages = [];
      for (let number = 1; number <= pdf.numPages; number += 1) {
        progress((number - 1) / pdf.numPages * 100, `${pdf.numPages}쪽 중 ${number}쪽을 살펴보고 있습니다.`);
        const page = await pdf.getPage(number);
        const base = page.getViewport({ scale: 1 });
        // 아주 가는 색 선도 남도록 A4는 94dpi쯤으로 그린다. 큰 도면은 긴 쪽 2,200점까지만 쓴다.
        const scale = Math.min(94 / 72, 2200 / Math.max(base.width, base.height));
        const view = page.getViewport({ scale });
        canvas.width = Math.max(1, Math.round(view.width));
        canvas.height = Math.max(1, Math.round(view.height));
        context.fillStyle = '#fff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        // 인쇄용으로 그려야 종이에 찍히는 것만 보고, 다른 창을 보는 동안에도 멈추지 않는다.
        await page.render({ canvasContext: context, viewport: view, intent: 'print' }).promise;
        const stat = measure(context.getImageData(0, 0, canvas.width, canvas.height).data);
        const fit = 260 / Math.max(canvas.width, canvas.height);
        small.width = Math.max(1, Math.round(canvas.width * fit));
        small.height = Math.max(1, Math.round(canvas.height * fit));
        small.getContext('2d').drawImage(canvas, 0, 0, small.width, small.height);
        pages.push({ ...stat, dotArea: (25.4 / 72 / scale) ** 2, picture: small.toDataURL('image/jpeg', 0.8), fixed: null });
        page.cleanup();
      }
      canvas.width = canvas.height = small.width = small.height = 1;
      return pages;
    } finally {
      pdf.destroy();
    }
  }

  function mount(host) {
    const option = ([value, rule]) => `<option value="${value}">${rule.name}</option>`;
    const number = (name, label, value = '') => `<label class="pt-field"><span>${label}</span><input data-opt="${name}" type="number" min="0" step="1" inputmode="numeric" value="${value}"></label>`;
    let pages = [];
    let only = 'all';
    let shown = null;

    const panel = create(host, {
      maxMB: 200, limit: `200MB, ${MAX_PAGES.toLocaleString('ko-KR')}쪽까지 됩니다.`, run: '컬러·흑백 나누기',
      fields: `<label class="pt-field"><span>컬러로 보는 기준</span><select data-opt="rule">${Object.entries(RULES).map(option).join('')}</select></label>
        <label class="pt-field"><span>인쇄 방법</span><select data-opt="sides"><option value="1">단면 (쪽마다 나누기)</option><option value="2">양면 (앞뒤 한 장씩 나누기)</option></select></label>
        <h3>견적 계산 (적지 않아도 됩니다)</h3><div class="pt-row three">${number('colorPrice', '컬러 1쪽 (원)')}${number('monoPrice', '흑백 1쪽 (원)')}${number('copies', '부수', 1)}</div>`,
      note: '눈에 보이는 색으로 나눕니다. 네 가지 잉크를 섞은 검정처럼 검게 보이는 색은 흑백으로 셉니다. 파일은 이 컴퓨터 안에서 살펴봅니다.',
      empty: ['컬러 쪽과 흑백 쪽을 세어 줍니다', '컬러 쪽만, 흑백 쪽만 따로 저장할 수 있습니다.'],
      onFiles: () => { pages = []; shown = null; },
      onRun: async current => {
        const next = await look(current.file, current.progress);
        pages = next;
        only = 'all';
        build();
        paint();
        current.status(`${pages.length.toLocaleString('ko-KR')}쪽을 살펴봤습니다. 잘못 나눈 쪽은 눌러서 바꾸세요.`);
      }
    });

    const amount = name => Math.max(0, Number(panel.value(name)) || 0);
    const count = (list, duplex) => (duplex ? `${Math.ceil(list.length / 2).toLocaleString('ko-KR')}장` : `${list.length.toLocaleString('ko-KR')}쪽`);

    function state() {
      const rule = panel.value('rule');
      const duplex = panel.value('sides') === '2';
      const found = pages.map(page => judge(page, rule));
      const colors = pages.map((page, index) => page.fixed ?? found[index].color);
      return { rule, duplex, found, colors, ...split(colors, duplex) };
    }

    // 쪽 그림은 한 번만 만들고, 기준이나 판정이 바뀌면 글자와 표시만 고친다.
    function build() {
      const box = document.createElement('div');
      box.className = 'pt-color';
      box.innerHTML = `<section class="pt-color-sum">
          <div class="pt-color-count" role="group" aria-label="보여 줄 쪽"><button type="button" data-only="all"></button><button type="button" data-only="color"></button><button type="button" data-only="mono"></button></div>
          <dl><div><dt>컬러</dt><dd data-list="color"></dd></div><div><dt>흑백</dt><dd data-list="mono"></dd></div><div data-price><dt>견적</dt><dd></dd></div></dl>
          <p class="pt-color-hint" hidden><span></span><button type="button" class="ps-btn" data-scan>기준 바꾸기</button></p>
          <div class="pt-color-save"><button type="button" class="ps-btn" data-save="color">컬러만 저장</button><button type="button" class="ps-btn" data-save="mono">흑백만 저장</button><button type="button" class="ps-btn" data-copy>쪽 번호 복사</button><span role="status" aria-live="polite"></span></div>
        </section><ol class="pt-color-pages"></ol>`;
      box.querySelector('ol').append(...pages.map((page, index) => {
        const item = document.createElement('li');
        item.innerHTML = `<button type="button"><span class="pt-thumb"><img alt="" src="${page.picture}"></span><span class="pt-page-name"><b>${index + 1}쪽</b><i></i></span><small></small></button>`;
        item.firstChild.addEventListener('click', () => {
          const { found, colors } = state();
          const next = !colors[index];
          page.fixed = next === found[index].color ? null : next;
          paint();
        });
        return item;
      }));
      box.addEventListener('click', event => {
        const button = event.target.closest('button');
        if (!button) return;
        const { only: show, save } = button.dataset;
        if (show) { only = show; shown = null; paint(); }
        if (save) store(save);
        if ('copy' in button.dataset) copy();
        if ('scan' in button.dataset) { panel.field('rule').value = 'scan'; shown = null; paint(); }
      });
      panel.show(box);
    }

    function paint() {
      if (!pages.length) return;
      const box = panel.result.querySelector('.pt-color');
      if (!box) return;
      const now = state();
      const { duplex, colors, withColor } = now;
      const groups = { all: pages.map((_, index) => index), color: now.color, mono: now.mono };
      const names = { all: '전체', color: '컬러', mono: '흑백' };
      const blank = now.mono.filter(index => !pages[index].ink).length;
      for (const [key, list] of Object.entries(groups)) {
        const button = box.querySelector(`[data-only="${key}"]`);
        const more = duplex ? `${list.length.toLocaleString('ko-KR')}쪽` : key === 'mono' && blank ? `빈 쪽 ${blank}쪽 포함` : '';
        button.innerHTML = `<span>${names[key]}</span><strong>${count(list, duplex)}</strong><small>${more}</small>`;
        button.className = key;
        button.setAttribute('aria-pressed', String(only === key));
      }
      for (const key of ['color', 'mono']) {
        box.querySelector(`[data-list="${key}"]`).textContent = groups[key].length ? `${ranges(groups[key], '~')}쪽` : '없음';
        box.querySelector(`[data-save="${key}"]`).disabled = !groups[key].length;
      }
      const cost = price(now.color.length, now.mono.length, amount('colorPrice'), amount('monoPrice'), Math.max(1, Math.floor(amount('copies'))));
      const priceRow = box.querySelector('[data-price]');
      priceRow.hidden = !cost;
      if (cost) priceRow.lastElementChild.textContent = cost.copies > 1 ? `1부 ${won(cost.one)}, ${cost.copies.toLocaleString('ko-KR')}부 ${won(cost.all)}` : won(cost.one);

      // 쪽 대부분에 옅은 색이 깔려 있으면 종이 색일 수 있다. 바꾸면 몇 쪽이 달라지는지 알려 준다.
      const tinted = now.rule === 'scan' ? 0 : pages.filter((page, index) => page.fixed === null && now.found[index].share > 0.5 && !judge(page, 'scan').color).length;
      const hint = box.querySelector('.pt-color-hint');
      hint.hidden = !tinted;
      hint.firstElementChild.textContent = `바탕에 옅은 색이 깔려 컬러로 센 쪽이 ${tinted}개 있습니다. 스캔한 종이의 색이라면 기준을 ‘스캔한 문서’로 바꾸세요.`;

      // 보고 있는 목록은 분류나 기준을 바꿀 때만 새로 고른다. 누른 쪽이 곧바로 사라지지 않는다.
      shown ??= new Set(groups[only]);
      [...box.querySelector('ol').children].forEach((item, index) => {
        const page = pages[index];
        const mark = colors[index] ? '컬러' : page.ink ? '흑백' : '빈 쪽';
        const share = now.found[index].share * 100;
        const about = page.fixed !== null ? '직접 바꿈' : !colors[index] && withColor[index] ? '같은 장에 컬러 있음' : colors[index] ? `색 ${share < 0.1 ? '0.1% 이하' : `${share.toFixed(1)}%`}` : '';
        item.hidden = !shown.has(index);
        item.className = colors[index] ? 'color' : withColor[index] ? 'with' : '';
        item.querySelector('i').textContent = mark;
        item.querySelector('small').textContent = about;
        item.firstChild.setAttribute('aria-label', `${index + 1}쪽 ${mark}${about ? `, ${about}` : ''}. 누르면 ${colors[index] ? '흑백으로' : '컬러로'} 바꿉니다.`);
      });
    }

    const say = text => { panel.result.querySelector('.pt-color-save [role="status"]').textContent = text; };

    function store(kind) {
      const { duplex, [kind]: list } = state();
      const name = kind === 'color' ? '컬러' : '흑백';
      return panel.work(async () => {
        say(`${name} 쪽을 옮기고 있습니다.`);
        try {
          const output = await window.PdfSuiteTools.takePages(panel.file, list, () => {});
          window.PdfSuiteTools.save(output, `${baseName(panel.file)}_${name}.pdf`);
          say(`${name} ${duplex ? `${count(list, true)}(${list.length}쪽)` : count(list)}을 저장했습니다.`);
        } catch (error) {
          say('');
          throw error;
        }
      });
    }

    async function copy() {
      const { color, mono, duplex } = state();
      const line = (name, list) => `${name} ${count(list, duplex)}${duplex ? `(${list.length}쪽)` : ''}: ${list.length ? ranges(list) : '없음'}`;
      try {
        await navigator.clipboard.writeText([`${panel.file.name} · ${pages.length}쪽${duplex ? ' · 양면' : ''}`, line('컬러', color), line('흑백', mono)].join('\n'));
        say('쪽 번호를 복사했습니다.');
      } catch {
        say('복사하지 못했습니다. 위의 쪽 번호를 끌어서 복사해 주세요.');
      }
    }

    panel.form.addEventListener('input', event => {
      if (event.target === panel.input) return;
      if (['rule', 'sides'].includes(event.target.dataset.opt)) shown = null;
      paint();
    });
  }

  window.PdfColorPagesTool = Object.freeze({ mount, measure, judge, split, ranges, price, rules: RULES });
})();
