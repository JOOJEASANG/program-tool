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
  const DESIGNS = [...CS.designSets].sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group));

  CS.designList = {GROUPS, PALETTES, DESIGNS};
})();
