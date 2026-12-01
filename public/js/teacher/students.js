/**
 * 학생 관리: 학급 생성/이름 변경, 학생 등록(여러 명 한 번에), 이름·아이콘 수정,
 *           계정 활성화/비활성화, 학생 기기 연결(최초 로그인 설정), 원격 로그아웃
 *
 * 학생 계정 생성·활성화·연결 코드 발급은 모두 서버(Cloud Functions)에서 교사 권한을 확인한 뒤 처리됩니다.
 */
import { api } from '../api/index.js';
import { AVATARS } from '../constants.js';
import { LIMITS } from '../config.js';
import {
  $, $$, esc, fmtDate, toast, openModal, confirmModal, errorMessage,
} from '../ui.js';
import { icon } from '../lib/art.js';
import {
  teacherShell, loadTeacherData, invalidateTeacherData, prefs, emptyState,
} from './shell.js';

export async function renderStudents(root, { session }) {
  const el = teacherShell(root, session, 'students');
  let timers = [];

  async function draw(force = false) {
    let data;
    try { data = await loadTeacherData(force); } catch (e) {
      el.innerHTML = `<div class="alert alert-error">${esc(errorMessage(e))}</div>`; return;
    }
    const { classes, students, observations } = data;
    let classId = prefs.classId;
    if (!classes.some((c) => (c.classId || c.id) === classId)) classId = classes[0]?.classId || classes[0]?.id || '';
    prefs.classId = classId;
    const cls = classes.find((c) => (c.classId || c.id) === classId);
    const list = students.filter((s) => s.classId === classId);

    el.innerHTML = `
      <div class="page-head">
        <div><h1>학생 관리</h1><p class="muted">학급과 학생 계정을 만들고, 학생 기기를 연결합니다.</p></div>
        <div class="actions"><button class="btn btn-outline" id="newClass">${icon('plus')} 학급 만들기</button></div>
      </div>
      ${!classes.length ? emptyState('아직 학급이 없습니다', '먼저 학급을 만들어 주세요.', '<button class="btn btn-primary" id="newClass2">학급 만들기</button>') : `
      <div class="class-tabs" role="tablist">
        ${classes.map((c) => { const id = c.classId || c.id; return `<button role="tab" class="chip ${id === classId ? 'on' : ''}" data-class="${esc(id)}">
          ${esc(c.className)} <span class="chip-count">${students.filter((s) => s.classId === id).length}</span></button>`; }).join('')}
      </div>
      <section class="card">
        <div class="card-head">
          <h2>${esc(cls?.className || '')} <button class="btn-icon sm" id="renameClass" title="학급 이름 변경" aria-label="학급 이름 변경">${icon('edit', 15)}</button></h2>
          <button class="btn btn-primary" id="addStudents">${icon('plus')} 학생 추가</button>
        </div>
        ${list.length ? `<div class="table-wrap"><table class="table students-table">
          <thead><tr><th>학생</th><th>상태</th><th class="num">기록</th><th class="hide-sm">최근 기록</th><th>기기 연결</th><th class="right">관리</th></tr></thead>
          <tbody>${list.map((s) => {
            const sid = s.studentId || s.id;
            const obs = observations.filter((o) => o.studentId === sid);
            return `<tr class="${s.isActive ? '' : 'inactive'}">
              <td><span class="avatar">${esc(s.profileImage || '🌱')}</span> <b>${esc(s.name)}</b></td>
              <td>${s.isActive ? '<span class="badge badge-green">활성</span>' : '<span class="badge badge-gray">비활성</span>'}</td>
              <td class="num">${obs.length}</td>
              <td class="hide-sm muted nowrap">${obs[0] ? esc(fmtDate(obs[0].createdAt)) : '-'}</td>
              <td><button class="btn btn-sm btn-outline" data-connect="${esc(sid)}" ${s.isActive ? '' : 'disabled'}>${icon('link', 15)} 연결</button></td>
              <td class="right nowrap">
                <button class="btn-icon" data-edit="${esc(sid)}" title="이름·아이콘 수정" aria-label="수정">${icon('edit')}</button>
                <button class="btn-icon" data-revoke="${esc(sid)}" title="학생 기기 원격 로그아웃" aria-label="원격 로그아웃" ${s.isActive ? '' : 'disabled'}>${icon('logoutDevice')}</button>
                <button class="btn-icon ${s.isActive ? 'danger' : 'ok'}" data-toggle="${esc(sid)}" title="${s.isActive ? '비활성화' : '활성화'}" aria-label="${s.isActive ? '비활성화' : '활성화'}">${icon('power')}</button>
              </td></tr>`;
          }).join('')}</tbody></table></div>`
          : emptyState('학생이 없습니다', '학생 추가 버튼으로 이름을 등록하면 학생별 계정이 만들어집니다.')}
      </section>
      <p class="muted small">· <b>연결</b>: 학생 기기에서 처음 한 번 로그인하도록 설정합니다. 이후 그 기기에서는 자동 로그인됩니다.<br>
        · <b>원격 로그아웃</b>: 기기를 분실했거나 바꿀 때 사용합니다. · <b>비활성화</b>: 계정 사용을 즉시 막습니다(기록은 보존).</p>`}`;

    $('#newClass', el)?.addEventListener('click', createClass);
    $('#newClass2', el)?.addEventListener('click', createClass);
    $$('[data-class]', el).forEach((b) => { b.onclick = () => { prefs.classId = b.dataset.class; draw(); }; });
    $('#renameClass', el)?.addEventListener('click', () => renameClass(cls));
    $('#addStudents', el)?.addEventListener('click', () => addStudents(classId));
    const byId = (id) => students.find((s) => (s.studentId || s.id) === id);
    $$('[data-connect]', el).forEach((b) => { b.onclick = () => connectDevice(byId(b.dataset.connect)); });
    $$('[data-edit]', el).forEach((b) => { b.onclick = () => editStudent(byId(b.dataset.edit)); });
    $$('[data-toggle]', el).forEach((b) => { b.onclick = () => toggleActive(byId(b.dataset.toggle)); });
    $$('[data-revoke]', el).forEach((b) => { b.onclick = () => revoke(byId(b.dataset.revoke)); });
  }

  /* ---------- 학급 ---------- */
  async function createClass() {
    const name = await promptText('학급 만들기', '학급 이름', '예: 햇살반', '만들기');
    if (!name) return;
    try { const id = await api.createClass(name); prefs.classId = id; toast('학급을 만들었습니다.', 'success'); invalidateTeacherData(); draw(true); } catch (e) { toast(errorMessage(e), 'error'); }
  }
  async function renameClass(cls) {
    if (!cls) return;
    const name = await promptText('학급 이름 변경', '학급 이름', '', '저장', cls.className);
    if (!name || name === cls.className) return;
    try { await api.renameClass(cls.classId || cls.id, name); toast('변경했습니다.', 'success'); invalidateTeacherData(); draw(true); } catch (e) { toast(errorMessage(e), 'error'); }
  }

  /* ---------- 학생 추가 (여러 명) ---------- */
  async function addStudents(classId) {
    const names = await openModal({
      title: '학생 추가',
      html: `<label class="field"><span>학생 이름 (한 줄에 한 명씩)</span>
        <textarea id="names" rows="7" placeholder="김하늘&#10;이바다&#10;박솔잎"></textarea></label>
        <p class="hint">학생마다 개별 계정과 동물 아이콘이 자동으로 만들어집니다.</p>
        <p class="form-error" id="err"></p>`,
      onOpen: (m) => setTimeout(() => $('#names', m)?.focus(), 50),
      actions: [
        { label: '취소', value: null, variant: 'ghost' },
        {
          label: '등록', variant: 'primary',
          onClick: (m) => {
            const list = $('#names', m).value.split('\n').map((s) => s.trim().slice(0, 30)).filter(Boolean);
            if (!list.length) { $('#err', m).textContent = '이름을 한 명 이상 입력해 주세요.'; return false; }
            return list;
          },
        },
      ],
    });
    if (!names?.length) return;
    let ok = 0;
    const fails = [];
    toast(`${names.length}명 등록 중…`);
    for (let i = 0; i < names.length; i += 1) {
      try {
        await api.createStudent({ classId, name: names[i], profileImage: AVATARS[Math.floor(Math.random() * AVATARS.length)] });
        ok += 1;
      } catch (e) { fails.push(`${names[i]}: ${errorMessage(e)}`); }
    }
    invalidateTeacherData();
    await draw(true);
    if (fails.length) openModal({ title: '일부 등록 실패', html: `<p>${ok}명 등록, ${fails.length}명 실패</p><ul class="plain">${fails.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>`, actions: [{ label: '확인', variant: 'primary' }] });
    else toast(`${ok}명을 등록했습니다.`, 'success');
  }

  /* ---------- 이름·아이콘 수정 ---------- */
  async function editStudent(s) {
    if (!s) return;
    let avatar = s.profileImage || AVATARS[0];
    const result = await openModal({
      title: '학생 정보 수정',
      html: `<label class="field"><span>이름</span><input id="sName" maxlength="30" value="${esc(s.name)}"></label>
        <div class="field"><span>아이콘 (아이가 자기 기기를 알아보는 표시)</span>
          <div class="avatar-grid">${AVATARS.map((a) => `<button type="button" class="avatar-pick ${a === avatar ? 'on' : ''}" data-av="${a}">${a}</button>`).join('')}</div></div>
        <p class="form-error" id="err"></p>`,
      onOpen: (m) => {
        $$('[data-av]', m).forEach((b) => {
          b.onclick = () => { avatar = b.dataset.av; $$('[data-av]', m).forEach((x) => x.classList.toggle('on', x === b)); };
        });
      },
      actions: [
        { label: '취소', value: null, variant: 'ghost' },
        {
          label: '저장', variant: 'primary',
          onClick: (m) => {
            const name = $('#sName', m).value.trim();
            if (!name) { $('#err', m).textContent = '이름을 입력해 주세요.'; return false; }
            return { name, profileImage: avatar };
          },
        },
      ],
    });
    if (!result) return;
    try { await api.updateStudent(s.studentId || s.id, result); toast('저장했습니다.', 'success'); invalidateTeacherData(); draw(true); } catch (e) { toast(errorMessage(e), 'error'); }
  }

  /* ---------- 활성화 / 비활성화 ---------- */
  async function toggleActive(s) {
    if (!s) return;
    const next = !s.isActive;
    const msg = next
      ? `${s.name} 학생 계정을 다시 활성화합니다. 기기는 새 연결 코드로 다시 연결해야 합니다.`
      : `${s.name} 학생 계정을 비활성화합니다. 연결된 기기에서 즉시 사용할 수 없게 되며, 작성한 기록은 그대로 보존됩니다.`;
    if (!(await confirmModal(msg, { title: next ? '계정 활성화' : '계정 비활성화', okLabel: next ? '활성화' : '비활성화', danger: !next }))) return;
    try { await api.setStudentActive(s.studentId || s.id, next); toast(next ? '활성화했습니다.' : '비활성화했습니다.', 'success'); invalidateTeacherData(); draw(true); } catch (e) { toast(errorMessage(e), 'error'); }
  }

  /* ---------- 원격 로그아웃 ---------- */
  async function revoke(s) {
    if (!s) return;
    if (!(await confirmModal(`${s.name} 학생이 연결된 모든 기기에서 로그아웃됩니다. 다시 사용하려면 새 연결 코드가 필요합니다.`, { title: '원격 로그아웃', okLabel: '로그아웃', danger: true }))) return;
    try { await api.revokeStudentSessions(s.studentId || s.id); toast('로그아웃 처리했습니다.', 'success'); } catch (e) { toast(errorMessage(e), 'error'); }
  }

  /* ---------- 학생 기기 연결 (최초 로그인 설정) ---------- */
  async function connectDevice(s) {
    if (!s) return;
    const sid = s.studentId || s.id;
    await openModal({
      title: `${s.name} 학생 기기 연결`,
      className: 'wide',
      html: `
        <div class="connect-grid">
          <div class="connect-opt">
            <h3>방법 1 · 연결 코드</h3>
            <ol class="steps-sm">
              <li>학생 기기에서 초록이노트 주소를 엽니다.</li>
              <li><b>학생 기기 연결</b>을 누르고 아래 코드를 입력합니다.</li>
              <li>코드는 ${LIMITS.setupCodeMinutes}분 동안 한 번만 쓸 수 있습니다.</li>
            </ol>
            <button class="btn btn-primary" id="genCode">${icon('link')} 연결 코드 만들기</button>
            <div id="codeBox"></div>
          </div>
          <div class="connect-opt">
            <h3>방법 2 · 지금 이 기기를 학생 기기로</h3>
            <p class="muted">지금 사용 중인 이 기기를 ${esc(s.name)} 학생에게 줄 때 사용합니다. 선생님 계정은 이 기기에서 로그아웃됩니다.</p>
            <button class="btn btn-outline" id="thisDevice">이 기기를 ${esc(s.name)} 학생 기기로 설정</button>
          </div>
        </div>
        <p class="hint">아이패드·아이폰은 Safari에서 <b>공유 → 홈 화면에 추가</b>를 한 뒤, 그 아이콘으로 연 화면에서 연결해야 로그인이 오래 유지됩니다.</p>`,
      onOpen: (m, close) => {
        $('#genCode', m).onclick = async (e) => {
          const btn = e.currentTarget; btn.disabled = true;
          try {
            const { code, expiresAt } = await api.createSetupCode(sid);
            const link = `${location.origin}${location.pathname}#/setup?code=${encodeURIComponent(code)}`;
            $('#codeBox', m).innerHTML = `
              <div class="code-display" aria-live="polite">${esc(code)}</div>
              <div class="code-meta"><span id="countdown"></span></div>
              <div class="code-actions">
                <button class="btn btn-sm btn-ghost" data-copy="${esc(code)}">${icon('copy', 14)} 코드 복사</button>
                <button class="btn btn-sm btn-ghost" data-copy="${esc(link)}">${icon('link', 14)} 연결 주소 복사</button>
              </div>`;
            $$('[data-copy]', m).forEach((b) => {
              b.onclick = () => navigator.clipboard?.writeText(b.dataset.copy).then(() => toast('복사했습니다.', 'success'));
            });
            const tick = () => {
              const left = Math.max(0, Math.floor((expiresAt - Date.now()) / 1000));
              const cd = $('#countdown', m);
              if (!cd) return;
              cd.textContent = left ? `남은 시간 ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : '만료되었습니다. 새 코드를 만들어 주세요.';
            };
            tick(); timers.push(setInterval(tick, 1000));
            btn.textContent = '새 코드 만들기';
          } catch (ex) { toast(errorMessage(ex), 'error'); }
          btn.disabled = false;
        };
        $('#thisDevice', m).onclick = async () => {
          if (!(await confirmModal(`이 기기를 ${s.name} 학생 전용으로 설정합니다. 선생님 계정은 로그아웃됩니다.`, { okLabel: '설정하기' }))) return;
          try { invalidateTeacherData(); close(null); await api.setupThisDevice(sid); toast(`${s.name} 학생 기기로 설정되었습니다.`, 'success'); } catch (ex) { toast(errorMessage(ex), 'error'); }
        };
      },
      actions: [{ label: '닫기', value: null, variant: 'ghost' }],
    });
    timers.forEach(clearInterval); timers = [];
  }

  await draw();
  return () => { timers.forEach(clearInterval); };
}

/** 한 줄 입력 팝업 */
function promptText(title, label, placeholder, okLabel, value = '') {
  return openModal({
    title,
    html: `<label class="field"><span>${esc(label)}</span><input id="pt" maxlength="40" placeholder="${esc(placeholder)}" value="${esc(value)}"></label><p class="form-error" id="err"></p>`,
    onOpen: (m) => {
      const i = $('#pt', m); setTimeout(() => i.focus(), 50);
      i.addEventListener('keydown', (e) => { if (e.key === 'Enter') m.querySelector('.btn-primary')?.click(); });
    },
    actions: [
      { label: '취소', value: null, variant: 'ghost' },
      { label: okLabel, variant: 'primary', onClick: (m) => { const v = $('#pt', m).value.trim(); if (!v) { $('#err', m).textContent = '입력해 주세요.'; return false; } return v; } },
    ],
  });
}
