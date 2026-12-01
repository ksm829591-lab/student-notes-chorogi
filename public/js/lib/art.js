/**
 * 그림 자원: 아동용 마스코트 '초록이', 자연 배경, 교사용 선 아이콘
 * (모두 직접 그린 SVG 라서 외부 이미지가 필요 없습니다)
 */

/** 초록이 마스코트 (새싹 캐릭터). mood: 'happy' | 'wow' | 'sad' */
export function mascot(size = 120, mood = 'happy') {
  const mouth = {
    happy: '<path d="M50 85 Q60 95 70 85" stroke="#24331F" stroke-width="4" fill="none" stroke-linecap="round"/>',
    wow: '<ellipse cx="60" cy="88" rx="6" ry="7" fill="#24331F"/>',
    sad: '<path d="M50 91 Q60 83 70 91" stroke="#24331F" stroke-width="4" fill="none" stroke-linecap="round"/>',
  }[mood];
  return `<svg class="mascot" viewBox="0 0 120 120" width="${size}" height="${size}" aria-hidden="true">
    <g class="mascot-leaves">
      <path d="M60 34 C 58 22, 50 14, 36 12 C 38 25, 47 33, 60 34Z" fill="#8EE065"/>
      <path d="M60 34 C 62 20, 72 12, 88 12 C 86 26, 75 34, 60 34Z" fill="#4CB944"/>
      <path d="M60 33 V 44" stroke="#3E8E2A" stroke-width="4" stroke-linecap="round"/>
    </g>
    <ellipse cx="60" cy="78" rx="38" ry="33" fill="#5CC23E"/>
    <ellipse cx="60" cy="84" rx="26" ry="18" fill="#A6E88A" opacity=".45"/>
    <circle cx="47" cy="74" r="5" fill="#24331F"/><circle cx="73" cy="74" r="5" fill="#24331F"/>
    <circle cx="48.6" cy="72.4" r="1.7" fill="#fff"/><circle cx="74.6" cy="72.4" r="1.7" fill="#fff"/>
    ${mouth}
    <circle cx="38" cy="85" r="5" fill="#FF9AA2" opacity=".75"/><circle cx="82" cy="85" r="5" fill="#FF9AA2" opacity=".75"/>
  </svg>`;
}

/** 아동용 화면 아래쪽 언덕과 풀 배경 */
export function hills() {
  return `<div class="kid-hills" aria-hidden="true">
    <svg viewBox="0 0 1200 220" preserveAspectRatio="none">
      <path d="M0 120 Q 200 40 420 110 T 820 90 T 1200 100 V220 H0Z" fill="#BFEAA8"/>
      <path d="M0 160 Q 260 90 520 150 T 1000 140 T 1200 150 V220 H0Z" fill="#8FD873"/>
    </svg>
    <span class="deco d1">🌼</span><span class="deco d2">🌷</span><span class="deco d3">🍀</span><span class="deco d4">🌱</span>
  </div>`;
}

/** 교사용 선 아이콘 (24x24) */
const PATHS = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>',
  plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
  search: '<circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4h6v2"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  power: '<path d="M18.36 6.64a9 9 0 1 1-12.73 0"/><line x1="12" y1="2" x2="12" y2="12"/>',
  sparkle: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
  leaf: '<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/>',
  mic: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10v1a7 7 0 0 0 14 0v-1"/><line x1="12" y1="18" x2="12" y2="22"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>',
  logoutDevice: '<rect x="5" y="2" width="14" height="20" rx="2"/><line x1="12" y1="18" x2="12.01" y2="18"/>',
  menu: '<line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/>',
  x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
};

export function icon(name, size = 18) {
  return `<svg class="ico" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name] || ''}</svg>`;
}
