/**
 * 교사용 대시보드: 전체 학생 수, 관찰 기록 수, 최근 관찰일지, 학급별 현황, 감정 분포
 */
import { EMOTIONS, emotionEmoji } from '../constants.js';
import { esc, fmtDate, toDate, errorMessage } from '../ui.js';
import { icon } from '../lib/art.js';
import { teacherShell, loadTeacherData } from './shell.js';

export async function renderDashboard(root, { session }) {
  const el = teacherShell(root, session, 'dashboard');
  let data;
  try { data = await loadTeacherData(true); } catch (e) {
    el.innerHTML = `<div class="alert alert-error">데이터를 불러오지 못했습니다: ${esc(errorMessage(e))}</div>`; return;
  }
  const { classes, students, observations, studentMap } = data;

  // 첫 사용 안내
  if (!classes.length) {
    el.innerHTML = `
      <div class="page-head"><div><h1>환영합니다, ${esc(session.name || '선생님')}</h1>
        <p class="muted">초록이노트를 시작하려면 아래 순서대로 진행해 주세요.</p></div></div>
      <ol class="onboard">
        <li><b>학급 만들기</b><span>학생 관리 메뉴에서 학급을 만듭니다.</span></li>
        <li><b>학생 등록</b><span>학생 이름을 등록하면 학생별 계정이 자동으로 만들어집니다.</span></li>
        <li><b>학생 기기 연결</b><span>학생 기기에서 연결 코드를 한 번만 입력하면 이후 자동 로그인됩니다.</span></li>
      </ol>
      <a class="btn btn-primary" href="#/teacher/students">${icon('plus')} 학급 만들러 가기</a>`;
    return;
  }

  const now = Date.now();
  const dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
  const weekAgo = now - 7 * 86400000;
  const ts = (o) => toDate(o.createdAt)?.getTime() || 0;
  const today = observations.filter((o) => ts(o) >= dayStart.getTime()).length;
  const week = observations.filter((o) => ts(o) >= weekAgo);
  const writers = new Set(week.map((o) => o.studentId));
  const activeStudents = students.filter((s) => s.isActive).length;

  const emoCount = Object.fromEntries(EMOTIONS.map((e) => [e.label, 0]));
  observations.forEach((o) => (o.emotions || []).forEach((l) => { if (l in emoCount) emoCount[l] += 1; }));
  const emoMax = Math.max(1, ...Object.values(emoCount));

  const orgCount = {};
  observations.forEach((o) => { const n = (o.organismName || '').trim(); if (n) orgCount[n] = (orgCount[n] || 0) + 1; });
  const topOrg = Object.entries(orgCount).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const orgMax = Math.max(1, ...topOrg.map(([, n]) => n));

  const stat = (label, value, sub, ic) => `
    <div class="stat"><div class="stat-ico">${icon(ic, 20)}</div>
      <div><div class="stat-label">${label}</div><div class="stat-value">${value}</div><div class="stat-sub">${sub}</div></div></div>`;

  el.innerHTML = `
    <div class="page-head">
      <div><h1>대시보드</h1><p class="muted">${esc(fmtDate(new Date()))} 기준</p></div>
      <a class="btn btn-primary" href="#/teacher/observations">${icon('book')} 관찰일지 보기</a>
    </div>
    <div class="stat-grid">
      ${stat('전체 학생 수', students.length, `활성 계정 ${activeStudents}명`, 'users')}
      ${stat('전체 관찰 기록', observations.length, `오늘 ${today}건`, 'book')}
      ${stat('최근 7일 기록', week.length, `학급 ${classes.length}개`, 'file')}
      ${stat('최근 7일 참여 학생', `${writers.size}<small>/${activeStudents}</small>`, '1건 이상 작성', 'leaf')}
    </div>

    <div class="grid-2">
      <section class="card span-2">
        <div class="card-head"><h2>최근 작성된 관찰일지</h2><a class="link" href="#/teacher/observations">전체 보기 →</a></div>
        ${observations.length ? `<div class="table-wrap"><table class="table">
          <thead><tr><th>작성일</th><th>학생</th><th>관찰 대상</th><th>감정</th><th class="hide-sm">내용</th></tr></thead>
          <tbody>${observations.slice(0, 8).map((o) => `<tr>
            <td class="nowrap">${esc(fmtDate(o.createdAt, 'datetime'))}</td>
            <td class="nowrap">${esc(studentMap.get(o.studentId)?.name || '-')}</td>
            <td>${esc(o.organismName || '-')}</td>
            <td class="emo-cell">${(o.emotions || []).map(emotionEmoji).join(' ')}</td>
            <td class="hide-sm ellipsis">${esc(o.observationText || o.voiceText || '')}</td></tr>`).join('')}
          </tbody></table></div>` : '<p class="muted pad">아직 작성된 관찰일지가 없습니다.</p>'}
      </section>

      <section class="card">
        <div class="card-head"><h2>학급별 현황</h2></div>
        <div class="table-wrap"><table class="table">
          <thead><tr><th>학급</th><th class="num">학생</th><th class="num">기록</th><th>최근 기록</th></tr></thead>
          <tbody>${classes.map((c) => {
            const cid = c.classId || c.id;
            const obs = observations.filter((o) => o.classId === cid);
            return `<tr><td>${esc(c.className)}</td>
              <td class="num">${students.filter((s) => s.classId === cid).length}</td>
              <td class="num">${obs.length}</td>
              <td class="nowrap muted">${obs[0] ? esc(fmtDate(obs[0].createdAt)) : '-'}</td></tr>`;
          }).join('')}</tbody></table></div>
      </section>

      <section class="card">
        <div class="card-head"><h2>감정 분포</h2><span class="muted small">전체 기록 기준</span></div>
        <ul class="bars">${EMOTIONS.map((e) => `
          <li><span class="bar-label">${e.emoji} ${esc(e.label)}</span>
            <span class="bar-track"><span class="bar-fill" style="width:${(emoCount[e.label] / emoMax) * 100}%"></span></span>
            <span class="bar-num">${emoCount[e.label]}</span></li>`).join('')}</ul>
      </section>

      <section class="card span-2">
        <div class="card-head"><h2>자주 관찰한 대상</h2></div>
        ${topOrg.length ? `<ul class="bars cols">${topOrg.map(([n, c]) => `
          <li><span class="bar-label">${esc(n)}</span>
            <span class="bar-track"><span class="bar-fill alt" style="width:${(c / orgMax) * 100}%"></span></span>
            <span class="bar-num">${c}</span></li>`).join('')}</ul>` : '<p class="muted pad">데이터가 없습니다.</p>'}
      </section>
    </div>`;
}
