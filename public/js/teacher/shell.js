/**
 * 교사용 화면 공통 틀(왼쪽 메뉴 + 본문) 과 데이터 캐시
 */
import { api } from '../api/index.js';
import { DEMO_MODE } from '../config.js';
import { $, esc, setTheme, confirmModal } from '../ui.js';
import { icon } from '../lib/art.js';

const NAV = [
  ['dashboard', 'grid', '대시보드'],
  ['students', 'users', '학생 관리'],
  ['observations', 'book', '관찰일지'],
  ['export', 'download', '데이터 다운로드'],
];

/** 교사 화면 틀을 그리고, 본문 영역 요소를 돌려줍니다. */
export function teacherShell(root, session, active) {
  setTheme('teacher');
  const navLinks = NAV.map(([k, ic, label]) =>
    `<a href="#/teacher/${k}" class="${active === k ? 'on' : ''}" ${active === k ? 'aria-current="page"' : ''}>${icon(ic)}<span>${label}</span></a>`).join('');
  root.innerHTML = `
    ${DEMO_MODE ? '<div class="demo-banner">데모 모드 · 데이터는 이 브라우저에만 저장됩니다</div>' : ''}
    <div class="t-layout">
      <aside class="t-side">
        <div class="t-brand"><span class="brand-mark">${icon('leaf', 20)}</span>
          <div><strong>초록이노트</strong><small>교사용 관리</small></div></div>
        <nav class="t-nav">${navLinks}</nav>
        <div class="t-user">
          <div class="t-user-info"><b>${esc(session.name || '선생님')}</b><small>${esc(session.email || '')}</small></div>
          <button class="btn-icon" data-logout title="로그아웃" aria-label="로그아웃">${icon('logout')}</button>
        </div>
      </aside>
      <div class="t-main">
        <header class="t-mobile-top">
          <div class="t-brand"><span class="brand-mark">${icon('leaf', 18)}</span><strong>초록이노트</strong></div>
          <button class="btn-icon" data-logout aria-label="로그아웃">${icon('logout')}</button>
        </header>
        <main class="t-content" id="tContent"><div class="t-loading"><span class="spinner"></span> 불러오는 중…</div></main>
      </div>
      <nav class="t-tabbar">${navLinks}</nav>
    </div>`;
  root.querySelectorAll('[data-logout]').forEach((b) => {
    b.onclick = async () => {
      if (await confirmModal('로그아웃할까요?', { okLabel: '로그아웃' })) { invalidateTeacherData(); api.signOut(); }
    };
  });
  return $('#tContent', root);
}

/* ---------------- 데이터 캐시 ----------------
 * 교사 화면끼리 이동할 때마다 다시 불러오지 않도록 잠시 기억합니다.
 */
let cache = null;
let cacheAt = 0;

export async function loadTeacherData(force = false) {
  if (cache && !force && Date.now() - cacheAt < 60000) return cache;
  const [classes, students, observations] = await Promise.all([
    api.listClasses(), api.listStudents(), api.listTeacherObservations(),
  ]);
  classes.sort((a, b) => String(a.className).localeCompare(String(b.className), 'ko'));
  students.sort((a, b) => String(a.name).localeCompare(String(b.name), 'ko'));
  cache = {
    classes, students, observations,
    classMap: new Map(classes.map((c) => [c.classId || c.id, c])),
    studentMap: new Map(students.map((s) => [s.studentId || s.id, s])),
  };
  cacheAt = Date.now();
  return cache;
}

export function invalidateTeacherData() { cache = null; }

/** 학급 선택값 기억 */
export const prefs = {
  get classId() { return localStorage.getItem('chorogi-t-class') || ''; },
  set classId(v) { localStorage.setItem('chorogi-t-class', v || ''); },
};

export function emptyState(title, desc, actionHtml = '') {
  return `<div class="empty"><div class="empty-ico">${icon('leaf', 28)}</div><h3>${esc(title)}</h3><p>${esc(desc)}</p>${actionHtml}</div>`;
}
