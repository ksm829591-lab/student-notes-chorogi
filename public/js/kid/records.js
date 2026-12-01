/**
 * 아동용 '내 기록' 화면 (사진 중심 카드, 날짜별 묶음) + 상세 보기
 */
import { api } from '../api/index.js';
import { EMOTIONS, emotionEmoji } from '../constants.js';
import { $, $$, esc, setTheme, fmtDate, toDate, errorMessage } from '../ui.js';
import { mascot } from '../lib/art.js';
import { kidTopBar, pendingBadgeHtml } from './common.js';
import { pendingItems, onOutboxChange } from '../outbox.js';

let cache = null; // 상세 화면에서 다시 불러오지 않도록 목록을 기억

/** [data-file] 요소에 사진을 늦게(화면에 보일 때) 불러와 넣기 */
function lazyLoadImages(root) {
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
    entries.forEach((en) => { if (en.isIntersecting) { io.unobserve(en.target); load(en.target); } });
  }, { rootMargin: '200px' }) : null;
  function load(el) {
    api.mediaUrl(el.dataset.file).then((url) => {
      el.innerHTML = `<img src="${url}" alt="" loading="lazy">`;
    }).catch(() => { el.classList.add('broken'); });
  }
  $$('[data-file]', root).forEach((el) => (io ? io.observe(el) : load(el)));
  return () => io?.disconnect();
}

export async function renderKidRecords(root, { student }) {
  setTheme('kid');
  root.innerHTML = `
    <div class="kid-screen kid-records">
      ${kidTopBar({ student, back: '#/kid', title: '📚 내 기록' })}
      <div id="pending"></div>
      <div id="list" class="records-body"><div class="kid-loading">${mascot(80)}<p>불러오는 중…</p></div></div>
    </div>`;

  const blobUrls = [];
  let stopLazy = () => {};

  async function draw() {
    $('#pending', root).innerHTML = await pendingBadgeHtml();
    let list = cache || [];
    let loadErr = null;
    try { list = await api.listMyObservations(); cache = list; } catch (e) { loadErr = e; }
    const pending = await pendingItems();
    const listEl = $('#list', root);
    if (!listEl) return;

    if (!list.length && !pending.length) {
      listEl.innerHTML = loadErr
        ? `<div class="kid-empty">${mascot(110, 'sad')}<p>기록을 불러오지 못했어요</p>
            <small>${esc(errorMessage(loadErr))}</small><button class="kid-btn green" id="retry">🔄 다시</button></div>`
        : `<div class="kid-empty">${mascot(120)}<p>아직 기록이 없어요</p>
            <a class="kid-btn green big" href="#/kid/write">📷 관찰하러 가기</a></div>`;
      $('#retry', listEl)?.addEventListener('click', draw);
      return;
    }

    // 저장 대기 중인 항목(아직 서버에 없음)을 맨 위에 표시
    const pendingCards = pending.map((p) => {
      const local = p.photos.find((x) => x.blob)?.blob;
      let thumb = `<span class="ph">${emotionEmoji(p.emotions?.[0]) || '🌿'}</span>`;
      if (local) { const u = URL.createObjectURL(local); blobUrls.push(u); thumb = `<img src="${u}" alt="">`; }
      return `<div class="log-card pending"><div class="log-thumb">${thumb}<span class="badge">⏳</span></div>
        <div class="log-meta"><b>${esc(p.organismName || '❔')}</b><span>${(p.emotions || []).map(emotionEmoji).join('')}</span></div></div>`;
    }).join('');

    // 날짜별로 묶기
    const groups = new Map();
    list.forEach((o) => {
      const key = fmtDate(o.createdAt, 'kid');
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(o);
    });

    listEl.innerHTML = `
      ${pending.length ? `<section class="log-group"><h3>⏳ 저장 기다리는 중</h3><div class="log-grid">${pendingCards}</div></section>` : ''}
      ${[...groups].map(([day, items]) => `
        <section class="log-group"><h3>📅 ${esc(day)}</h3>
          <div class="log-grid">${items.map((o) => `
            <a class="log-card" href="#/kid/record/${encodeURIComponent(o.id)}">
              <div class="log-thumb" ${o.photos?.[0]?.fileId ? `data-file="${esc(o.photos[0].fileId)}"` : ''}>
                <span class="ph">${emotionEmoji(o.emotions?.[0]) || '🌿'}</span>
                ${o.voiceRecordingPath ? '<span class="badge">🎤</span>' : ''}
              </div>
              <div class="log-meta"><b>${esc(o.organismName || '❔')}</b><span>${(o.emotions || []).map(emotionEmoji).join('')}</span></div>
            </a>`).join('')}
          </div></section>`).join('')}`;
    stopLazy();
    stopLazy = lazyLoadImages(listEl);
  }

  await draw();
  const off = onOutboxChange(() => { draw(); });
  return () => { off(); stopLazy(); blobUrls.forEach((u) => URL.revokeObjectURL(u)); };
}

export async function renderKidRecordDetail(root, { route, student }) {
  setTheme('kid');
  const id = decodeURIComponent(route.parts[2] || '');
  let o = cache?.find((x) => x.id === id);
  if (!o) {
    try { cache = await api.listMyObservations(); o = cache.find((x) => x.id === id); } catch { /* 아래에서 처리 */ }
  }
  if (!o) {
    root.innerHTML = `<div class="kid-screen">${kidTopBar({ student, back: '#/kid/records', title: '' })}
      <div class="kid-empty">${mascot(110, 'sad')}<p>기록을 찾을 수 없어요</p></div></div>`;
    return;
  }
  const emos = (o.emotions || []).map((l) => EMOTIONS.find((e) => e.label === l)).filter(Boolean);
  root.innerHTML = `
    <div class="kid-screen kid-detail">
      ${kidTopBar({ student, back: '#/kid/records', title: `📅 ${esc(fmtDate(o.createdAt, 'kid'))}` })}
      <div class="detail-body">
        ${o.photos?.length ? `<div class="carousel">${o.photos.map((p) => `
          <div class="slide" data-file="${esc(p.fileId)}"><span class="ph">🖼️</span></div>`).join('')}</div>`
          : '<div class="carousel"><div class="slide"><span class="ph big">🌿</span></div></div>'}
        <h1 class="detail-name">${esc(o.organismName || '❔')}</h1>
        ${emos.length ? `<div class="detail-emos">${emos.map((e) => `<span class="emo-chip" style="--emo:${e.color}">${e.emoji}<small>${esc(e.label)}</small></span>`).join('')}</div>` : ''}
        ${o.voiceRecordingPath ? `<div class="detail-audio" data-audio="${esc(o.voiceRecordingPath)}">🎤 녹음 불러오는 중…</div>` : ''}
        ${o.voiceText ? `<div class="detail-box"><span>🗣️</span><p>${esc(o.voiceText)}</p></div>` : ''}
        ${o.observationText ? `<div class="detail-box"><span>✏️</span><p>${esc(o.observationText)}</p></div>` : ''}
        <p class="detail-time">⏰ ${esc(fmtDate(toDate(o.createdAt), 'time'))}</p>
      </div>
    </div>`;
  lazyLoadImages(root);
  const audioEl = $('[data-audio]', root);
  if (audioEl) {
    api.mediaUrl(audioEl.dataset.audio)
      .then((url) => { audioEl.innerHTML = `<span>🎤</span><audio controls src="${url}"></audio>`; })
      .catch(() => { audioEl.textContent = '🎤 녹음을 불러오지 못했어요'; });
  }
}
