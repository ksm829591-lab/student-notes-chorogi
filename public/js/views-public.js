/**
 * 로그인 전 화면
 *  - 첫 화면(교사 / 학생 기기 연결 선택)
 *  - 교사 로그인·회원가입 (이메일, Google)
 *  - 학생 기기 연결 (교사가 만든 연결 코드 입력 → 이후 자동 로그인)
 */
import { api } from './api/index.js';
import { DEMO_MODE } from './config.js';
import { $, esc, setTheme, toast, errorMessage } from './ui.js';
import { mascot, hills, icon } from './lib/art.js';

const demoBanner = () => (DEMO_MODE
  ? '<div class="demo-banner">데모 모드 · Firebase 연결 전이라 이 브라우저에만 저장돼요</div>' : '');

/* ============ 첫 화면 ============ */
export function renderWelcome(root, { ctx }) {
  setTheme('kid');
  if (ctx.blocked) {
    root.innerHTML = `${demoBanner()}
      <div class="kid-screen center-screen">
        ${mascot(150, 'sad')}
        <div class="big-emoji">🔒</div>
        <h1 class="kid-title">선생님께 말해 주세요</h1>
        <p class="kid-sub">이 기기는 지금 쓸 수 없어요.</p>
        <button class="kid-btn green big" id="okBtn">👌 알겠어요</button>
        ${hills()}
      </div>`;
    $('#okBtn', root).onclick = () => { ctx.blocked = false; renderWelcome(root, { ctx }); };
    return;
  }
  root.innerHTML = `${demoBanner()}
    <div class="kid-screen center-screen welcome">
      <div class="welcome-logo">${mascot(160)}<h1 class="kid-logo-text">초록이노트</h1>
        <p class="kid-sub">자연을 보고, 듣고, 기록해요</p></div>
      <div class="welcome-choices">
        <a class="choice-card" href="#/teacher-login">
          <span class="choice-ico">👩‍🏫</span><span class="choice-lbl">선생님</span>
          <span class="choice-desc">관리 화면 로그인</span></a>
        <a class="choice-card" href="#/setup">
          <span class="choice-ico">🔗</span><span class="choice-lbl">학생 기기 연결</span>
          <span class="choice-desc">연결 코드로 처음 한 번만</span></a>
      </div>
      ${hills()}
    </div>`;
}

/* ============ 교사 로그인 / 회원가입 ============ */
export function renderTeacherLogin(root, { ctx }) {
  setTheme('teacher');
  let mode = 'login';
  const draw = () => {
    root.innerHTML = `${demoBanner()}
      <div class="auth-page">
        <div class="auth-card">
          <a class="auth-back" href="#/welcome">← 처음으로</a>
          <div class="auth-brand"><span class="brand-mark">${icon('leaf', 22)}</span>
            <div><strong>초록이노트</strong><small>교사용 관리</small></div></div>
          <div class="seg">
            <button class="seg-btn ${mode === 'login' ? 'on' : ''}" data-mode="login">로그인</button>
            <button class="seg-btn ${mode === 'signup' ? 'on' : ''}" data-mode="signup">회원가입</button>
          </div>
          <form id="authForm" class="form" novalidate>
            ${mode === 'signup' ? `<label class="field"><span>이름</span>
              <input name="name" autocomplete="name" required maxlength="30" placeholder="예: 김초록"></label>` : ''}
            <label class="field"><span>이메일</span>
              <input name="email" type="email" autocomplete="email" required placeholder="teacher@school.kr"></label>
            <label class="field"><span>비밀번호</span>
              <input name="password" type="password" autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}" required minlength="6" placeholder="6자 이상"></label>
            <p class="form-error" id="formError" role="alert">${ctx.authError ? esc(errorMessage(ctx.authError)) : ''}</p>
            <button class="btn btn-primary btn-block" type="submit">${mode === 'login' ? '로그인' : '가입하고 시작하기'}</button>
          </form>
          <div class="divider"><span>또는</span></div>
          <button class="btn btn-outline btn-block" id="googleBtn">
            <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
            Google 계정으로 계속하기</button>
          ${mode === 'login' ? '<button class="link-btn" id="resetBtn">비밀번호를 잊으셨나요?</button>' : ''}
          ${DEMO_MODE ? '<p class="hint">데모 모드에서는 아무 이메일·비밀번호로 로그인할 수 있어요. 예시 학급과 기록이 함께 만들어집니다.</p>' : ''}
        </div>
      </div>`;

    root.querySelectorAll('[data-mode]').forEach((b) => { b.onclick = () => { mode = b.dataset.mode; ctx.authError = null; draw(); }; });
    const err = $('#formError', root);
    const submitBtn = root.querySelector('#authForm button[type=submit]');
    const submitLabel = submitBtn.textContent;
    const busy = (on) => {
      root.querySelectorAll('button').forEach((b) => { b.disabled = on; });
      submitBtn.textContent = on ? '처리 중…' : submitLabel;
    };

    $('#authForm', root).onsubmit = async (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      const email = String(f.get('email') || '').trim();
      const password = String(f.get('password') || '');
      const name = String(f.get('name') || '').trim();
      if (!email || (!DEMO_MODE && password.length < 6) || (mode === 'signup' && !name)) {
        err.textContent = '모든 항목을 올바르게 입력해 주세요. (비밀번호 6자 이상)'; return;
      }
      busy(true); err.textContent = '';
      try {
        if (mode === 'login') await api.signInEmail(email, password);
        else { await api.signUpEmail(name, email, password); toast('가입되었습니다. 인증 메일을 확인해 주세요.', 'success'); }
        ctx.authError = null;
      } catch (ex) { err.textContent = errorMessage(ex); busy(false); }
    };
    $('#googleBtn', root).onclick = async () => {
      busy(true); err.textContent = '';
      try { await api.signInGoogle(); ctx.authError = null; } catch (ex) { err.textContent = errorMessage(ex); busy(false); }
    };
    const reset = $('#resetBtn', root);
    if (reset) reset.onclick = async () => {
      const email = String(new FormData($('#authForm', root)).get('email') || '').trim();
      if (!email) { err.textContent = '이메일을 먼저 입력해 주세요.'; return; }
      try { await api.resetPassword(email); toast('비밀번호 재설정 메일을 보냈습니다.', 'success'); } catch (ex) { err.textContent = errorMessage(ex); }
    };
  };
  draw();
}

/* ============ 학생 기기 연결 ============ */
export function renderSetup(root, { route }) {
  setTheme('kid');
  const preset = (route.query.get('code') || '').toUpperCase();
  root.innerHTML = `${demoBanner()}
    <div class="kid-screen center-screen">
      <a class="kid-icon-btn top-left" href="#/welcome" aria-label="처음으로">⬅️</a>
      ${mascot(110, 'wow')}
      <h1 class="kid-title">🔗 학생 기기 연결</h1>
      <p class="kid-sub">선생님 화면의 <b>연결 코드</b>를 입력해 주세요.<br>한 번만 연결하면 다음부터는 바로 열려요.</p>
      <form id="setupForm" class="setup-form">
        <input id="codeInput" class="code-input" inputmode="latin" autocomplete="off" autocapitalize="characters"
          maxlength="9" placeholder="ABCD-1234" value="${esc(preset)}" aria-label="연결 코드">
        <p class="kid-error" id="setupErr" role="alert"></p>
        <button class="kid-btn green big" type="submit">✅ 연결하기</button>
      </form>
      <p class="kid-note">※ 이 기기(브라우저)는 연결한 학생 전용으로 사용해 주세요.<br>아이패드·아이폰은 Safari 공유 버튼 → <b>홈 화면에 추가</b> 후 그 아이콘으로 열고 연결하면 로그인이 더 오래 유지돼요.</p>
      ${hills()}
    </div>`;
  const input = $('#codeInput', root);
  input.addEventListener('input', () => {
    const raw = input.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    input.value = raw.length > 4 ? `${raw.slice(0, 4)}-${raw.slice(4)}` : raw;
  });
  $('#setupForm', root).onsubmit = async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button');
    const errEl = $('#setupErr', root);
    if (input.value.replace(/-/g, '').length !== 8) { errEl.textContent = '코드 8자리를 모두 입력해 주세요.'; return; }
    btn.disabled = true; btn.textContent = '⏳ 연결 중…'; errEl.textContent = '';
    try {
      await api.redeemSetupCode(input.value);
      toast('연결되었어요! 🎉', 'success');
    } catch (ex) {
      errEl.textContent = errorMessage(ex);
      btn.disabled = false; btn.textContent = '✅ 연결하기';
    }
  };
  if (!preset) input.focus();
}
