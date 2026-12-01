/**
 * 관찰일지 관리: 전체 목록, 학급·학생·날짜·관찰 대상·감정 필터, 상세 보기, 수정, 삭제, AI 요약
 */
import { api } from '../api/index.js';
import { EMOTIONS, emotionEmoji } from '../constants.js';
import {
  $, $$, esc, fmtDate, toDate, toast, openModal, confirmModal, errorMessage,
} from '../ui.js';
import { icon } from '../lib/art.js';
import { downloadObservationsExcel } from '../lib/excel.js';
import { teacherShell, loadTeacherData, emptyState } from './shell.js';

// 다른 메뉴에 다녀와도 필터가 유지되도록 바깥에 보관
const filters = { classId: '', studentId: '', from: '', to: '', q: '', emotions: [] };

export async function renderObservations(root, { session }) {
  const el = teacherShell(root, session, 'observations');
  let data;
  try { data = await loadTeacherData(); } catch (e) {
    el.innerHTML = `<div class="alert alert-error">${esc(errorMessage(e))}</div>`; return;
  }

  el.innerHTML = `
    <div class="page-head">
      <div><h1>관찰일지 관리</h1><p class="muted">학생들의 관찰 기록을 확인하고 수정합니다.</p></div>
      <div class="actions">
        <button class="btn btn-outline" id="aiSummary" title="학생을 선택하면 사용할 수 있습니다">${icon('sparkle')} AI 관찰 요약</button>
        <button class="btn btn-outline" id="exportNow">${icon('download')} 현재 목록 엑셀</button>
      </div>
    </div>
    <section class="card filters" aria-label="검색 및 필터">
      <div class="filter-row">
        <label class="field sm"><span>학급</span><select id="fClass"></select></label>
        <label class="field sm"><span>학생</span><select id="fStudent"></select></label>
        <label class="field sm"><span>시작일</span><input type="date" id="fFrom"></label>
        <label class="field sm"><span>종료일</span><input type="date" id="fTo"></label>
        <label class="field sm grow"><span>관찰 대상·내용 검색</span>
          <span class="input-icon">${icon('search', 16)}<input id="fQ" placeholder="예: 개미" autocomplete="off"></span></label>
      </div>
      <div class="filter-row">
        <div class="emo-filter" role="group" aria-label="감정 필터">
          ${EMOTIONS.map((e) => `<button class="chip sm" data-emo="${esc(e.label)}">${e.emoji} ${esc(e.label)}</button>`).join('')}
        </div>
        <button class="btn btn-sm btn-ghost" id="fReset">필터 초기화</button>
      </div>
    </section>
    <div class="result-meta" id="meta"></div>
    <div id="results"></div>`;

  const fClass = $('#fClass', el);
  const fStudent = $('#fStudent', el);

  function fillSelects() {
    fClass.innerHTML = `<option value="">전체 학급</option>${data.classes.map((c) =>
      `<option value="${esc(c.classId || c.id)}">${esc(c.className)}</option>`).join('')}`;
    fClass.value = filters.classId;
    const studs = data.students.filter((s) => !filters.classId || s.classId === filters.classId);
    if (filters.studentId && !studs.some((s) => (s.studentId || s.id) === filters.studentId)) filters.studentId = '';
    fStudent.innerHTML = `<option value="">전체 학생</option>${studs.map((s) =>
      `<option value="${esc(s.studentId || s.id)}">${esc(s.name)}${s.isActive ? '' : ' (비활성)'}</option>`).join('')}`;
    fStudent.value = filters.studentId;
    $('#fFrom', el).value = filters.from;
    $('#fTo', el).value = filters.to;
    $('#fQ', el).value = filters.q;
    $$('[data-emo]', el).forEach((b) => b.classList.toggle('on', filters.emotions.includes(b.dataset.emo)));
    $('#aiSummary', el).disabled = !filters.studentId;
  }

  function filtered() {
    const from = filters.from ? new Date(`${filters.from}T00:00:00`).getTime() : -Infinity;
    const to = filters.to ? new Date(`${filters.to}T23:59:59`).getTime() : Infinity;
    const q = filters.q.trim().toLowerCase();
    return data.observations.filter((o) => {
      const t = toDate(o.createdAt)?.getTime() || 0;
      if (filters.classId && o.classId !== filters.classId) return false;
      if (filters.studentId && o.studentId !== filters.studentId) return false;
      if (t < from || t > to) return false;
      if (filters.emotions.length && !filters.emotions.some((e) => (o.emotions || []).includes(e))) return false;
      if (q && ![o.organismName, o.observationText, o.voiceText].some((v) => String(v || '').toLowerCase().includes(q))) return false;
      return true;
    });
  }

  function drawResults() {
    const list = filtered();
    $('#meta', el).innerHTML = `총 <b>${list.length}</b>건${list.length !== data.observations.length ? ` <span class="muted">(전체 ${data.observations.length}건 중)</span>` : ''}`;
    const res = $('#results', el);
    if (!list.length) { res.innerHTML = emptyState('조건에 맞는 기록이 없습니다', '필터를 바꾸거나 초기화해 보세요.'); return; }
    res.innerHTML = `<div class="card flush"><div class="table-wrap"><table class="table obs-table">
      <thead><tr><th class="thumb-col">사진</th><th>작성일</th><th>학생</th><th>관찰 대상</th><th>감정</th><th class="hide-sm">내용</th><th class="hide-sm">녹음</th></tr></thead>
      <tbody>${list.map((o) => `<tr class="clickable" data-id="${esc(o.id)}" tabindex="0">
        <td class="thumb-col"><div class="thumb" ${o.photos?.[0]?.fileId ? `data-file="${esc(o.photos[0].fileId)}"` : ''}>${o.photos?.length ? icon('image', 16) : '<span class="muted">-</span>'}</div></td>
        <td class="nowrap">${esc(fmtDate(o.createdAt, 'datetime'))}</td>
        <td class="nowrap">${esc(data.studentMap.get(o.studentId)?.name || '(삭제됨)')}</td>
        <td>${esc(o.organismName || '-')}</td>
        <td class="emo-cell">${(o.emotions || []).map(emotionEmoji).join(' ')}</td>
        <td class="hide-sm ellipsis">${esc(o.observationText || o.voiceText || '')}</td>
        <td class="hide-sm">${o.voiceRecordingPath ? icon('mic', 16) : ''}</td></tr>`).join('')}
      </tbody></table></div></div>`;
    $$('tr[data-id]', res).forEach((tr) => {
      const open = () => openDetail(data.observations.find((x) => x.id === tr.dataset.id));
      tr.onclick = open;
      tr.onkeydown = (e) => { if (e.key === 'Enter') open(); };
    });
    // 사진 썸네일 불러오기 (화면에 보이는 것부터)
    const io = new IntersectionObserver((entries) => entries.forEach((en) => {
      if (!en.isIntersecting) return;
      io.unobserve(en.target);
      api.mediaUrl(en.target.dataset.file).then((u) => { en.target.innerHTML = `<img src="${u}" alt="">`; }).catch(() => {});
    }), { rootMargin: '200px' });
    $$('[data-file]', res).forEach((t) => io.observe(t));
  }

  /* ---------- 상세 보기 · 수정 · 삭제 ---------- */
  async function openDetail(o) {
    if (!o) return;
    const st = data.studentMap.get(o.studentId);
    let emos = [...(o.emotions || [])];
    const action = await openModal({
      title: `${st?.name || ''} · ${fmtDate(o.createdAt, 'datetime')}`,
      className: 'wide',
      html: `
        <div class="detail-grid">
          <div class="detail-media">
            ${o.photos?.length ? o.photos.map((p) => `<div class="media-box" data-file="${esc(p.fileId)}"><span class="spinner"></span></div>`).join('') : '<div class="media-box empty">사진 없음</div>'}
            ${o.voiceRecordingPath ? `<div class="audio-box" data-audio="${esc(o.voiceRecordingPath)}"><span class="muted">녹음 불러오는 중…</span></div>` : ''}
            ${o.photos?.some((p) => p.webViewLink?.startsWith('http')) ? `<div class="links">${o.photos.map((p, i) => (p.webViewLink?.startsWith('http') ? `<a href="${esc(p.webViewLink)}" target="_blank" rel="noopener">Drive 사진 ${i + 1}</a>` : '')).join(' · ')}</div>` : ''}
          </div>
          <form class="form detail-form" id="editForm">
            <label class="field"><span>관찰 대상</span><input name="organismName" maxlength="60" value="${esc(o.organismName)}"></label>
            <div class="field"><span>감정</span><div class="emo-filter">${EMOTIONS.map((e) =>
              `<button type="button" class="chip sm ${emos.includes(e.label) ? 'on' : ''}" data-edit-emo="${esc(e.label)}">${e.emoji} ${esc(e.label)}</button>`).join('')}</div></div>
            <label class="field"><span>관찰 내용</span><textarea name="observationText" rows="4" maxlength="5000">${esc(o.observationText)}</textarea></label>
            <label class="field"><span>음성 텍스트 (받아쓰기)</span><textarea name="voiceText" rows="3" maxlength="5000">${esc(o.voiceText)}</textarea></label>
            <p class="muted small">학급: ${esc(data.classMap.get(o.classId)?.className || '-')} · 작성 ${esc(fmtDate(o.createdAt, 'datetime'))}${o.updatedBy ? ` · 교사 수정 ${esc(fmtDate(o.updatedAt, 'datetime'))}` : ''}</p>
          </form>
        </div>`,
      onOpen: (m) => {
        $$('[data-edit-emo]', m).forEach((b) => {
          b.onclick = () => {
            const l = b.dataset.editEmo;
            emos = emos.includes(l) ? emos.filter((x) => x !== l) : [...emos, l];
            b.classList.toggle('on');
          };
        });
        $$('[data-file]', m).forEach((box) => {
          api.mediaUrl(box.dataset.file)
            .then((u) => { box.innerHTML = `<a href="${u}" target="_blank" rel="noopener"><img src="${u}" alt="관찰 사진"></a>`; })
            .catch(() => { box.innerHTML = '<span class="muted">사진을 불러오지 못했습니다</span>'; });
        });
        const a = $('[data-audio]', m);
        if (a) api.mediaUrl(a.dataset.audio).then((u) => { a.innerHTML = `<audio controls src="${u}"></audio>`; }).catch(() => { a.innerHTML = '<span class="muted">녹음을 불러오지 못했습니다</span>'; });
      },
      actions: [
        { label: `${icon('trash', 15)} 삭제`, value: 'delete', variant: 'danger-ghost' },
        { label: '닫기', value: null, variant: 'ghost' },
        {
          label: '저장', variant: 'primary',
          onClick: async (m) => {
            const f = new FormData($('#editForm', m));
            const patch = {
              organismName: String(f.get('organismName') || '').trim(),
              observationText: String(f.get('observationText') || '').trim(),
              voiceText: String(f.get('voiceText') || '').trim(),
              emotions: emos,
            };
            try {
              await api.updateObservation(o.id, patch);
              Object.assign(o, patch, { updatedBy: session.uid, updatedAt: new Date() });
              toast('저장했습니다.', 'success');
              return 'saved';
            } catch (e) { toast(errorMessage(e), 'error'); return false; }
          },
        },
      ],
    });
    if (action === 'saved') drawResults();
    if (action === 'delete') {
      if (!(await confirmModal('이 관찰일지를 삭제할까요? 삭제한 기록은 되돌릴 수 없습니다.', { title: '기록 삭제', okLabel: '삭제', danger: true }))) return;
      try {
        await api.deleteObservation(o.id);
        data.observations = data.observations.filter((x) => x.id !== o.id);
        toast('삭제했습니다.', 'success'); drawResults();
      } catch (e) { toast(errorMessage(e), 'error'); }
    }
  }

  /* ---------- 이벤트 ---------- */
  fClass.onchange = () => { filters.classId = fClass.value; fillSelects(); drawResults(); };
  fStudent.onchange = () => { filters.studentId = fStudent.value; $('#aiSummary', el).disabled = !filters.studentId; drawResults(); };
  $('#fFrom', el).onchange = (e) => { filters.from = e.target.value; drawResults(); };
  $('#fTo', el).onchange = (e) => { filters.to = e.target.value; drawResults(); };
  let qt;
  $('#fQ', el).oninput = (e) => { clearTimeout(qt); qt = setTimeout(() => { filters.q = e.target.value; drawResults(); }, 200); };
  $$('[data-emo]', el).forEach((b) => {
    b.onclick = () => {
      const l = b.dataset.emo;
      filters.emotions = filters.emotions.includes(l) ? filters.emotions.filter((x) => x !== l) : [...filters.emotions, l];
      b.classList.toggle('on'); drawResults();
    };
  });
  $('#fReset', el).onclick = () => { Object.assign(filters, { classId: '', studentId: '', from: '', to: '', q: '', emotions: [] }); fillSelects(); drawResults(); };

  $('#exportNow', el).onclick = async () => {
    try {
      const name = await downloadObservationsExcel(filtered(), { ...data, label: '검색결과' });
      toast(`${name} 파일을 내려받았습니다.`, 'success');
    } catch (e) { toast(`엑셀 다운로드 실패: ${errorMessage(e)}`, 'error'); }
  };

  $('#aiSummary', el).onclick = async () => {
    const st = data.studentMap.get(filters.studentId);
    if (!st) return;
    openModal({
      title: `${st.name} 학생 관찰 요약 (AI)`,
      html: '<div id="sumBox" class="ai-summary"><span class="spinner"></span> Gemini가 기록을 정리하고 있습니다…</div><p class="hint">AI 요약은 참고용입니다. 내용을 꼭 확인해 주세요.</p>',
      onOpen: async (m) => {
        try {
          const r = await api.ai('summary', { studentId: filters.studentId });
          $('#sumBox', m).textContent = r.summary || '요약할 내용이 없습니다.';
        } catch (e) { $('#sumBox', m).innerHTML = `<span class="form-error">${esc(errorMessage(e))}</span>`; }
      },
      actions: [{ label: '닫기', variant: 'primary' }],
    });
  };

  fillSelects();
  drawResults();
}
