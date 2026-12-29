/* 표지 디자인 제작 — AI에게는 배경 그림만 맡깁니다. 문구는 분위기 참고용으로만 보내고, 요소는 바꾸지 않습니다. */
(() => {
  'use strict';
  const CS = window.CoverStudio = window.CoverStudio || {};
  const M = CS.model;
  const PATH = '/api/preflight/ai-design-maker/cover-background';
  // Hosting 중계는 60초에 끊기므로 오래 걸리는 그림 생성은 함수 주소로 직접 보냅니다.
  const DIRECT_ORIGIN = 'https://api-7a5qpwzezq-uc.a.run.app';
  // 기본 스타일은 방향을 제안할 뿐입니다. 구체적인 색·소재·수치·금지는 사용자 요청을 따릅니다.
  const PRESETS = {
    minimal: ['심플', '스위스 편집 디자인과 미술관 도록처럼 절제된 표지. 큰 여백, 한두 개의 명확한 색면, 정확한 경계, 정교한 비대칭 균형. 명시된 색·위치·크기·개수를 엄격히 지키고 요청하지 않은 무늬, 아이콘, 그림자, 3D, 반짝임을 추가하지 않습니다.'],
    report: ['보고서', '전문 출판 편집 디자인처럼 정돈된 그리드, 명확한 색 대비와 읽기 편한 제목 공간. 절제된 색면 및 가는 선을 우선하며, 판에 박힌 파란 물결, 반복 아이콘, 장식성 그래프는 피합니다. 요청 색상과 정보 위계를 우선합니다.'],
    admin: ['행정', '업무·행정 문서의 신뢰성, 명료한 구획과 충분한 여백을 우선합니다. 차분한 기본색과 한 가지 강조색만 사용하며, 정형적인 관공서 클립아트나 과장된 프레임은 피합니다.'],
    public: ['공공기관', '현대 공공디자인 출판물의 공신력, 접근성, 지역성. 안정된 기하학적 편집 구조와 절제된 시각적 은유를 사용하고 실제 기관 로고, 픽토그램 반복, 가짜 지도 글자는 제외합니다.'],
    proposal: ['제안서', '회사 소개서와 프리미엄 제안서처럼 명료한 시각 위계와 과감하되 절제된 대비. 정밀한 면 분할이나 단일 주제 사진을 선택하고 과도한 입체 효과·기술 클립아트·빛 번짐은 피합니다.'],
    event: ['행사', '포럼·컨퍼런스·공연에 맞는 리듬감 있는 편집 디자인. 단일 초점, 균형 잡힌 큰 그래픽과 충분한 제목 여백을 유지하고 필요하지 않은 축제 장식, 무대 목업, 가짜 글자를 넣지 않습니다.'],
    workbook: ['문제집', '학습용 교재의 명료함과 정돈된 구조. 주제와 연결되는 한 개의 현대적 시각 은유, 선명한 색과 충분한 문구 공간. 유아용 캐릭터처럼 보이지 않게 합니다.'],
    education: ['자료집', '교육·사례집의 따뜻함과 전문성을 함께 표현합니다. 배움·성장·협업의 주제를 단순하고 세련된 시각 소재로 연결하고, 문구 영역을 침범하거나 요청하지 않은 인물·장식을 넣지 않습니다.'],
    academic: ['대학·연구', '학술출판·대학 실습 교재의 정확하고 차분한 편집 디자인. 넉넉한 여백, 정돈된 선과 색면, 연구 주제와 연결되는 절제된 그래픽. 불필요한 수식, 문자, 학교 로고, 인물을 넣지 않습니다.'],
    medical: ['보건·간호', '청결하고 전문적인 보건·간호 교육 교재. 밝은 바탕, 부드러운 면 분할과 절제된 포인트, 명확한 제목 공간. 사용자가 요청하지 않은 인물, 신체, 의료기기, 병원 로고, 십자 표식을 넣지 않습니다.'],
    church: ['교회·신앙', '정갈하고 경건한 교회 인쇄물. 차분한 색감, 충분한 문구 여백, 요청에 맞는 절제된 빛·곡선·풍경을 사용합니다. 교회 건물·십자가·꽃 등 종교 장식은 명시적으로 요청한 경우에만 넣습니다.'],
    editorial: ['작품집·도록', '독립 출판과 현대 미술관의 고급 에디토리얼 디자인. 한 점의 주제를 넉넉한 여백으로 보여 주고 소재 자체의 색감과 질감을 살립니다. 가짜 캡션, 로고, 책 목업을 제외합니다.'],
    art: ['감성·일러스트', '고급 일러스트레이션·수채화·종이 콜라주 중 요청에 맞는 매체 하나를 선택합니다. 불필요한 디지털 광택 없이 표현 매체의 자연스러운 질감과 세련된 색 조합, 명료한 주제, 넉넉한 여백을 유지합니다.'],
    photo: ['사진·자연', '출판용 에디토리얼 사진처럼 실제적이고 자연스러운 빛, 부드러운 명암, 정확한 구도. 요청한 주요 피사체만 보여 주고 글자·간판·불필요한 인물·과한 HDR·렌즈 플레어는 피합니다.'],
    other: ['자유', '특정 문서 유형에 제한되지 않는 표지입니다. 사용자 요청을 가장 우선해서 소재와 매체를 선택하고, 전문 편집 디자인의 비율·여백·시각 위계를 적용합니다. 정해진 형식이나 색상을 강요하지 않습니다.']
  };
  const TITLE = {
    auto: 'Reserve clean low-detail space for typography.',
    top: 'Reserve large uncluttered LOW-DETAIL space for typography at the TOP.',
    middle: 'Reserve large uncluttered LOW-DETAIL space for typography in the MIDDLE.',
    bottom: 'Reserve large uncluttered LOW-DETAIL space for typography at the BOTTOM.'
  };

  /* 책등을 단색으로 칠할 때는 AI에게 앞뒤 두 면만 그리게 합니다. 책등은 그리는 폭을 믿을 수 없어 프로그램이 칠합니다. */
  const paired = (doc, target = doc.ai.target) => target === 'spread' && doc.ai.spine !== 'flow' && M.geometry(doc.spec).spine > 0;
  /* '뒷표지:'처럼 면 이름으로 시작하는 줄은 그 면을 만들 때만 보냅니다. */
  function requestFor(doc) {
    const {target} = doc.ai, text = doc.ai.request.trim(), skip = {front: ['뒷표지', '책등'], back: ['앞표지', '책등'], spread: paired(doc) ? ['책등'] : []}[target];
    const rows = text.split('\n').filter(row => !skip.some(name => new RegExp(`^\\s*${name}\\s*:`).test(row)));
    return (rows.join('\n').trim() || text).slice(0, 2000);
  }
  function facesFor(target) { return target === 'spread' ? M.FACES : [target]; }
  async function buildRequest(doc) {
    if (doc.ai.target === 'spine') throw new Error('책등은 표지 디자인 고르기에서 정확한 규격으로 적용해 주세요.');
    const {ai, spec} = doc, geo = M.geometry(spec), target = ai.target, pair = paired(doc), preset = PRESETS[ai.preset] || PRESETS.other;
    const words = doc.items.filter(i => i.type === 'text' && !i.hidden && facesFor(target).includes(i.face))
      .map(i => i.text.trim().replace(/\s+/g, ' ')).filter(Boolean).join(' / ').slice(0, 600);
    const direction = [TITLE[ai.title], 'Follow explicit front/back composition, specified proportions, position and exact palette before generic style defaults. If a requested area must be blank, keep it uniformly clean. Do not invent decorative elements. Keep fine edges and smooth gradients free of artifacts.'];
    const other = target === 'front' ? 'back' : 'front', twin = ['front', 'back'].includes(target) && ai.match && doc.faces[other].art;
    if (twin) {
      const asset = CS.assets.get(twin.asset), before = doc.made.find(m => m.asset === twin.asset);
      if (asset) direction.push(`This cover must look like a pair with the existing ${other.toUpperCase()} cover. Match its palette: ${(await CS.assets.palette(asset)).join(', ')}.`);
      if (before?.request) direction.push('The paired cover was requested as: ' + before.request.slice(0, 500));
      if (target === 'back') direction.push('Keep the back cover calmer than the front and do not repeat its focal subject.');
    }
    return {
      product_type: 'cover', cover_mode: target === 'spread' && (pair || !geo.spine) ? 'front_back' : target,
      quality_mode: ai.quality, trim_width_mm: spec.w, trim_height_mm: spec.h, spine_mm: pair ? 0 : geo.spine, wing_mm: 0, bleed_mm: spec.bleed,
      inner_bleed_mm: pair ? M.innerBleed(spec.bleed) : 0,
      preset_name: preset[0], style_request: preset[1], additional_prompt: requestFor(doc),
      visual_direction: direction.join('\n').slice(0, 2000),
      theme_context: words ? '표지 문구의 의미 참고(그림 안에 글자로 그리지 않음): ' + words : ''
    };
  }
  function supported(doc) {
    if (doc.ai.target === 'spine') return false;
    const geo = M.geometry(doc.spec), half = paired(doc) && M.pairBox(geo, 'front');
    const r = half ? {w: half.w * 2, h: half.h} : doc.ai.target === 'spread' ? geo.work : M.viewRegion(geo, doc.ai.target);
    return r.w / r.h >= 1 / 3 && r.w / r.h <= 3;
  }
  const deployed = host => host === 'program-tool.web.app' || host === 'program-tool.firebaseapp.com' || (host.startsWith('program-tool--') && host.endsWith('.web.app'));

  async function generate(doc) {
    const user = window.auth?.currentUser;
    if (!user) throw new Error('로그인이 필요합니다. 다시 로그인해 주세요.');
    const body = JSON.stringify(await buildRequest(doc)), token = await user.getIdToken();
    let response;
    try {
      response = await fetch((deployed(location.hostname) ? DIRECT_ORIGIN : '') + PATH, {
        method: 'POST', headers: {Authorization: 'Bearer ' + token, 'Content-Type': 'application/json'}, body
      });
    } catch (_) { throw new Error('AI 서버에 연결하지 못했습니다. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.'); }
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new Error(data?.detail || `AI 디자인을 만들지 못했습니다. 잠시 후 다시 시도해 주세요. (${response.status})`);
    if (!data?.image_base64) throw new Error('AI 디자인 결과가 비어 있습니다. 다시 시도해 주세요.');
    const raw = atob(data.image_base64), bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    return new Blob([bytes], {type: 'image/png'});
  }
  CS.ai = {PRESETS, buildRequest, paired, supported, generate, facesFor};
})();
