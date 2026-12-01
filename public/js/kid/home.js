/**
 * 아동용 첫 화면
 * 로고 + 큰 버튼 2개(관찰하기 / 내 기록) — 글을 못 읽어도 그림으로 알 수 있게
 */
import { setTheme, $ } from '../ui.js';
import { mascot, hills } from '../lib/art.js';
import { kidTopBar, bindTeacherGate, pendingBadgeHtml } from './common.js';
import { onOutboxChange } from '../outbox.js';
import { DEMO_MODE } from '../config.js';

export async function renderKidHome(root, { student }) {
  setTheme('kid');
  root.innerHTML = `
    ${DEMO_MODE ? '<div class="demo-banner">데모 모드</div>' : ''}
    <div class="kid-screen kid-home">
      ${kidTopBar({ student, settings: true })}
      <div class="kid-home-hero">
        ${mascot(130)}
        <h1 class="kid-logo-text">초록이노트</h1>
      </div>
      <nav class="kid-home-actions">
        <a href="#/kid/write" class="kid-big-btn green" aria-label="관찰하기">
          <span class="ico">📷</span><span class="lbl">관찰하기</span></a>
        <a href="#/kid/records" class="kid-big-btn yellow" aria-label="내 기록 보기">
          <span class="ico">📚</span><span class="lbl">내 기록</span></a>
      </nav>
      <div id="pending"></div>
      ${hills()}
    </div>`;
  bindTeacherGate(root);
  const refresh = async () => { const el = $('#pending', root); if (el) el.innerHTML = await pendingBadgeHtml(); };
  refresh();
  return onOutboxChange(refresh);
}
