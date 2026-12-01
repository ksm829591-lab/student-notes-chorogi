/**
 * 데이터 다운로드: 전체 학생 통합 엑셀 / 학생별 개별 엑셀 (PRD 5-7)
 */
import {
  $, $$, esc, toast, errorMessage,
} from '../ui.js';
import { icon } from '../lib/art.js';
import { EXCEL_COLUMNS } from '../constants.js';
import { downloadObservationsExcel } from '../lib/excel.js';
import { teacherShell, loadTeacherData, emptyState } from './shell.js';

export async function renderExport(root, { session }) {
  const el = teacherShell(root, session, 'export');
  let data;
  try { data = await loadTeacherData(true); } catch (e) {
    el.innerHTML = `<div class="alert alert-error">${esc(errorMessage(e))}</div>`; return;
  }
  const { classes, students, observations, classMap } = data;
  const countOf = (sid) => observations.filter((o) => o.studentId === sid).length;

  el.innerHTML = `
    <div class="page-head"><div><h1>데이터 다운로드</h1>
      <p class="muted">관찰일지를 엑셀(.xlsx) 파일로 내려받습니다.</p></div></div>

    <section class="card">
      <div class="card-head"><h2>전체 학생 통합 파일</h2></div>
      <div class="export-row">
        <label class="field sm"><span>범위</span>
          <select id="scope"><option value="">전체 학급 (${observations.length}건)</option>
            ${classes.map((c) => { const id = c.classId || c.id; return `<option value="${esc(id)}">${esc(c.className)} (${observations.filter((o) => o.classId === id).length}건)</option>`; }).join('')}
          </select></label>
        <button class="btn btn-primary" id="dlAll">${icon('download')} 통합 엑셀 다운로드</button>
      </div>
      <p class="muted small">포함 항목: ${EXCEL_COLUMNS.map(esc).join(', ')} · '요약' 시트에 학생별 기록 수가 함께 들어갑니다.</p>
    </section>

    <section class="card">
      <div class="card-head"><h2>학생별 개별 파일</h2></div>
      ${students.length ? `<div class="table-wrap"><table class="table">
        <thead><tr><th>학생</th><th>학급</th><th class="num">기록 수</th><th class="right">다운로드</th></tr></thead>
        <tbody>${students.map((s) => { const sid = s.studentId || s.id; const n = countOf(sid); return `<tr>
          <td><span class="avatar">${esc(s.profileImage || '🌱')}</span> ${esc(s.name)}${s.isActive ? '' : ' <span class="badge badge-gray">비활성</span>'}</td>
          <td>${esc(classMap.get(s.classId)?.className || '-')}</td>
          <td class="num">${n}</td>
          <td class="right"><button class="btn btn-sm btn-outline" data-dl="${esc(sid)}">${icon('download', 15)} 엑셀</button></td></tr>`; }).join('')}
        </tbody></table></div>` : emptyState('등록된 학생이 없습니다', '학생 관리에서 학생을 먼저 등록해 주세요.')}
    </section>
    <p class="muted small">· 사진·음성 링크는 Google Drive 주소입니다. 링크를 열려면 해당 Drive 폴더에 대한 접근 권한이 필요합니다.</p>`;

  const run = async (btn, list, label) => {
    btn.disabled = true;
    try {
      const name = await downloadObservationsExcel(list, { ...data, label });
      toast(`${name} 파일을 내려받았습니다.`, 'success');
    } catch (e) {
      toast(`엑셀 다운로드에 실패했습니다: ${errorMessage(e)}`, 'error', 5000);
    } finally { btn.disabled = false; }
  };

  $('#dlAll', el).onclick = (e) => {
    const scope = $('#scope', el).value;
    const list = scope ? observations.filter((o) => o.classId === scope) : observations;
    run(e.currentTarget, list, scope ? `${classMap.get(scope)?.className || '학급'}_전체` : '전체학생');
  };
  $$('[data-dl]', el).forEach((b) => {
    b.onclick = () => {
      const s = data.studentMap.get(b.dataset.dl);
      run(b, observations.filter((o) => o.studentId === b.dataset.dl), s?.name || '학생');
    };
  });
}
