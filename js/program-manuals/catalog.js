// 사용설명서 목록. 설명서는 프로그램마다 한 파일이고, 모두 함께 지켜야 할 안내만 여기서 붙인다.
(() => {
  'use strict';
  const COMMON_NOTES = [
    '로그인한 뒤 관리자가 승인한 회원만 쓸 수 있습니다.',
    '서버에서 처리하는 PDF 작업은 서비스 전체를 합쳐 하루 100번이 기본 한도이고, 한국 시간 자정에 다시 채워집니다. 이 컴퓨터 안에서만 처리하는 작업은 세지 않습니다.',
    '서버에 잠시 올린 원본은 작업이 끝나면 지웁니다. 지우지 못한 파일도 24시간, 만든 결과는 1시간이 지나면 정리합니다.'
  ];
  const registry = new Map();

  function register(manual) {
    if (!manual?.id || !manual.name || !manual.updated) throw new TypeError('사용설명서 데이터가 올바르지 않습니다.');
    registry.set(manual.id, Object.freeze({ ...manual, before: Object.freeze([...(manual.before || []), ...COMMON_NOTES]) }));
  }

  window.ProgramManuals = Object.freeze({
    register,
    get: id => registry.get(id) || null,
    all: () => [...registry.values()],
    commonNotes: Object.freeze(COMMON_NOTES)
  });
})();
