/* 표지 디자인 제작 — AI에게는 배경 그림만 맡깁니다. 문구는 분위기 참고용으로만 보내고, 요소는 바꾸지 않습니다. */
(() => {
  'use strict';
  const CS = window.CoverStudio = window.CoverStudio || {};
  const M = CS.model;
  const PATH = '/api/preflight/ai-design-maker/cover-background';
  // Hosting 중계는 60초에 끊기므로 오래 걸리는 그림 생성은 함수 주소로 직접 보냅니다.
  const DIRECT_ORIGIN = 'https://api-7a5qpwzezq-uc.a.run.app';
  const PRESETS = {
    report: ['보고서', '세련된 현대 보고서 표지입니다. 밝은 바탕을 유지하되 색을 지나치게 희석하지 말고 중채도의 블루·딥티얼·코발트·슬레이트 계열 포인트로 명확한 대비를 주세요. 에디토리얼 그리드, 큰 면 분할, 얇은 프레임, 정돈된 이미지 영역 중 한두 가지를 골라 전문 출판물처럼 구성하세요.'],
    admin: ['행정', '업무·행정 문서에 맞는 신뢰감 있는 표지입니다. 화이트·라이트그레이 바탕과 네이비·블루그레이·딥티얼의 또렷한 포인트, 정돈된 구획과 얇은 라인을 사용하세요. 흔한 파란 물결이나 낡은 관공서 느낌은 피하세요.'],
    public: ['공공기관', '공공기관·정책자료 표지입니다. 박물관·공공디자인 기관의 현대 출판물처럼 신뢰성과 공공성을 유지하고, 절제된 네이비·청록·블루·그린 계열과 구조적 그리드, 지역·시민성을 암시하는 상징을 사용하세요. 흔한 클립아트는 피하세요.'],
    proposal: ['제안서', '프리미엄 사업 제안서 표지입니다. 화이트 또는 차콜·딥블루 바탕에 코발트·에메랄드·시안 같은 선명한 포인트, 대각선 분할과 강한 에디토리얼 프레임, 깊이 있는 구성을 사용하세요. 너무 연하거나 밋밋하지 않게 하세요.'],
    event: ['행사', '행사·포럼·컨퍼런스 표지입니다. 포스터처럼 리듬감 있고 시선을 끄는 구성과 블루·퍼플·코랄·오렌지 등 세련된 중채도 포인트, 빛·움직임·공간감을 사용하세요.'],
    workbook: ['문제집', '문제집·워크북 표지입니다. 학습용으로 명확하고 정돈된 인상을 주고, 노트·격자·학습 구조를 떠올리게 하는 시각 요소를 현대적으로 사용하세요. 밝은 배경과 선명한 블루·그린·오렌지 포인트로, 학생 친화적이지만 유치하지 않게 하세요.'],
    education: ['자료집', '교육자료집·사례집 표지입니다. 따뜻함과 전문성을 함께 살리고 책·배움·성장·협업·지역공동체를 떠올리게 하는 일러스트나 에디토리얼 구성을 사용하세요. 민트·블루·그린·오렌지 계열을 너무 흐리지 않게 쓰고, 어린이용 만화처럼 보이지 않게 하세요.'],
    other: ['자유', '특정 문서 유형에 제한되지 않는 표지입니다. 사용자 요청을 가장 우선해서 해석하고 내용에 맞는 사진·일러스트·도형 구성을 고르세요. 정해진 보고서 틀에 억지로 맞추지 마세요.']
  };
  const TITLE = {
    auto: 'Reserve clean low-detail space for typography.',
    top: 'Reserve large uncluttered LOW-DETAIL space for typography at the TOP.',
    middle: 'Reserve large uncluttered LOW-DETAIL space for typography in the MIDDLE.',
    bottom: 'Reserve large uncluttered LOW-DETAIL space for typography at the BOTTOM.'
  };

  function facesFor(target) { return target === 'spread' ? M.FACES : [target]; }
  async function buildRequest(doc) {
    const {ai, spec} = doc, geo = M.geometry(spec), target = ai.target, preset = PRESETS[ai.preset] || PRESETS.other;
    const words = doc.items.filter(i => i.type === 'text' && !i.hidden && facesFor(target).includes(i.face))
      .map(i => i.text.trim().replace(/\s+/g, ' ')).filter(Boolean).join(' / ').slice(0, 600);
    const direction = [TITLE[ai.title]];
    const other = target === 'front' ? 'back' : 'front', twin = target !== 'spread' && ai.match && doc.faces[other].art;
    if (twin) {
      const asset = CS.assets.get(twin.asset), before = doc.made.find(m => m.asset === twin.asset);
      if (asset) direction.push(`This cover must look like a pair with the existing ${other.toUpperCase()} cover. Match its palette: ${(await CS.assets.palette(asset)).join(', ')}.`);
      if (before?.request) direction.push('The paired cover was requested as: ' + before.request.slice(0, 500));
      if (target === 'back') direction.push('Keep the back cover calmer than the front and do not repeat its focal subject.');
    }
    return {
      product_type: 'cover', cover_mode: target === 'spread' && !geo.spine ? 'front_back' : target,
      quality_mode: ai.quality, trim_width_mm: spec.w, trim_height_mm: spec.h, spine_mm: geo.spine, wing_mm: 0, bleed_mm: spec.bleed,
      preset_name: preset[0], style_request: preset[1], additional_prompt: ai.request.trim().slice(0, 2000),
      visual_direction: direction.join('\n').slice(0, 2000),
      theme_context: words ? '표지 문구의 의미 참고(그림 안에 글자로 그리지 않음): ' + words : ''
    };
  }
  function supported(doc) {
    const geo = M.geometry(doc.spec), r = doc.ai.target === 'spread' ? geo.work : M.viewRegion(geo, doc.ai.target);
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
  CS.ai = {PRESETS, buildRequest, supported, generate, facesFor};
})();
