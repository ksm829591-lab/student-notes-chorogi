/**
 * 엑셀(.xlsx) 다운로드
 * ------------------------------------------------------------
 * SheetJS(XLSX) 라이브러리를 필요할 때만 불러옵니다.
 * CDN 을 먼저 시도하고, 실패하면 함께 들어 있는 vendor/xlsx.full.min.js 를 사용합니다.
 */
import { EXCEL_COLUMNS } from '../constants.js';
import { fmtDate, toDate } from '../ui.js';

const SOURCES = [
  'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js',
  'vendor/xlsx.full.min.js',
];
let loading = null;

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src; s.async = true;
    s.onload = () => (window.XLSX ? resolve(window.XLSX) : reject(new Error('XLSX 없음')));
    s.onerror = () => { s.remove(); reject(new Error(`불러오기 실패: ${src}`)); };
    document.head.appendChild(s);
  });
}

async function loadXLSX() {
  if (window.XLSX) return window.XLSX;
  if (!loading) {
    loading = (async () => {
      for (const src of SOURCES) {
        try { return await loadScript(src); } catch { /* 다음 주소 시도 */ }
      }
      loading = null;
      throw new Error('엑셀 기능을 불러오지 못했어요. 인터넷 연결을 확인해 주세요.');
    })();
  }
  return loading;
}

/** 관찰일지 1건 → 엑셀 1행 */
function toRow(o, studentMap, classMap) {
  const st = studentMap.get(o.studentId);
  return {
    '학생 이름': st?.name || '(삭제된 학생)',
    '학급': classMap.get(o.classId)?.className || '',
    '작성 날짜': fmtDate(o.createdAt, 'iso'),
    '관찰 대상': o.organismName || '',
    '감정': (o.emotions || []).join(', '),
    '관찰 내용': o.observationText || '',
    '음성 텍스트': o.voiceText || '',
    '사진 링크': (o.photos || []).map((p) => p?.webViewLink || p?.fileId || '').filter(Boolean).join('\n'),
    '음성 링크': o.voiceRecordingLink || o.voiceRecordingPath || '',
    '생성 시간': fmtDate(o.createdAt, 'isoDateTime'),
  };
}

/** 파일 이름에 쓸 수 없는 글자 제거 */
const safe = (s) => String(s).replace(/[\\/:*?"<>|]/g, '_').slice(0, 40);

/**
 * 엑셀 파일 만들기 + 내려받기
 * @param {Array} observations 관찰일지 목록
 * @param {string} label 파일 이름에 들어갈 이름(예: '전체', '김하늘')
 */
export async function downloadObservationsExcel(observations, { studentMap, classMap, label }) {
  const XLSX = await loadXLSX();
  const rows = [...observations]
    .sort((a, b) => (toDate(a.createdAt)?.getTime() || 0) - (toDate(b.createdAt)?.getTime() || 0))
    .map((o) => toRow(o, studentMap, classMap));

  const ws = XLSX.utils.json_to_sheet(rows, { header: EXCEL_COLUMNS });
  ws['!cols'] = [10, 10, 12, 14, 18, 40, 40, 40, 30, 20].map((wch) => ({ wch }));
  ws['!autofilter'] = { ref: `A1:J${Math.max(rows.length + 1, 1)}` };

  // 요약 시트: 학생별 기록 수
  const counts = {};
  observations.forEach((o) => {
    const name = studentMap.get(o.studentId)?.name || '(삭제된 학생)';
    counts[name] = (counts[name] || 0) + 1;
  });
  const summary = XLSX.utils.json_to_sheet(
    Object.entries(counts).sort((a, b) => a[0].localeCompare(b[0], 'ko')).map(([name, n]) => ({ '학생 이름': name, '기록 수': n })),
    { header: ['학생 이름', '기록 수'] },
  );
  summary['!cols'] = [{ wch: 14 }, { wch: 10 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, '관찰일지');
  XLSX.utils.book_append_sheet(wb, summary, '요약');
  const fileName = `초록이노트_${safe(label)}_${fmtDate(new Date(), 'compact')}.xlsx`;
  XLSX.writeFile(wb, fileName);
  return fileName;
}
