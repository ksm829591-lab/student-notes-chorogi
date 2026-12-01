/**
 * 아동용 화면 공통 부품
 *  - 상단 바
 *  - 선생님 확인(어른만 풀 수 있는 곱셈 문제) → 기기 로그아웃 메뉴
 *    PRD: "로그아웃은 교사 또는 권한이 있는 관리자가 실행"
 *    (원격 로그아웃은 교사 화면 > 학생 관리 에서도 할 수 있습니다)
 */
import { api } from '../api/index.js';
import { openModal, toast, esc, confirmModal } from '../ui.js';
import { pendingItems, processOutbox } from '../outbox.js';

export function kidTopBar({ student, back = null, title = '', settings = false }) {
  return `<header class="kid-top">
    ${back
      ? `<a class="kid-icon-btn" href="${back}" aria-label="뒤로">⬅️</a>`
      : `<span class="kid-avatar" aria-hidden="true">${esc(student?.profileImage || '🌱')}</span>`}
    <div class="kid-top-title">${title || `<span data-student-name>${esc(student?.name || '')}</span>`}</div>
    ${settings ? '<button class="kid-icon-btn subtle" data-teacher-gate aria-label="선생님 메뉴">⚙️</button>' : '<span class="kid-icon-spacer"></span>'}
  </header>`;
}

/** 선생님 확인 후 기기 메뉴 열기 */
export async function openTeacherGate() {
  const a = 6 + Math.floor(Math.random() * 4);
  const b = 6 + Math.floor(Math.random() * 4);
  const ok = await openModal({
    title: '선생님 확인',
    className: 'teacher-modal',
    html: `<p class="modal-text">선생님만 사용할 수 있는 메뉴입니다. 답을 입력하세요.</p>
      <div class="gate-q">${a} × ${b} = <input id="gateAns" inputmode="numeric" maxlength="3" aria-label="정답"></div>
      <p class="form-error" id="gateErr"></p>`,
    onOpen: (el) => setTimeout(() => el.querySelector('#gateAns')?.focus(), 50),
    actions: [
      { label: '취소', value: false, variant: 'ghost' },
      {
        label: '확인', variant: 'primary',
        onClick: (el) => {
          if (Number(el.querySelector('#gateAns').value) === a * b) return true;
          el.querySelector('#gateErr').textContent = '답이 맞지 않습니다.';
          return false;
        },
      },
    ],
  });
  if (!ok) return;

  const pending = await pendingItems();
  const choice = await openModal({
    title: '기기 관리',
    className: 'teacher-modal',
    html: `<p class="modal-text">저장 대기 중인 관찰일지: <b>${pending.length}개</b></p>
      ${pending.length ? `<p class="hint">${esc(pending[0].lastError || '인터넷이 연결되면 자동으로 저장됩니다.')}</p>` : ''}`,
    actions: [
      { label: '닫기', value: null, variant: 'ghost' },
      ...(pending.length ? [{ label: '지금 다시 보내기', value: 'retry', variant: 'outline' }] : []),
      { label: '이 기기 로그아웃', value: 'logout', variant: 'danger' },
    ],
  });
  if (choice === 'retry') { await processOutbox(); toast('다시 보내기를 시도했습니다.'); }
  if (choice === 'logout') {
    const msg = pending.length
      ? `아직 서버에 저장되지 않은 관찰일지 ${pending.length}개가 있습니다. 로그아웃하면 다시 연결할 때까지 보낼 수 없습니다. 계속할까요?`
      : '이 기기에서 학생 연결을 해제합니다. 다시 사용하려면 새 연결 코드가 필요합니다.';
    if (await confirmModal(msg, { title: '로그아웃', okLabel: '로그아웃', danger: true })) {
      localStorage.removeItem('chorogi-student-cache');
      await api.signOut();
    }
  }
}

/** 화면 안의 [data-teacher-gate] 버튼 연결 */
export function bindTeacherGate(root) {
  root.querySelectorAll('[data-teacher-gate]').forEach((b) => { b.onclick = openTeacherGate; });
}

/* ---------- 아이용 간단 팝업 (그림 + 짧은 문구) ---------- */
const kidHtml = (text, emoji) => `<div class="kid-modal-body">${emoji ? `<div class="big-emoji">${emoji}</div>` : ''}
  <p class="kid-modal-text">${esc(text).replace(/\n/g, '<br>')}</p></div>`;

/** 확인/알림 (👌 하나) */
export function kidInfo(text, emoji = '') {
  return openModal({ className: 'kid-modal', html: kidHtml(text, emoji), actions: [{ label: '👌 알겠어요', value: true, variant: 'kid-green' }] });
}

/** 네/아니요 질문 */
export async function kidConfirm(text, emoji = '') {
  const v = await openModal({
    className: 'kid-modal', html: kidHtml(text, emoji),
    actions: [{ label: '🙅 아니요', value: false, variant: 'kid-ghost' }, { label: '👍 네', value: true, variant: 'kid-green' }],
  });
  return v === true;
}

/** 기다리는 동안 보여주는 화면. 반환된 객체의 close() 로 닫습니다. */
export function kidLoading(text) {
  const el = document.createElement('div');
  el.className = 'kid-loading-overlay';
  el.innerHTML = `<div class="kid-loading-box"><div class="bounce">🌱</div><p>${esc(text)}</p></div>`;
  document.body.appendChild(el);
  return { close: () => el.remove() };
}

/** 저장 대기 안내 배지 */
export async function pendingBadgeHtml() {
  const items = await pendingItems();
  if (!items.length) return '';
  return `<div class="pending-badge" role="status"><span class="spin">⏳</span> ${items.length}개 저장 기다리는 중
    <small>${navigator.onLine ? '보내고 있어요' : '인터넷이 되면 저장돼요'}</small></div>`;
}
