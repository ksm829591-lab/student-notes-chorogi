/**
 * 데모 모드 구현 (Firebase 없이 체험용)
 * ------------------------------------------------------------
 * - 모든 데이터는 이 브라우저의 localStorage / IndexedDB 에만 저장됩니다.
 * - 실제 서비스와 똑같은 함수 목록을 제공하므로 화면 코드는 그대로 동작합니다.
 * - Gemini AI 는 연결되지 않으며, 예시 응답을 보여줍니다.
 */
import { idb } from '../db/idb.js';
import { uuid } from '../ui.js';
import { LIMITS } from '../config.js';

const DATA_KEY = 'chorogi-demo-data-v1';
const SESSION_KEY = 'chorogi-demo-session-v1';
const wait = (ms = 250) => new Promise((r) => setTimeout(r, ms));

function load() {
  try { return JSON.parse(localStorage.getItem(DATA_KEY)) || null; } catch { return null; }
}
function save(data) { localStorage.setItem(DATA_KEY, JSON.stringify(data)); notifyStudentWatchers(); }
function blank() { return { teachers: {}, classes: [], students: [], observations: [], setupCodes: {} }; }
function data() { return load() || blank(); }

function demoError(code, message) { const e = new Error(message); e.code = code; return e; }

/* ---- 학생 문서 실시간 감시(데모) ---- */
const studentWatchers = new Set();
function notifyStudentWatchers() {
  studentWatchers.forEach((w) => w.fire());
}

/** 처음 들어온 데모 교사에게 예시 학급·학생·기록을 만들어 줍니다. */
function seed(teacherId) {
  const d = data();
  if (d.classes.some((c) => c.teacherId === teacherId)) return;
  const now = Date.now();
  const classId = `cls_${uuid().slice(0, 8)}`;
  d.classes.push({ id: classId, classId, className: '햇살반', teacherId, createdAt: now - 86400000 * 14 });
  const kids = [['김하늘', '🐞'], ['이바다', '🐳'], ['박솔잎', '🐿️']];
  const studentIds = kids.map(([name, avatar], i) => {
    const studentId = `stu${uuid().slice(0, 8)}`;
    d.students.push({
      id: studentId, studentId, name, classId, teacherId, authUid: `stu_${studentId}`,
      profileImage: avatar, isActive: true, createdAt: now - 86400000 * (13 - i), sessionsRevokedAt: null,
    });
    return studentId;
  });
  const samples = [
    [0, '무당벌레', '빨간 등에 까만 점이 7개 있었어요. 손등에 올라왔어요.', '무당벌레가 내 손에 올라왔어', ['귀여워요', '신기해요'], 1],
    [1, '개미', '개미들이 줄을 서서 과자 부스러기를 옮겼어요.', '개미가 줄 서서 가요', ['재미있어요', '궁금해요'], 2],
    [2, '단풍잎', '빨간색이랑 노란색이 섞여 있었어요.', '', ['좋아요'], 3],
    [0, '달팽이', '비 온 뒤에 화단에서 봤어요. 아주 천천히 움직였어요.', '달팽이 집이 동글동글해', ['신기해요', '귀여워요'], 5],
    [1, '거미', '거미줄에 물방울이 맺혀 있었어요.', '거미 무서워', ['무서워요', '신기해요'], 6],
    [2, '애벌레', '초록색 애벌레가 잎을 먹고 있었어요.', '꼬물꼬물 움직여', ['징그러워요', '궁금해요'], 8],
  ];
  samples.forEach(([si, organismName, observationText, voiceText, emotions, daysAgo]) => {
    const s = d.students.find((x) => x.studentId === studentIds[si]);
    const id = uuid();
    d.observations.push({
      id, observationId: id, studentId: s.studentId, studentUid: s.authUid, classId, teacherId,
      organismName, observationText, voiceText, emotions, photos: [], voiceRecordingPath: '', voiceRecordingLink: '',
      createdAt: now - 86400000 * daysAgo - 3600000 * 2, updatedAt: now - 86400000 * daysAgo,
    });
  });
  save(d);
}

export function createDemoApi() {
  const authListeners = new Set();
  const getSession = () => { try { return JSON.parse(localStorage.getItem(SESSION_KEY)); } catch { return null; } };
  const setSession = (s) => {
    if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s)); else localStorage.removeItem(SESSION_KEY);
    authListeners.forEach((cb) => cb(s));
  };
  const me = () => getSession();
  const requireTeacher = () => { const s = me(); if (s?.role !== 'teacher') throw demoError('permission-denied', '교사 권한이 필요합니다.'); return s; };
  const mediaUrls = new Map();

  function loginTeacher(email, name) {
    const d = data();
    const key = email.toLowerCase();
    if (!d.teachers[key]) { d.teachers[key] = { uid: `t_${uuid().slice(0, 8)}`, email: key, name: name || key.split('@')[0] }; save(d); }
    const t = d.teachers[key];
    seed(t.uid);
    setSession({ uid: t.uid, role: 'teacher', name: t.name, email: t.email, authTime: Date.now() });
  }

  function studentSession(st) {
    return { uid: st.authUid, role: 'student', studentId: st.studentId, classId: st.classId, teacherId: st.teacherId, name: st.name, authTime: Date.now() };
  }

  return {
    mode: 'demo',
    currentUid: () => me()?.uid || null,

    /* ---------- 인증 ---------- */
    onAuth(cb) {
      authListeners.add(cb);
      setTimeout(() => cb(getSession()), 0);
      return () => authListeners.delete(cb);
    },
    async signInEmail(email) { await wait(); if (!email) throw demoError('auth/invalid-email', '이메일을 입력해 주세요.'); loginTeacher(email); },
    async signUpEmail(name, email) { await wait(); loginTeacher(email, name); },
    async signInGoogle() { await wait(); loginTeacher('demo.teacher@gmail.com', '데모 선생님'); },
    async resetPassword() { await wait(); },
    async signOut() { setSession(null); },

    async redeemSetupCode(code) {
      await wait(400);
      const raw = String(code).toUpperCase().replace(/[^A-Z0-9]/g, '');
      const d = data();
      const info = d.setupCodes[raw];
      if (!info) throw demoError('not-found', '코드를 찾을 수 없어요. 다시 확인해 주세요.');
      if (info.used) throw demoError('failed-precondition', '이미 사용한 코드예요. 새 코드를 만들어 주세요.');
      if (info.expiresAt < Date.now()) throw demoError('deadline-exceeded', '코드 사용 시간이 지났어요. 새 코드를 만들어 주세요.');
      const st = d.students.find((s) => s.studentId === info.studentId);
      if (!st?.isActive) throw demoError('permission-denied', '사용이 중지된 학생 계정이에요.');
      info.used = true; save(d);
      setSession(studentSession(st));
    },
    async setupThisDevice(studentId) {
      const { code } = await this.createSetupCode(studentId);
      await this.redeemSetupCode(code);
    },

    /* ---------- 학급 ---------- */
    async listClasses() { const s = requireTeacher(); return data().classes.filter((c) => c.teacherId === s.uid); },
    async createClass(className) {
      const s = requireTeacher(); const d = data(); const classId = `cls_${uuid().slice(0, 8)}`;
      d.classes.push({ id: classId, classId, className, teacherId: s.uid, createdAt: Date.now() }); save(d); return classId;
    },
    async renameClass(classId, className) {
      const s = requireTeacher(); const d = data(); const c = d.classes.find((x) => x.classId === classId && x.teacherId === s.uid);
      if (c) { c.className = className; save(d); }
    },

    /* ---------- 학생 ---------- */
    async listStudents() { const s = requireTeacher(); return data().students.filter((x) => x.teacherId === s.uid); },
    async createStudent({ classId, name, profileImage }) {
      await wait(150); const s = requireTeacher(); const d = data();
      if (!d.classes.some((c) => c.classId === classId && c.teacherId === s.uid)) throw demoError('permission-denied', '학급 권한이 없습니다.');
      const studentId = `stu${uuid().slice(0, 8)}`;
      d.students.push({ id: studentId, studentId, name, classId, teacherId: s.uid, authUid: `stu_${studentId}`, profileImage: profileImage || '🌱', isActive: true, createdAt: Date.now(), sessionsRevokedAt: null });
      save(d); return { studentId };
    },
    async updateStudent(studentId, { name, profileImage }) {
      const s = requireTeacher(); const d = data(); const st = d.students.find((x) => x.studentId === studentId && x.teacherId === s.uid);
      if (st) { st.name = name; st.profileImage = profileImage; save(d); }
    },
    async setStudentActive(studentId, isActive) {
      const s = requireTeacher(); const d = data(); const st = d.students.find((x) => x.studentId === studentId && x.teacherId === s.uid);
      if (st) { st.isActive = !!isActive; if (!isActive) st.sessionsRevokedAt = Date.now(); save(d); }
    },
    async revokeStudentSessions(studentId) {
      const s = requireTeacher(); const d = data(); const st = d.students.find((x) => x.studentId === studentId && x.teacherId === s.uid);
      if (st) { st.sessionsRevokedAt = Date.now(); save(d); }
    },
    async createSetupCode(studentId) {
      await wait(200); const s = requireTeacher(); const d = data();
      const st = d.students.find((x) => x.studentId === studentId && x.teacherId === s.uid);
      if (!st) throw demoError('not-found', '학생을 찾을 수 없습니다.');
      if (!st.isActive) throw demoError('failed-precondition', '비활성화된 학생입니다. 먼저 활성화해 주세요.');
      const ALPH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      const raw = [...crypto.getRandomValues(new Uint8Array(8))].map((b) => ALPH[b % 32]).join('');
      const expiresAt = Date.now() + LIMITS.setupCodeMinutes * 60000;
      d.setupCodes[raw] = { studentId, expiresAt, used: false }; save(d);
      return { code: `${raw.slice(0, 4)}-${raw.slice(4)}`, expiresAt };
    },
    watchStudent(studentId, cb) {
      const w = { fire: () => cb(data().students.find((x) => x.studentId === studentId) || null) };
      studentWatchers.add(w); setTimeout(w.fire, 0);
      // 다른 탭(교사 화면)에서 바뀐 내용도 감지
      const onStorage = (e) => { if (e.key === DATA_KEY) w.fire(); };
      window.addEventListener('storage', onStorage);
      return () => { studentWatchers.delete(w); window.removeEventListener('storage', onStorage); };
    },

    /* ---------- 관찰일지 ---------- */
    async listMyObservations() {
      const s = me(); return data().observations.filter((o) => o.studentUid === s?.uid).sort((a, b) => b.createdAt - a.createdAt);
    },
    async listTeacherObservations() {
      const s = requireTeacher(); return data().observations.filter((o) => o.teacherId === s.uid).sort((a, b) => b.createdAt - a.createdAt);
    },
    async saveObservation(o, session) {
      await wait(300);
      if (!navigator.onLine) throw demoError('unavailable', '오프라인');
      const d = data();
      const st = d.students.find((x) => x.studentId === session.studentId);
      if (!st?.isActive) throw demoError('permission-denied', '사용이 중지된 계정입니다.');
      if (d.observations.some((x) => x.observationId === o.observationId)) return { duplicated: true };
      d.observations.push({
        id: o.observationId, observationId: o.observationId, studentId: session.studentId, studentUid: session.uid,
        classId: session.classId, teacherId: session.teacherId, organismName: o.organismName || '',
        observationText: o.observationText || '', voiceText: o.voiceText || '', emotions: o.emotions || [],
        photos: o.photos || [], voiceRecordingPath: o.voice?.fileId || '', voiceRecordingLink: o.voice?.webViewLink || '',
        createdAt: o.createdAtMs || Date.now(), updatedAt: Date.now(),
      });
      save(d); return { duplicated: false };
    },
    async updateObservation(id, patch) {
      const s = requireTeacher(); const d = data(); const o = d.observations.find((x) => x.id === id && x.teacherId === s.uid);
      if (!o) throw demoError('not-found', '기록을 찾을 수 없습니다.');
      Object.assign(o, patch, { updatedAt: Date.now(), updatedBy: s.uid }); save(d);
    },
    async deleteObservation(id) {
      const s = requireTeacher(); const d = data(); d.observations = d.observations.filter((x) => !(x.id === id && x.teacherId === s.uid)); save(d);
    },

    /* ---------- 파일 (데모: IndexedDB 에 저장) ---------- */
    async uploadMedia({ blob, kind, observationId, index }) {
      await wait(300);
      if (!navigator.onLine) throw demoError('unavailable', '오프라인');
      const fileId = `demo_${kind}_${observationId.slice(0, 8)}_${index}`;
      await idb.set('demo', fileId, blob);
      return { fileId, name: `${kind}-${index + 1}`, mimeType: blob.type, webViewLink: '(데모 모드: 이 브라우저에만 저장됨)', storage: 'demo' };
    },
    async mediaUrl(fileId) {
      if (!fileId) return '';
      if (mediaUrls.has(fileId)) return mediaUrls.get(fileId);
      const blob = await idb.get('demo', fileId);
      if (!blob) throw new Error('파일이 없어요');
      const url = URL.createObjectURL(blob); mediaUrls.set(fileId, url); return url;
    },

    /* ---------- AI (데모: 예시 응답) ---------- */
    async ai(action, payload = {}) {
      await wait(900);
      switch (action) {
        case 'identify': return { name: '무당벌레', fact: '(데모 예시) 무당벌레는 진딧물을 먹어서 식물을 지켜 줘요.', question: '점이 몇 개 있는지 세어 볼까요?', demo: true };
        case 'questions': return { questions: [`${payload.organismName || '이것'}은 무슨 색이에요?`, '만져 보면 어떤 느낌일까요?', '어디에 살고 있었나요?'], demo: true };
        case 'ocr': return { text: '(데모 예시) 사진 속 글자: 무궁화 - 우리나라 꽃', demo: true };
        case 'transcribe': throw demoError('unavailable', '데모 모드에서는 AI 받아쓰기를 쓸 수 없어요. 글로 직접 써 주세요.');
        case 'summary': {
          const list = data().observations.filter((o) => o.studentId === payload.studentId);
          const names = [...new Set(list.map((o) => o.organismName).filter(Boolean))];
          const emo = {}; list.forEach((o) => (o.emotions || []).forEach((e) => { emo[e] = (emo[e] || 0) + 1; }));
          const top = Object.entries(emo).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k]) => k);
          return { summary: `(데모 요약 · AI 미연결)\n총 ${list.length}개의 관찰 기록이 있습니다.\n관찰한 대상: ${names.join(', ') || '없음'}\n자주 고른 감정: ${top.join(', ') || '없음'}\n\n실제 서비스에서는 Gemini 가 관심 주제, 표현의 변화, 다음 활동 제안을 정리해 드립니다.`, demo: true };
        }
        default: throw demoError('invalid-argument', '알 수 없는 AI 기능');
      }
    },
  };
}
