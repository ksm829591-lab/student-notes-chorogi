/**
 * 아동용 관찰일지 작성 화면
 * ------------------------------------------------------------
 * 한 화면에 선택지가 너무 많지 않도록 5단계로 나눴습니다.
 *   1. 📷 사진   : 촬영/앨범, 미리보기, 다시 찍기, 지우기, 🔤 글자 읽기(OCR)
 *   2. 🔍 이름   : 직접 쓰기, 🎤 말로 쓰기, 그림으로 고르기, ✨ AI에게 물어보기
 *   3. 🎤 이야기 : 녹음 + 자동 받아쓰기(수정 가능), ✏️ 글쓰기, 💡 AI 질문
 *   4. 😊 기분   : 감정 아이콘 여러 개 선택
 *   5. ✅ 저장   : 한눈에 확인 → 저장
 *
 * 작성 중인 내용은 IndexedDB 에 자동 저장되어, 앱을 껐다 켜도 이어서 쓸 수 있습니다.
 */
import { api } from '../api/index.js';
import { LIMITS } from '../config.js';
import { EMOTIONS, QUICK_PICKS, emotionEmoji } from '../constants.js';
import { idb } from '../db/idb.js';
import { enqueue } from '../outbox.js';
import {
  $, $$, esc, setTheme, toast, debounce, uuid, openModal, blobToBase64, errorMessage,
} from '../ui.js';
import { mascot } from '../lib/art.js';
import {
  compressImage, VoiceRecorder, recordingSupported, mediaErrorKind, speechSupported, startDictation,
} from '../lib/media.js';
import { kidInfo, kidConfirm, kidLoading } from './common.js';

const STEPS = [
  { key: 'photo', icon: '📷', label: '사진' },
  { key: 'name', icon: '🔍', label: '이름' },
  { key: 'talk', icon: '🎤', label: '이야기' },
  { key: 'feel', icon: '😊', label: '기분' },
  { key: 'save', icon: '✅', label: '저장' },
];

const newDraft = () => ({
  observationId: uuid(), step: 0, photos: [], organismName: '', voiceText: '',
  observationText: '', emotions: [], audio: null, startedAt: Date.now(),
});

const hasContent = (d) => !!(d && (d.photos?.length || d.organismName?.trim() || d.voiceText?.trim()
  || d.observationText?.trim() || d.emotions?.length || d.audio));

const mmss = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

export async function renderKidWrite(root, { session, go }) {
  setTheme('kid');
  const draftKey = session.uid;

  /* ---------- 작성 중이던 내용 불러오기 ---------- */
  let d = null;
  let saved = false;
  let existing = null;
  try { existing = await idb.get('drafts', draftKey); } catch { /* 임시 저장소 사용 불가 */ }
  if (hasContent(existing)) {
    const choice = await openModal({
      className: 'kid-modal', dismissible: false,
      html: `<div class="kid-modal-body">${mascot(90, 'wow')}<p class="kid-modal-text">하던 관찰이 있어요!</p></div>`,
      actions: [
        { label: '🆕 새로 하기', value: 'new', variant: 'kid-ghost' },
        { label: '▶️ 이어서 하기', value: 'continue', variant: 'kid-green' },
      ],
    });
    d = choice === 'continue' ? existing : newDraft();
  } else d = newDraft();

  /* ---------- 사진/음성 미리보기 주소 관리 ---------- */
  const urls = new Map();
  const urlFor = (id, blob) => { if (!urls.has(id)) urls.set(id, URL.createObjectURL(blob)); return urls.get(id); };
  const revoke = (id) => { if (urls.has(id)) { URL.revokeObjectURL(urls.get(id)); urls.delete(id); } };

  /** 0.5초마다 한 번씩만 기기에 임시 저장 */
  const persist = debounce(() => { if (d && !saved) idb.set('drafts', draftKey, d).catch(() => {}); }, 500);

  /* ---------- 녹음 상태 ---------- */
  let rec = null;
  let dictation = null;
  let timer = null;

  /* ---------- 기본 틀 ---------- */
  root.innerHTML = `
    <div class="kid-screen kid-write">
      <header class="kid-top">
        <button class="kid-icon-btn" id="homeBtn" aria-label="처음으로">🏠</button>
        <ol class="stepper" id="stepper"></ol>
        <span class="kid-icon-spacer"></span>
      </header>
      <main class="step-body" id="stepBody"></main>
      <footer class="step-nav" id="stepNav"></footer>
    </div>`;
  const body = $('#stepBody', root);
  $('#homeBtn', root).onclick = () => go('kid');

  function drawStepper() {
    $('#stepper', root).innerHTML = STEPS.map((s, i) => `
      <li><button class="step-dot ${i === d.step ? 'on' : ''} ${i < d.step ? 'done' : ''}" data-go="${i}"
        aria-label="${s.label}" aria-current="${i === d.step ? 'step' : 'false'}"><span>${s.icon}</span></button></li>`).join('');
    $$('[data-go]', root).forEach((b) => { b.onclick = () => goStep(Number(b.dataset.go)); });
  }

  function drawNav() {
    const last = d.step === STEPS.length - 1;
    $('#stepNav', root).innerHTML = `
      <button class="kid-nav-btn prev" id="prevBtn" ${d.step === 0 ? 'style="visibility:hidden"' : ''} aria-label="이전">⬅️</button>
      ${last
        ? '<button class="kid-nav-btn save" id="saveBtn">💾 저장하기</button>'
        : `<button class="kid-nav-btn next" id="nextBtn" aria-label="다음">다음 ➡️</button>`}`;
    $('#prevBtn', root).onclick = () => goStep(d.step - 1);
    if (last) $('#saveBtn', root).onclick = doSave;
    else $('#nextBtn', root).onclick = () => goStep(d.step + 1);
  }

  function drawStep() {
    ({ photo: photoStep, name: nameStep, talk: talkStep, feel: feelStep, save: saveStep })[STEPS[d.step].key]();
  }

  async function goStep(n) {
    if (n < 0 || n >= STEPS.length) return;
    if (rec) await stopRec(false);
    d.step = n;
    persist();
    drawStepper(); drawNav(); drawStep();
    body.scrollTop = 0; window.scrollTo(0, 0);
  }

  /* =================== 1. 사진 =================== */
  function photoStep() {
    const canAdd = d.photos.length < LIMITS.maxPhotos;
    body.innerHTML = `
      <h2 class="kid-q"><span class="q-ico">📷</span> 사진을 찍어요</h2>
      <div class="photo-grid">
        ${d.photos.map((p, i) => `
          <figure class="photo-tile">
            <img src="${urlFor(p.id, p.blob)}" alt="사진 ${i + 1}">
            <div class="photo-tools">
              <button class="tool-btn" data-retake="${i}" aria-label="다시 찍기">🔄</button>
              <button class="tool-btn" data-ocr="${i}" aria-label="사진 속 글자 읽기">🔤</button>
              <button class="tool-btn danger" data-del="${i}" aria-label="지우기">🗑️</button>
            </div>
          </figure>`).join('')}
        ${canAdd ? '<button class="photo-add" data-cam aria-label="사진 찍기"><span>📸</span><small>찍기</small></button>' : ''}
      </div>
      <div class="kid-row">
        ${canAdd
          ? '<button class="kid-btn sky big" data-cam>📸 찍기</button><button class="kid-btn white" id="galBtn">🖼️ 앨범</button>'
          : `<p class="kid-hint">📷 사진은 ${LIMITS.maxPhotos}장까지 넣을 수 있어요</p>`}
      </div>
      <p class="kid-hint">사진이 없어도 괜찮아요 ➡️ <button class="link-btn small" id="camHelp">카메라가 안 열려요</button></p>
      <input type="file" id="camInput" accept="image/*" capture="environment" hidden>
      <input type="file" id="galInput" accept="image/*" multiple hidden>`;

    let replaceIndex = -1;
    const cam = $('#camInput', body);
    const gal = $('#galInput', body);
    $$('[data-cam]', body).forEach((b) => { b.onclick = () => { replaceIndex = -1; cam.click(); }; });
    $('#galBtn', body)?.addEventListener('click', () => { replaceIndex = -1; gal.click(); });
    $$('[data-retake]', body).forEach((b) => { b.onclick = () => { replaceIndex = Number(b.dataset.retake); cam.click(); }; });
    $$('[data-del]', body).forEach((b) => {
      b.onclick = async () => {
        if (!(await kidConfirm('사진을 지울까요?', '🗑️'))) return;
        const [p] = d.photos.splice(Number(b.dataset.del), 1);
        revoke(p.id); persist(); photoStep();
      };
    });
    $$('[data-ocr]', body).forEach((b) => { b.onclick = () => runOcr(Number(b.dataset.ocr)); });
    $('#camHelp', body).onclick = () => kidInfo(
      '카메라를 쓸 수 없어요.\n선생님께 말해 주세요.\n\n(선생님: 기기 설정에서 브라우저의 카메라 권한을 허용하거나, [앨범]으로 사진을 골라 주세요)', '📷🚫',
    );

    const onFiles = async (files) => {
      if (!files.length) return;
      const wait = kidLoading('사진을 준비하고 있어요…');
      for (const f of files) {
        try {
          const blob = await compressImage(f);
          const item = { id: uuid(), blob };
          if (replaceIndex >= 0 && d.photos[replaceIndex]) {
            revoke(d.photos[replaceIndex].id); d.photos[replaceIndex] = item; replaceIndex = -1;
          } else if (d.photos.length < LIMITS.maxPhotos) d.photos.push(item);
        } catch (e) { toast(`📷 ${errorMessage(e)}`, 'error'); }
      }
      wait.close(); persist(); photoStep();
    };
    cam.onchange = () => { onFiles([...cam.files]); cam.value = ''; };
    gal.onchange = () => { onFiles([...gal.files]); gal.value = ''; };
  }

  /** 🔤 사진 속 글자 읽기 → 매번 어디에 넣을지 물어봄 (PRD 5-5) */
  async function runOcr(i) {
    const p = d.photos[i];
    if (!p) return;
    const wait = kidLoading('🔤 글자를 읽고 있어요…');
    let text = '';
    try {
      const r = await api.ai('ocr', { imageBase64: await blobToBase64(p.blob), mimeType: p.blob.type || 'image/jpeg' });
      text = String(r.text || '').trim();
    } catch (e) {
      wait.close(); kidInfo(`글자를 읽지 못했어요.\n${errorMessage(e)}`, '😢'); return;
    }
    wait.close();
    if (!text) { kidInfo('사진에서 글자를 찾지 못했어요.', '🔍'); return; }
    const pick = (to) => (el) => ({ to, text: el.querySelector('#ocrText').value.trim() });
    const choice = await openModal({
      className: 'kid-modal',
      html: `<div class="kid-modal-body"><div class="big-emoji">🔤</div>
        <textarea id="ocrText" class="kid-textarea" rows="4" aria-label="읽은 글자">${esc(text)}</textarea>
        <p class="kid-modal-text small">이 글자를 어디에 넣을까요?</p></div>`,
      actions: [
        { label: '❌ 안 넣기', value: null, variant: 'kid-ghost' },
        { label: '📋 복사', variant: 'kid-white', onClick: pick('copy') },
        { label: '🏷️ 이름에', variant: 'kid-sky', onClick: pick('name') },
        { label: '✏️ 관찰 내용에', variant: 'kid-green', onClick: pick('text') },
      ],
    });
    if (!choice?.text) return;
    if (choice.to === 'name') { d.organismName = choice.text.slice(0, 40); toast('🏷️ 이름에 넣었어요', 'success'); }
    if (choice.to === 'text') { d.observationText = [d.observationText, choice.text].filter(Boolean).join('\n'); toast('✏️ 관찰 내용에 넣었어요', 'success'); }
    if (choice.to === 'copy') { navigator.clipboard?.writeText(choice.text).then(() => toast('📋 복사했어요', 'success')).catch(() => {}); }
    persist();
  }

  /* =================== 2. 이름 =================== */
  function nameStep() {
    body.innerHTML = `
      <h2 class="kid-q"><span class="q-ico">🔍</span> 무엇을 봤나요?</h2>
      <div class="name-row">
        <input id="orgName" class="kid-input" maxlength="40" placeholder="이름을 써요" value="${esc(d.organismName)}" aria-label="관찰 대상 이름">
        ${speechSupported() ? '<button class="kid-round-btn mic" id="dictName" aria-label="말로 이름 넣기">🎤</button>' : ''}
      </div>
      <div class="quick-picks">
        ${QUICK_PICKS.map((q) => `<button class="pick ${d.organismName === q.label ? 'on' : ''}" data-pick="${esc(q.label)}">
          <span>${q.emoji}</span><small>${esc(q.label)}</small></button>`).join('')}
      </div>
      ${d.photos.length ? '<button class="kid-btn purple" id="aiId">✨ 이게 뭘까? 물어보기</button>' : ''}
      <div id="aiBox"></div>`;

    const input = $('#orgName', body);
    const markPicks = () => $$('[data-pick]', body).forEach((b) => b.classList.toggle('on', b.dataset.pick === d.organismName));
    input.oninput = () => { d.organismName = input.value; markPicks(); persist(); };
    $$('[data-pick]', body).forEach((b) => {
      b.onclick = () => { d.organismName = b.dataset.pick; input.value = d.organismName; markPicks(); persist(); };
    });

    const dictBtn = $('#dictName', body);
    if (dictBtn) {
      let dict = null;
      dictBtn.onclick = () => {
        if (dict) { dict.stop(); return; }
        dictBtn.classList.add('on'); dictBtn.textContent = '👂';
        dict = startDictation({
          onText: (f, i) => { input.value = `${f} ${i}`.trim(); },
          onEnd: (f) => {
            dict = null; dictBtn.classList.remove('on'); dictBtn.textContent = '🎤';
            if (f) { d.organismName = f.replace(/[.?!]$/, '').slice(0, 40); input.value = d.organismName; markPicks(); persist(); }
          },
          onError: (err) => {
            dict = null; dictBtn.classList.remove('on'); dictBtn.textContent = '🎤';
            if (err === 'not-allowed' || err === 'service-not-allowed') showMicHelp('denied');
          },
        });
      };
    }

    $('#aiId', body)?.addEventListener('click', async () => {
      const box = $('#aiBox', body);
      box.innerHTML = '<div class="ai-card loading"><span class="bounce">✨</span> 생각하는 중…</div>';
      try {
        const p = d.photos[0];
        const r = await api.ai('identify', { imageBase64: await blobToBase64(p.blob), mimeType: p.blob.type || 'image/jpeg' });
        box.innerHTML = `<div class="ai-card">
          ${mascot(56, 'wow')}
          <div class="ai-text"><b>${esc(r.name || '잘 모르겠어요')}</b>
            ${r.fact ? `<p>${esc(r.fact)}</p>` : ''}${r.question ? `<p>💭 ${esc(r.question)}</p>` : ''}</div>
          ${r.name ? '<button class="kid-btn green small" id="useAi">👍 이 이름 쓰기</button>' : ''}
        </div>`;
        $('#useAi', box)?.addEventListener('click', () => {
          d.organismName = String(r.name).slice(0, 40); input.value = d.organismName; markPicks(); persist();
          toast('🏷️ 이름을 넣었어요', 'success');
        });
      } catch (e) {
        box.innerHTML = `<div class="ai-card error">😢 지금은 대답할 수 없어요<small>${esc(errorMessage(e))}</small></div>`;
      }
    });
  }

  /* =================== 3. 이야기 (녹음 + 받아쓰기 + 글쓰기) =================== */
  function talkStep() {
    const recording = !!rec;
    body.innerHTML = `
      <h2 class="kid-q"><span class="q-ico">🎤</span> 이야기해 볼까요?</h2>
      <div class="rec-card ${recording ? 'on' : ''}">
        <button class="rec-btn ${recording ? 'on' : ''}" id="recBtn" aria-label="${recording ? '녹음 멈추기' : '녹음하기'}">${recording ? '⏹️' : '🎤'}</button>
        <div class="rec-info">
          <div class="rec-timer" id="recTimer">${recording ? mmss(rec.seconds) : (d.audio ? '다시 녹음하려면 눌러요' : '눌러서 말해요')}</div>
          <div class="rec-wave ${recording ? 'on' : ''}" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></div>
        </div>
      </div>
      <div id="playback"></div>
      <label class="kid-field"><span class="field-ico">🗣️ 내가 한 말</span>
        <textarea id="voiceText" class="kid-textarea" rows="3" maxlength="2000" placeholder="말하면 여기에 글자가 나와요">${esc(d.voiceText)}</textarea></label>
      <label class="kid-field"><span class="field-ico">✏️ 글로 쓰기</span>
        <textarea id="obsText" class="kid-textarea" rows="3" maxlength="2000" placeholder="본 것을 써요">${esc(d.observationText)}</textarea></label>
      <button class="kid-btn purple small" id="askQ">💡 질문 받기</button>
      <div id="qBox"></div>`;

    $('#recBtn', body).onclick = () => (rec ? stopRec(true) : startRec());
    $('#voiceText', body).oninput = (e) => { d.voiceText = e.target.value; persist(); };
    $('#obsText', body).oninput = (e) => { d.observationText = e.target.value; persist(); };
    $('#askQ', body).onclick = async () => {
      const box = $('#qBox', body);
      box.innerHTML = '<div class="ai-card loading"><span class="bounce">💡</span> 질문을 만드는 중…</div>';
      try {
        const r = await api.ai('questions', { organismName: d.organismName || '' });
        box.innerHTML = `<ul class="q-list">${(r.questions || []).map((q) => `<li>💭 ${esc(q)}</li>`).join('')}</ul>`;
      } catch (e) {
        box.innerHTML = `<div class="ai-card error">😢 지금은 질문을 만들 수 없어요<small>${esc(errorMessage(e))}</small></div>`;
      }
    };
    drawPlayback();
  }

  function drawPlayback() {
    const box = $('#playback', body);
    if (!box) return;
    if (!d.audio || rec) { box.innerHTML = ''; return; }
    box.innerHTML = `<div class="playback">
        <audio controls preload="metadata" src="${urlFor(d.audio.id, d.audio.blob)}"></audio>
        <button class="kid-btn white small" id="delAudio">🗑️ 지우기</button>
      </div>
      ${!d.voiceText.trim() ? '<button class="kid-btn sky small" id="transcribe">🔤 글자로 바꾸기</button>' : ''}`;
    $('#delAudio', box).onclick = async () => {
      if (!(await kidConfirm('녹음을 지울까요?', '🗑️'))) return;
      revoke(d.audio.id); d.audio = null; persist(); talkStep();
    };
    $('#transcribe', box)?.addEventListener('click', async () => {
      const wait = kidLoading('🔤 글자로 바꾸고 있어요…');
      try {
        const r = await api.ai('transcribe', { audioBase64: await blobToBase64(d.audio.blob), mimeType: d.audio.blob.type || 'audio/webm' });
        d.voiceText = String(r.text || '').trim(); persist(); talkStep();
        if (!d.voiceText) kidInfo('말소리를 찾지 못했어요.\n글로 써 볼까요?', '🔇');
      } catch (e) {
        kidInfo(`글자로 바꾸지 못했어요.\n직접 써 주세요.\n(${errorMessage(e)})`, '😢');
      } finally { wait.close(); }
    });
  }

  async function startRec() {
    if (!recordingSupported()) { kidInfo('이 기기에서는 녹음을 할 수 없어요.\n글로 써 주세요.', '🎤🚫'); return; }
    if (d.audio) {
      if (!(await kidConfirm('다시 녹음할까요?\n(전에 한 녹음은 지워져요)', '🎤'))) return;
      revoke(d.audio.id); d.audio = null;
    }
    const r = new VoiceRecorder();
    try { await r.start(); } catch (e) { showMicHelp(mediaErrorKind(e)); return; }
    rec = r;

    // 녹음과 동시에 자동 받아쓰기 (지원하는 브라우저에서)
    const base = d.voiceText.trim() ? `${d.voiceText.trim()} ` : '';
    if (speechSupported()) {
      dictation = startDictation({
        continuous: true,
        onText: (f, i) => {
          d.voiceText = `${base}${f}`.trim();
          const ta = $('#voiceText', body);
          if (ta) ta.value = `${base}${f} ${i}`.trim();
          persist();
        },
        onError: () => { dictation = null; }, // 받아쓰기가 안 돼도 녹음은 계속
      });
    }
    timer = setInterval(() => {
      if (!rec) return;
      const t = $('#recTimer', body);
      if (t) t.textContent = mmss(rec.seconds);
      if (rec.seconds >= LIMITS.maxRecordSec) stopRec(true);
    }, 500);
    talkStep();
  }

  async function stopRec(redraw) {
    if (!rec) return;
    clearInterval(timer); timer = null;
    dictation?.stop(); dictation = null;
    const r = rec; rec = null;
    const result = await r.stop();
    if (result?.blob?.size) { d.audio = { id: uuid(), blob: result.blob, durationSec: result.durationSec }; persist(); }
    if (redraw && STEPS[d.step].key === 'talk') talkStep();
  }

  function showMicHelp(kind) {
    const msg = {
      denied: '마이크를 쓸 수 없어요.\n선생님께 말해 주세요.\n\n(선생님: iPhone·iPad는 설정 > Safari > 마이크, Android는 주소창의 자물쇠 > 권한에서 마이크를 허용해 주세요)',
      missing: '마이크를 찾을 수 없어요.\n글로 써 볼까요?',
      busy: '다른 앱이 마이크를 쓰고 있어요.\n잠시 후 다시 해 봐요.',
    }[kind] || '녹음을 시작하지 못했어요.\n글로 써 볼까요?';
    kidInfo(msg, '🎤🚫');
  }

  /* =================== 4. 기분 =================== */
  function feelStep() {
    body.innerHTML = `
      <h2 class="kid-q"><span class="q-ico">😊</span> 기분이 어땠나요?</h2>
      <p class="kid-hint">여러 개 골라도 돼요</p>
      <div class="emotion-grid">
        ${EMOTIONS.map((e) => `<button class="emotion ${d.emotions.includes(e.label) ? 'on' : ''}" data-emo="${esc(e.label)}"
          style="--emo:${e.color}" aria-pressed="${d.emotions.includes(e.label)}">
          <span class="emo-face">${e.emoji}</span><span class="emo-lbl">${esc(e.label)}</span><span class="emo-check">✔</span></button>`).join('')}
      </div>`;
    $$('[data-emo]', body).forEach((b) => {
      b.onclick = () => {
        const l = b.dataset.emo;
        d.emotions = d.emotions.includes(l) ? d.emotions.filter((x) => x !== l) : [...d.emotions, l];
        b.classList.toggle('on'); b.setAttribute('aria-pressed', d.emotions.includes(l));
        persist();
      };
    });
  }

  /* =================== 5. 확인 & 저장 =================== */
  function saveStep() {
    const text = [d.voiceText, d.observationText].map((t) => t.trim()).filter(Boolean).join(' / ');
    body.innerHTML = `
      <h2 class="kid-q"><span class="q-ico">✅</span> 다 했나요?</h2>
      <div class="summary-card">
        <div class="sum-photos">${d.photos.length
          ? d.photos.map((p) => `<img src="${urlFor(p.id, p.blob)}" alt="">`).join('')
          : '<div class="sum-nophoto">🌿</div>'}</div>
        <button class="sum-row" data-go-step="1"><span>🔍</span><b>${esc(d.organismName.trim() || '❔')}</b></button>
        <button class="sum-row" data-go-step="3"><span>😊</span><b class="sum-emos">${d.emotions.length ? d.emotions.map(emotionEmoji).join(' ') : '❔'}</b></button>
        <button class="sum-row" data-go-step="2"><span>${d.audio ? '🎤' : '✏️'}</span><b class="sum-text">${esc(text || (d.audio ? '녹음했어요' : '❔'))}</b></button>
      </div>
      <p class="kid-hint">고치고 싶으면 눌러요 👆</p>`;
    $$('[data-go-step]', body).forEach((b) => { b.onclick = () => goStep(Number(b.dataset.goStep)); });
  }

  let saving = false;
  async function doSave() {
    if (saving) return; // 중복 저장 방지
    if (!hasContent(d)) { kidInfo('아직 비어 있어요!\n사진을 찍거나 말해 보세요.', '🤔'); return; }
    saving = true;
    await stopRec(false);
    persist.cancel();
    const btn = $('#saveBtn', root);
    btn.disabled = true; btn.textContent = '⏳ 저장 중…';
    const item = {
      observationId: d.observationId,
      createdAtMs: Date.now(),
      organismName: d.organismName.trim(),
      observationText: d.observationText.trim(),
      voiceText: d.voiceText.trim(),
      emotions: [...d.emotions],
      photos: d.photos.map((p) => ({ blob: p.blob })),
      audio: d.audio ? { blob: d.audio.blob } : null,
    };
    let result;
    try {
      result = await enqueue(item);
    } catch (e) {
      console.error(e);
      saving = false; btn.disabled = false; btn.textContent = '💾 저장하기';
      kidInfo('저장하지 못했어요.\n다시 눌러 주세요.', '😢');
      return;
    }
    saved = true;
    await idb.del('drafts', draftKey).catch(() => {});
    showDone(result);
  }

  function showDone(result) {
    const ok = result === 'saved';
    root.innerHTML = `
      <div class="kid-screen center-screen done-screen">
        <div class="confetti" aria-hidden="true">${'🍃🌼✨🌱🦋🌸'.repeat(3).match(/\p{Extended_Pictographic}/gu).map((c, i) =>
          `<i style="--x:${(i * 37) % 100}%;--d:${(i % 6) * 0.15}s">${c}</i>`).join('')}</div>
        ${mascot(150)}
        <div class="big-emoji pop">${ok ? '🎉' : '📦'}</div>
        <h1 class="kid-title">${ok ? '저장했어요!' : '잘 보관했어요!'}</h1>
        ${ok ? '' : '<p class="kid-sub">📶 인터넷이 연결되면 자동으로 저장돼요</p>'}
        <div class="kid-row">
          <a class="kid-btn white" href="#/kid" aria-label="처음으로">🏠</a>
          <a class="kid-btn yellow" href="#/kid/records">📚 내 기록</a>
          <button class="kid-btn green" id="againBtn">➕ 또 하기</button>
        </div>
      </div>`;
    $('#againBtn', root).onclick = () => go('kid/write');
  }

  drawStepper(); drawNav(); drawStep();

  /* ---------- 화면을 떠날 때 정리 ---------- */
  return async () => {
    if (rec) await stopRec(false);
    if (!saved) persist.flush();
    urls.forEach((u) => URL.revokeObjectURL(u));
    urls.clear();
  };
}
