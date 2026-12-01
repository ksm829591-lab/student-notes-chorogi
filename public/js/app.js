/**
 * 초록이노트 시작점
 * ------------------------------------------------------------
 * 1) 데이터 계층(Firebase 또는 데모)을 준비하고
 * 2) 로그인 상태를 확인해서
 * 3) 역할(교사/학생)에 맞는 화면으로 보냅니다.
 *
 * 화면 주소는 # 뒤에 붙습니다. (예: #/kid/write, #/teacher/students)
 *  - 로그인 안 함 : #/welcome, #/teacher-login, #/setup
 *  - 학생         : #/kid, #/kid/write, #/kid/records, #/kid/record/{id}
 *  - 교사         : #/teacher/dashboard, #/teacher/students, #/teacher/observations, #/teacher/export
 */
import { initApi, api } from './api/index.js';
import { setOutboxSession } from './outbox.js';
import { toast, errorMessage, toDate, esc } from './ui.js';
import { renderWelcome, renderTeacherLogin, renderSetup } from './views-public.js';
import { renderKidHome } from './kid/home.js';
import { renderKidWrite } from './kid/write.js';
import { renderKidRecords, renderKidRecordDetail } from './kid/records.js';
import { renderDashboard } from './teacher/dashboard.js';
import { renderStudents } from './teacher/students.js';
import { renderObservations } from './teacher/observations.js';
import { renderExport } from './teacher/export.js';

const root = document.getElementById('app');
const STUDENT_CACHE_KEY = 'chorogi-student-cache';

/** 화면들이 함께 쓰는 상태 */
export const ctx = {
  session: null,   // 로그인 정보 { uid, role, studentId, ... }
  student: null,   // 학생일 때 본인 학생 문서
  authReady: false,
  blocked: false,  // 계정이 비활성화되어 쫓겨났는지
  authError: null,
};

let cleanup = null;
let stopStudentWatch = null;
let renderSeq = 0;

function parseHash() {
  const h = location.hash.replace(/^#\/?/, '');
  const [path = '', qs = ''] = h.split('?');
  return { path, parts: path.split('/').filter(Boolean), query: new URLSearchParams(qs) };
}

/** 다른 화면으로 이동 */
export function go(path) {
  if (location.hash === `#/${path}`) render(); else location.hash = `#/${path}`;
}

function pickView(parts) {
  const [a, b, c] = parts;
  if (a === 'welcome') return renderWelcome;
  if (a === 'teacher-login') return renderTeacherLogin;
  if (a === 'setup') return renderSetup;
  if (a === 'kid') {
    if (b === 'write') return renderKidWrite;
    if (b === 'records') return renderKidRecords;
    if (b === 'record' && c) return renderKidRecordDetail;
    return renderKidHome;
  }
  if (a === 'teacher') {
    return { students: renderStudents, observations: renderObservations, export: renderExport }[b] || renderDashboard;
  }
  return renderWelcome;
}

/** 현재 주소에 맞는 화면 그리기 (권한에 맞지 않으면 알맞은 곳으로 이동) */
async function render() {
  if (!ctx.authReady) return;
  const route = parseHash();
  const first = route.parts[0] || '';
  const s = ctx.session;
  if (!s && !['welcome', 'teacher-login', 'setup'].includes(first)) return go('welcome');
  if (s?.role === 'student' && first !== 'kid') return go('kid');
  if (s && s.role !== 'student' && first !== 'teacher') return go('teacher/dashboard');

  if (cleanup) { try { await cleanup(); } catch { /* 무시 */ } cleanup = null; }
  const seq = ++renderSeq;
  try {
    const c = await pickView(route.parts)(root, { ...ctx, route, go, ctx });
    if (seq === renderSeq) cleanup = typeof c === 'function' ? c : null;
    else if (typeof c === 'function') c();
  } catch (e) {
    console.error(e);
    root.innerHTML = `<div class="fatal"><h2>화면을 여는 중 문제가 생겼어요</h2><p>${esc(errorMessage(e))}</p>
      <button class="btn btn-primary" onclick="location.reload()">다시 시도</button></div>`;
  }
  window.scrollTo(0, 0);
}

/** 학생 계정이 비활성화되었거나 원격 로그아웃된 경우 */
async function kickStudent() {
  stopStudentWatch?.(); stopStudentWatch = null;
  ctx.blocked = true;
  localStorage.removeItem(STUDENT_CACHE_KEY);
  await api.signOut();
}

/** 학생 본인 문서를 감시해서 계정 상태 변화를 바로 반영 */
function watchStudent(session) {
  let started = false;
  const start = () => { if (!started) { started = true; ctx.authReady = true; render(); } };

  // 인터넷이 없어도 아이가 앱을 쓸 수 있도록, 마지막으로 확인한 학생 정보를 사용
  const fallback = setTimeout(() => {
    try {
      const cached = JSON.parse(localStorage.getItem(STUDENT_CACHE_KEY));
      if (cached?.studentId === session.studentId) ctx.student = cached;
    } catch { /* 무시 */ }
    start();
  }, 4000);

  stopStudentWatch = api.watchStudent(session.studentId, (st, err) => {
    if (err) {
      // 권한 오류 = 계정이 막힌 것. 네트워크 오류는 무시(오프라인 사용 허용)
      if (String(err.code).includes('permission-denied')) { clearTimeout(fallback); kickStudent(); }
      return;
    }
    const revokedAt = toDate(st?.sessionsRevokedAt)?.getTime() || 0;
    if (!st || !st.isActive || revokedAt > session.authTime) { clearTimeout(fallback); kickStudent(); return; }
    ctx.student = st;
    try { localStorage.setItem(STUDENT_CACHE_KEY, JSON.stringify({ studentId: st.studentId, name: st.name, profileImage: st.profileImage })); } catch { /* 무시 */ }
    clearTimeout(fallback);
    if (!started) start();
    else document.querySelectorAll('[data-student-name]').forEach((el) => { el.textContent = st.name; });
  });
}

async function boot() {
  try {
    await initApi();
  } catch (e) {
    console.error(e);
    root.innerHTML = `<div class="fatal"><h2>초록이노트를 시작할 수 없어요</h2>
      <p>인터넷 연결 또는 Firebase 설정(js/config.js)을 확인해 주세요.</p><p class="muted">${esc(errorMessage(e))}</p>
      <button class="btn btn-primary" onclick="location.reload()">다시 시도</button></div>`;
    return;
  }

  api.onAuth((session) => {
    stopStudentWatch?.(); stopStudentWatch = null;
    if (session?.error) {
      ctx.authError = session.error;
      toast(errorMessage(session.error), 'error', 6000);
      session = null;
    }
    ctx.session = session;
    ctx.student = null;
    setOutboxSession(session);
    if (session?.role === 'student') { ctx.blocked = false; watchStudent(session); }
    else { ctx.authReady = true; render(); }
  });

  window.addEventListener('hashchange', render);
}

boot();
