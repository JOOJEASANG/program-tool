// 인쇄 문제 고치기: 고를 항목을 받아 서버에서 고치고, 고치기 전후를 나란히 보여 준 뒤 확인을 받고 저장한다.
// 모든 항목은 쪽을 이미지로 다시 만든다. 그래서 확인 표시를 하기 전에는 저장할 수 없다.
(() => {
  'use strict';
  const { create, openPdf, esc, baseName } = window.PdfToolPanel;
  const jobs = window.PdfServerJobs;

  // [이름표, 제목, 설명, 관련 검사 항목, 저장 전에 알릴 점]
  const FIXES = [
    ['cmyk', '인쇄 색상(CMYK)으로 바꾸기', '화면용 색(RGB)을 인쇄용 색으로 바꿉니다.', 'color_mode', '일반 인쇄 기준(SWOP)으로 바꿨습니다. 인쇄소마다 색이 조금 다를 수 있으니 시험 인쇄로 확인하세요.'],
    ['font', '글꼴 모양 굳히기', '없는 글꼴이 다른 글꼴로 바뀌지 않게 합니다.', 'font_embed', '지금 보이는 글자 모양을 그대로 굳혔습니다.'],
    ['flatten', '투명 효과 합치기', '그림자·투명 효과가 다르게 찍히는 일을 줄입니다.', 'transparency', '투명 효과를 흰 바탕에 합쳤습니다.'],
    ['bleed', '도련 3mm 만들기', '가장자리 색을 바깥으로 3mm 늘립니다.', 'bleed', '가장자리의 색을 늘린 것이라 글자나 무늬가 끝에 닿은 곳은 확인이 필요합니다.'],
    ['margin', '안쪽 여백 3mm 만들기', '쪽 전체를 조금 줄여 글자가 잘리지 않게 합니다.', 'safe_margin', '쪽 전체를 줄였으므로 글자와 그림의 크기도 조금 작아졌습니다.'],
    ['sharp', '흐린 그림 또렷하게', '해상도가 낮은 그림을 조금 선명하게 합니다.', 'dpi', '선명해 보이게만 합니다. 원래 없던 세밀함은 살아나지 않습니다.']
  ];
  const WORD = { pass: '정상', warning: '확인', fail: '문제' };

  function settings(panel) {
    const on = name => panel.value(name);
    return {
      convert_cmyk: on('cmyk'), protect_fonts: on('font'), flatten_transparency: on('flatten'),
      add_bleed_mm: on('bleed') ? 3 : 0, safe_margin_mm: on('margin') ? 3 : 0, enhance_sharpness: on('sharp'),
      render_dpi: Number(panel.value('dpi'))
    };
  }

  async function drawPage(doc, number, canvas) {
    const page = await doc.getPage(number);
    const base = page.getViewport({ scale: 1 });
    const view = page.getViewport({ scale: 760 / Math.max(base.width, base.height) });
    canvas.width = Math.round(view.width);
    canvas.height = Math.round(view.height);
    await page.render({ canvasContext: canvas.getContext('2d', { alpha: false }), viewport: view, background: '#fff' }).promise;
  }

  function mount(host) {
    let docs = [];
    const drop = () => { docs.forEach(doc => doc.destroy()); docs = []; };
    const panel = create(host, {
      limit: '500MB까지 됩니다.', run: '고친 결과 보기',
      fields: `<h3>고칠 항목</h3><div class="pt-choices">${FIXES.map(([id, title, text]) => `<label class="pt-check"><input data-opt="${id}" type="checkbox"><span><b>${title}</b><small>${text}</small></span></label>`).join('')}</div>
        <label class="pt-field"><span>해상도</span><select data-opt="dpi"><option value="200">200dpi 빠르게</option><option value="300" selected>300dpi 인쇄용</option><option value="400">400dpi 아주 선명</option></select></label>`,
      note: '고친 PDF는 쪽 전체가 이미지로 바뀌어 글자를 고르거나 고칠 수 없습니다. 원본은 따로 보관해 주세요.',
      empty: ['고치기 전과 후를 나란히 보여 드립니다', '결과를 확인한 뒤에 저장합니다. 무엇이 문제인지 모르면 ‘PDF 검사’를 먼저 해 보세요.'],
      ready: current => FIXES.some(([id]) => current.value(id)),
      onFiles: drop,
      onRun: run
    });

    async function run() {
      drop();
      const file = panel.file;
      const params = settings(panel);
      panel.progress(null, '원본을 먼저 검사하고 있습니다.');
      const before = await window.apiPreflightCheck(file).catch(() => null);
      const fixed = await jobs.toBlob(await jobs.run('auto-fix', file, params, panel.progress));
      panel.progress(null, '고친 파일을 다시 검사하고 있습니다.');
      const after = await window.apiPreflightCheck(new File([fixed], 'fixed.pdf', { type: 'application/pdf' })).catch(() => null);
      docs = [await openPdf(file), await openPdf(fixed)];
      show(file, fixed, before, after);
    }

    function show(file, fixed, before, after) {
      const chosen = FIXES.filter(([id]) => panel.value(id));
      const state = (report, id) => WORD[(report?.checks || []).find(item => item.id === id)?.severity] || '검사 못 함';
      const pages = docs[0].numPages;
      panel.show(`<div class="pt-compare">
        <header><strong>고치기 전과 후</strong>${pages > 1 ? `<div class="ps-group"><button type="button" class="ps-icon" data-page="-1" aria-label="이전 쪽">‹</button><span>1 / ${pages}</span><button type="button" class="ps-icon" data-page="1" aria-label="다음 쪽">›</button></div>` : ''}</header>
        <div class="pt-pair"><figure><canvas></canvas><figcaption>고치기 전</figcaption></figure><figure><canvas></canvas><figcaption>고친 뒤</figcaption></figure></div>
        <ul class="pt-changes">${chosen.map(([, title, , check, warning]) => `<li><b>${title}</b><span>${state(before, check)} → ${state(after, check)}</span><small>${esc(warning)}</small></li>`).join('')}</ul>
        <footer><label class="pt-check"><input type="checkbox" data-confirm><span>고친 모습을 확인했습니다. 인쇄하기 전에 시험 인쇄를 하겠습니다.</span></label><button type="button" class="ps-btn ps-navy" data-save disabled>고친 PDF 저장</button></footer></div>`);
      const box = panel.result.firstElementChild;
      const canvases = box.querySelectorAll('canvas');
      const [previous, next] = box.querySelectorAll('[data-page]');
      const saveButton = box.querySelector('[data-save]');
      let page = 1;
      const draw = () => {
        if (previous) {
          previous.disabled = page <= 1;
          next.disabled = page >= pages;
          box.querySelector('.ps-group span').textContent = `${page} / ${pages}`;
        }
        return Promise.all(docs.map((doc, index) => drawPage(doc, Math.min(page, doc.numPages), canvases[index]))).catch(error => panel.status(error.message, true));
      };
      box.querySelectorAll('[data-page]').forEach(button => button.addEventListener('click', () => { page += Number(button.dataset.page); draw(); }));
      box.querySelector('[data-confirm]').addEventListener('change', event => { saveButton.disabled = !event.target.checked; });
      saveButton.addEventListener('click', () => {
        window.PdfSuiteTools.save(fixed, `${baseName(file)}_인쇄용.pdf`);
        panel.status('고친 PDF를 저장했습니다.');
      });
      panel.status('여러 쪽을 넘겨 보고 저장해 주세요.');
      draw();
    }
  }

  window.PdfPrintFixTool = Object.freeze({ mount });
})();
