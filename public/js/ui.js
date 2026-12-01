/**
 * 화면 공통 도우미 함수 모음
 * - 선택자, HTML 이스케이프(보안), 날짜 표시, 토스트 알림, 모달 팝업 등
 */

export const $ = (sel, el = document) => el.querySelector(sel);
export const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];

/**
 * 사용자가 입력한 글자를 HTML 에 넣기 전에 반드시 거쳐야 하는 함수.
 * <script> 같은 코드가 실행되지 않도록 특수문자를 바꿉니다.
 */
export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

/** Firestore Timestamp / Date / 숫자 / 문자열을 모두 Date 로 바꿉니다. */
export function toDate(v) {
  if (!v) return null;
  if (v instanceof Date) return v;
  if (typeof v.toDate === 'function') return v.toDate();
  if (typeof v === 'number' || typeof v === 'string') return new Date(v);
  if (v.seconds != null) return new Date(v.seconds * 1000);
  return null;
}

const pad = (n) => String(n).padStart(2, '0');

/**
 * 날짜를 보기 좋게 표시
 * mode: 'date' | 'datetime' | 'kid' | 'time' | 'iso' | 'isoDateTime' | 'compact'
 */
export function fmtDate(v, mode = 'date') {
  const d = toDate(v);
  if (!d || Number.isNaN(d.getTime())) return '';
  const days = ['일', '월', '화', '수', '목', '금', '토'];
  switch (mode) {
    case 'kid': return `${d.getMonth() + 1}월 ${d.getDate()}일 ${days[d.getDay()]}요일`;
    case 'time': return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    case 'datetime': return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    case 'iso': return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    case 'isoDateTime': return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
    case 'compact': return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
    default: return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())} (${days[d.getDay()]})`;
  }
}

/** 일정 시간 동안 연속 호출을 하나로 묶습니다. (자동 저장 등에 사용) */
export function debounce(fn, ms = 400) {
  let t;
  const wrapped = (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
  wrapped.flush = (...args) => { clearTimeout(t); return fn(...args); };
  wrapped.cancel = () => clearTimeout(t);
  return wrapped;
}

/** 고유 ID 생성 (관찰일지 중복 저장 방지에 사용) */
export function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Blob(사진/음성 파일)을 base64 문자열로 변환 */
export function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] || '');
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

/** 화면 테마 전환: 'kid' 또는 'teacher' */
export function setTheme(theme) {
  document.body.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', theme === 'teacher' ? '#2F5D46' : '#4CB944');
}

/** 오류 객체를 사람이 읽을 수 있는 문장으로 */
export function errorMessage(e) {
  if (!e) return '알 수 없는 오류가 발생했어요.';
  const code = e.code || '';
  const map = {
    'auth/invalid-credential': '이메일 또는 비밀번호가 올바르지 않습니다.',
    'auth/wrong-password': '이메일 또는 비밀번호가 올바르지 않습니다.',
    'auth/user-not-found': '등록되지 않은 이메일입니다.',
    'auth/email-already-in-use': '이미 가입된 이메일입니다.',
    'auth/weak-password': '비밀번호는 6자 이상이어야 합니다.',
    'auth/invalid-email': '이메일 형식이 올바르지 않습니다.',
    'auth/popup-closed-by-user': '로그인 창이 닫혔습니다.',
    'auth/network-request-failed': '인터넷 연결을 확인해 주세요.',
    'auth/user-disabled': '사용이 중지된 계정입니다. 선생님께 문의해 주세요.',
    'auth/too-many-requests': '시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.',
    'permission-denied': '권한이 없습니다.',
    'unavailable': '서버에 연결할 수 없습니다. 인터넷 연결을 확인해 주세요.',
    'internal': '서버에서 문제가 생겼습니다. 잠시 후 다시 시도해 주세요.',
    'deadline-exceeded': '응답이 늦어지고 있습니다. 잠시 후 다시 시도해 주세요.',
    'unauthenticated': '로그인이 필요합니다.',
  };
  const short = code.replace(/^functions\//, '').replace(/^firestore\//, '').replace(/^auth\//, 'auth/');
  const msg = String(e.message || '').trim();
  // 서버가 보낸 한글 안내문이 있으면 그대로, 영어 코드만 있으면 우리말로 바꿔 보여줍니다.
  const meaningful = msg && msg.toLowerCase() !== short && !/^[a-z-]+$/.test(msg) && !/^Firebase:/.test(msg);
  if (meaningful && !map[code]) return msg;
  return map[code] || map[short] || msg || String(e);
}

/** 네트워크 문제로 실패한 것인지 판단 (재시도 여부 결정) */
export function isNetworkError(e) {
  const c = String(e?.code || '');
  return !navigator.onLine || /unavailable|network|deadline|internal|failed-precondition-offline/.test(c)
    || /Failed to fetch|NetworkError|network/i.test(String(e?.message || ''));
}

/* ---------------- 토스트 알림 ---------------- */
export function toast(message, type = 'info', ms = 2800) {
  const root = document.getElementById('toast-root');
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.setAttribute('role', type === 'error' ? 'alert' : 'status');
  el.textContent = message;
  root.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 300); }, ms);
}

/* ---------------- 모달 팝업 ----------------
 * openModal({ title, html, actions:[{label, value, variant, onClick}] })
 * - onClick(모달요소) 이 false 를 돌려주면 창을 닫지 않습니다. (입력값 검사용)
 * - Promise 로 선택한 value 를 돌려줍니다. (바깥 클릭/ESC → null)
 */
export function openModal({ title = '', html = '', actions = [], className = '', onOpen, dismissible = true } = {}) {
  return new Promise((resolve) => {
    const root = document.getElementById('modal-root');
    const wrap = document.createElement('div');
    wrap.className = `modal-backdrop ${className}`;
    wrap.innerHTML = `
      <div class="modal" role="dialog" aria-modal="true" aria-label="${esc(title)}">
        ${title ? `<div class="modal-head"><h2>${esc(title)}</h2>${dismissible ? '<button class="modal-x" data-x aria-label="닫기">✕</button>' : ''}</div>` : ''}
        <div class="modal-body">${html}</div>
        ${actions.length ? `<div class="modal-actions">${actions.map((a, i) =>
          `<button class="btn ${a.variant ? `btn-${a.variant}` : ''}" data-i="${i}">${a.label}</button>`).join('')}</div>` : ''}
      </div>`;
    const close = (value) => {
      document.removeEventListener('keydown', onKey);
      wrap.classList.remove('show');
      setTimeout(() => wrap.remove(), 200);
      resolve(value);
    };
    const onKey = (e) => { if (e.key === 'Escape' && dismissible) close(null); };
    wrap.addEventListener('click', async (e) => {
      if (e.target === wrap && dismissible) return close(null);
      if (e.target.closest('[data-x]')) return close(null);
      const btn = e.target.closest('[data-i]');
      if (!btn) return;
      const action = actions[Number(btn.dataset.i)];
      if (action.onClick) {
        btn.disabled = true;
        try {
          const r = await action.onClick(wrap);
          if (r === false) return;
          close(r === undefined ? action.value : r);
        } finally { btn.disabled = false; }
      } else close(action.value);
    });
    document.addEventListener('keydown', onKey);
    root.appendChild(wrap);
    requestAnimationFrame(() => wrap.classList.add('show'));
    onOpen?.(wrap, close);
  });
}

export function confirmModal(text, { title = '확인', okLabel = '확인', cancelLabel = '취소', danger = false } = {}) {
  return openModal({
    title,
    html: `<p class="modal-text">${esc(text)}</p>`,
    actions: [
      { label: cancelLabel, value: false, variant: 'ghost' },
      { label: okLabel, value: true, variant: danger ? 'danger' : 'primary' },
    ],
  }).then((v) => v === true);
}
