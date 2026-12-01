/**
 * 초록이노트 Cloud Functions (서버 측 기능)
 * ============================================================
 * 화면(브라우저)에서는 할 수 없거나, 하면 안 되는 일을 여기서 처리합니다.
 *
 *  [교사 · 학생 계정]
 *   ensureTeacherProfile  : 처음 로그인한 교사에게 교사 권한(role=teacher) 부여
 *   createStudent         : 학생별 개별 계정 생성 (교사 권한 확인)
 *   setStudentActive      : 학생 계정 활성화 / 비활성화
 *   revokeStudentSessions : 학생 기기 원격 로그아웃
 *   createSetupCode       : 학생 기기 연결 코드 발급 (최초 로그인 설정)
 *   redeemSetupCode       : 학생 기기에서 코드 입력 → 로그인 토큰 발급
 *
 *  [파일]
 *   uploadMedia           : 사진·음성을 Google Drive 에 저장
 *   mediaProxy (HTTP)     : 로그인·권한을 확인한 뒤에만 Drive 파일을 내려줌 (/api/media)
 *
 *  [AI]
 *   aiHelper              : Gemini API — 생물 알아보기, 관찰 질문, OCR, 받아쓰기, 교사용 요약
 *
 * 모든 권한 검사는 여기(서버)와 firestore.rules 에서 이루어집니다.
 */
const { onCall, onRequest, HttpsError } = require('firebase-functions/v2/https');
const { setGlobalOptions } = require('firebase-functions/v2');
const { defineSecret, defineString } = require('firebase-functions/params');
const logger = require('firebase-functions/logger');
const admin = require('firebase-admin');
const crypto = require('crypto');
const { Readable } = require('stream');
const { google } = require('googleapis');

admin.initializeApp();
const db = admin.firestore();
const { FieldValue, Timestamp } = admin.firestore;

/* ------------------------------------------------------------
 * 설정값
 *  - 비밀값(Secret): firebase functions:secrets:set 이름  으로 등록
 *  - 일반값(Param) : functions/.env 파일에 적기
 * ------------------------------------------------------------ */
const GEMINI_API_KEY = defineSecret('GEMINI_API_KEY');
const DRIVE_OAUTH_JSON = defineSecret('DRIVE_OAUTH_JSON'); // 서비스 계정 방식이면 {} 로 등록
const DRIVE_FOLDER_ID = defineString('DRIVE_FOLDER_ID', { default: '' });
const GEMINI_MODEL = defineString('GEMINI_MODEL', { default: 'gemini-2.5-flash' });
const TEACHER_EMAIL_ALLOWLIST = defineString('TEACHER_EMAIL_ALLOWLIST', { default: '' });

setGlobalOptions({ region: 'asia-northeast3', maxInstances: 10 });

const SETUP_CODE_MINUTES = 15;
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024; // 8MB
const APP_TAG = 'chorogi-note';

/* ============================================================
 * 공통 권한 검사 도우미
 * ============================================================ */
function requireAuth(req) {
  if (!req.auth) throw new HttpsError('unauthenticated', '로그인이 필요합니다.');
  return req.auth;
}

function isTeacherToken(token) {
  return token.role === 'teacher' || token.role === 'admin';
}

function requireTeacher(req) {
  const a = requireAuth(req);
  if (!isTeacherToken(a.token)) throw new HttpsError('permission-denied', '교사 권한이 필요합니다.');
  return a;
}

/** 학생 토큰 + 학생 문서가 활성 상태인지 확인 */
async function requireActiveStudent(req) {
  const a = requireAuth(req);
  if (a.token.role !== 'student' || !a.token.studentId) throw new HttpsError('permission-denied', '학생 계정이 아닙니다.');
  const snap = await db.doc(`students/${a.token.studentId}`).get();
  const st = snap.data();
  if (!snap.exists || !st.isActive || st.authUid !== a.uid) {
    throw new HttpsError('permission-denied', '사용이 중지된 계정입니다. 선생님께 문의해 주세요.');
  }
  return { auth: a, student: st };
}

/** 교사가 담당하는 학생인지 확인 */
async function getOwnedStudent(teacherUid, studentId) {
  if (typeof studentId !== 'string' || !studentId) throw new HttpsError('invalid-argument', '학생 정보가 없습니다.');
  const snap = await db.doc(`students/${studentId}`).get();
  if (!snap.exists) throw new HttpsError('not-found', '학생을 찾을 수 없습니다.');
  if (snap.data().teacherId !== teacherUid) throw new HttpsError('permission-denied', '담당 학생이 아닙니다.');
  return snap;
}

const studentClaims = (studentId, st) => ({
  role: 'student', studentId, classId: st.classId, teacherId: st.teacherId,
});

/* ============================================================
 * 1. 교사 등록
 * ============================================================ */
exports.ensureTeacherProfile = onCall(async (req) => {
  const a = requireAuth(req);
  const t = a.token;
  if (t.role === 'student' || t.firebase?.sign_in_provider === 'custom') {
    throw new HttpsError('permission-denied', '학생 계정은 교사로 등록할 수 없습니다.');
  }
  const email = String(t.email || '').toLowerCase();
  if (!email) throw new HttpsError('failed-precondition', '이메일이 있는 계정만 교사로 등록할 수 있습니다.');

  // 허용 목록이 설정되어 있으면 해당 이메일/도메인만 교사로 등록
  const allow = TEACHER_EMAIL_ALLOWLIST.value().split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (allow.length) {
    const ok = allow.some((x) => (x.startsWith('@') ? email.endsWith(x) : email === x));
    if (!ok) throw new HttpsError('permission-denied', '등록이 허용된 교사 이메일이 아닙니다. 관리자에게 문의해 주세요.');
    if (!t.email_verified) throw new HttpsError('failed-precondition', '이메일 인증 후 다시 로그인해 주세요. (받은편지함의 인증 메일 확인)');
  }

  if (!isTeacherToken(t)) await admin.auth().setCustomUserClaims(a.uid, { role: 'teacher' });
  const ref = db.doc(`users/${a.uid}`);
  const snap = await ref.get();
  if (!snap.exists) {
    await ref.set({
      uid: a.uid, name: t.name || email.split('@')[0], email, role: t.role === 'admin' ? 'admin' : 'teacher',
      createdAt: FieldValue.serverTimestamp(),
    });
  }
  return { ok: true };
});

/* ============================================================
 * 2. 학생 계정 생성 / 관리
 * ============================================================ */
exports.createStudent = onCall(async (req) => {
  const a = requireTeacher(req);
  const { classId, name, profileImage } = req.data || {};
  const cleanName = String(name || '').trim().slice(0, 30);
  if (!cleanName) throw new HttpsError('invalid-argument', '학생 이름을 입력해 주세요.');
  if (typeof classId !== 'string' || !classId) throw new HttpsError('invalid-argument', '학급 정보가 없습니다.');

  const cls = await db.doc(`classes/${classId}`).get();
  if (!cls.exists || cls.data().teacherId !== a.uid) throw new HttpsError('permission-denied', '담당 학급이 아닙니다.');

  const ref = db.collection('students').doc();
  const uid = `stu_${ref.id}`;
  const st = { classId, teacherId: a.uid };
  // 학생 계정은 이메일·비밀번호 없이 만들고, 연결 코드로만 로그인합니다.
  await admin.auth().createUser({ uid, displayName: cleanName });
  try {
    await admin.auth().setCustomUserClaims(uid, studentClaims(ref.id, st));
    await ref.set({
      studentId: ref.id,
      name: cleanName,
      classId,
      teacherId: a.uid,
      authUid: uid,
      profileImage: String(profileImage || '🌱').slice(0, 8),
      isActive: true,
      sessionsRevokedAt: null,
      createdAt: FieldValue.serverTimestamp(),
    });
  } catch (e) {
    await admin.auth().deleteUser(uid).catch(() => {}); // 실패하면 만든 계정 정리
    throw e;
  }
  return { studentId: ref.id };
});

exports.setStudentActive = onCall(async (req) => {
  const a = requireTeacher(req);
  const snap = await getOwnedStudent(a.uid, req.data?.studentId);
  const isActive = !!req.data?.isActive;
  const { authUid } = snap.data();
  await admin.auth().updateUser(authUid, { disabled: !isActive });
  const patch = { isActive, updatedAt: FieldValue.serverTimestamp() };
  if (!isActive) {
    await admin.auth().revokeRefreshTokens(authUid);
    patch.sessionsRevokedAt = FieldValue.serverTimestamp();
  }
  await snap.ref.update(patch);
  return { ok: true };
});

exports.revokeStudentSessions = onCall(async (req) => {
  const a = requireTeacher(req);
  const snap = await getOwnedStudent(a.uid, req.data?.studentId);
  await admin.auth().revokeRefreshTokens(snap.data().authUid);
  await snap.ref.update({ sessionsRevokedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
  return { ok: true };
});

/* ============================================================
 * 3. 학생 기기 연결 (최초 로그인 설정)
 *    코드는 8자리(헷갈리는 0/O, 1/I 제외), 15분, 1회용.
 *    서버에는 코드의 해시값만 저장합니다.
 * ============================================================ */
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32글자
const hashCode = (code) => crypto.createHash('sha256').update(code).digest('hex');

exports.createSetupCode = onCall(async (req) => {
  const a = requireTeacher(req);
  const snap = await getOwnedStudent(a.uid, req.data?.studentId);
  if (!snap.data().isActive) throw new HttpsError('failed-precondition', '비활성화된 학생입니다. 먼저 활성화해 주세요.');
  const raw = [...crypto.randomBytes(8)].map((b) => CODE_ALPHABET[b % 32]).join('');
  const expiresAt = Date.now() + SETUP_CODE_MINUTES * 60 * 1000;
  await db.doc(`setupCodes/${hashCode(raw)}`).set({
    studentId: snap.id,
    teacherId: a.uid,
    used: false,
    expiresAt: Timestamp.fromMillis(expiresAt), // Firestore TTL 정책으로 자동 삭제 가능
    createdAt: FieldValue.serverTimestamp(),
  });
  return { code: `${raw.slice(0, 4)}-${raw.slice(4)}`, expiresAt };
});

exports.redeemSetupCode = onCall(async (req) => {
  // 학생 기기는 아직 로그인 전이므로 인증 없이 호출됩니다. (코드 자체가 1회용 비밀번호 역할)
  const raw = String(req.data?.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (raw.length !== 8) throw new HttpsError('invalid-argument', '코드 8자리를 정확히 입력해 주세요.');
  const ref = db.doc(`setupCodes/${hashCode(raw)}`);

  const info = await db.runTransaction(async (tx) => {
    const d = await tx.get(ref);
    if (!d.exists) throw new HttpsError('not-found', '코드를 찾을 수 없어요. 다시 확인해 주세요.');
    const v = d.data();
    if (v.used) throw new HttpsError('failed-precondition', '이미 사용한 코드예요. 새 코드를 만들어 주세요.');
    if (v.expiresAt.toMillis() < Date.now()) throw new HttpsError('deadline-exceeded', '코드 사용 시간이 지났어요. 새 코드를 만들어 주세요.');
    tx.update(ref, { used: true, usedAt: FieldValue.serverTimestamp() });
    return v;
  });

  const snap = await db.doc(`students/${info.studentId}`).get();
  const st = snap.data();
  if (!snap.exists || !st.isActive) throw new HttpsError('permission-denied', '사용이 중지된 학생 계정이에요.');
  if (st.teacherId !== info.teacherId) throw new HttpsError('permission-denied', '코드 정보가 올바르지 않습니다.');
  // 혹시 이전에 비활성화되어 있었다면 Auth 계정도 사용 가능 상태로 맞춤
  await admin.auth().updateUser(st.authUid, { disabled: false });
  await admin.auth().setCustomUserClaims(st.authUid, studentClaims(snap.id, st));
  const token = await admin.auth().createCustomToken(st.authUid, studentClaims(snap.id, st));
  logger.info('학생 기기 연결', { studentId: snap.id });
  return { token, name: st.name };
});

/* ============================================================
 * 4. Google Drive 저장
 *  방법 A) 서비스 계정 + 공유 드라이브 폴더  (DRIVE_OAUTH_JSON = {})
 *  방법 B) 교사 Google 계정 OAuth 토큰       (DRIVE_OAUTH_JSON = {"client_id","client_secret","refresh_token"})
 * ============================================================ */
let driveClient = null;
function getDrive() {
  if (driveClient) return driveClient;
  let cfg = {};
  try { cfg = JSON.parse(DRIVE_OAUTH_JSON.value() || '{}'); } catch { cfg = {}; }
  let auth;
  if (cfg.client_id && cfg.client_secret && cfg.refresh_token) {
    auth = new google.auth.OAuth2(cfg.client_id, cfg.client_secret);
    auth.setCredentials({ refresh_token: cfg.refresh_token });
  } else {
    auth = new google.auth.GoogleAuth({ scopes: ['https://www.googleapis.com/auth/drive'] });
  }
  driveClient = google.drive({ version: 'v3', auth });
  return driveClient;
}

/** 저장할 폴더 ID. 설정이 없으면 '초록이노트 자료' 폴더를 자동으로 만들어 기억합니다. */
async function getFolderId(drive) {
  const fixed = DRIVE_FOLDER_ID.value();
  if (fixed) return fixed;
  const cfgRef = db.doc('config/drive');
  const cfg = await cfgRef.get();
  if (cfg.exists && cfg.data().folderId) return cfg.data().folderId;
  const res = await drive.files.create({
    requestBody: { name: '초록이노트 자료', mimeType: 'application/vnd.google-apps.folder' },
    fields: 'id', supportsAllDrives: true,
  });
  await cfgRef.set({ folderId: res.data.id, createdAt: FieldValue.serverTimestamp() });
  return res.data.id;
}

const EXT = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp',
  'audio/webm': 'webm', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/aac': 'aac',
  'audio/mpeg': 'mp3', 'audio/ogg': 'ogg', 'audio/wav': 'wav',
};

exports.uploadMedia = onCall({ secrets: [DRIVE_OAUTH_JSON], memory: '512MiB', timeoutSeconds: 120 }, async (req) => {
  const { auth: a, student } = await requireActiveStudent(req);
  const { observationId, kind, mimeType, base64 } = req.data || {};
  const index = Number.isInteger(req.data?.index) ? req.data.index : 0;
  if (!/^[A-Za-z0-9-]{8,64}$/.test(String(observationId || ''))) throw new HttpsError('invalid-argument', '잘못된 관찰일지 번호입니다.');
  if (!['photo', 'audio'].includes(kind)) throw new HttpsError('invalid-argument', '잘못된 파일 종류입니다.');
  if (index < 0 || index > 5) throw new HttpsError('invalid-argument', '잘못된 파일 순서입니다.');
  const mime = String(mimeType || '').split(';')[0].toLowerCase();
  if (!EXT[mime] || (kind === 'photo') !== mime.startsWith('image/')) throw new HttpsError('invalid-argument', '지원하지 않는 파일 형식입니다.');
  const buf = Buffer.from(String(base64 || ''), 'base64');
  if (!buf.length) throw new HttpsError('invalid-argument', '파일이 비어 있습니다.');
  if (buf.length > MAX_UPLOAD_BYTES) throw new HttpsError('invalid-argument', '파일이 너무 큽니다.');

  const drive = getDrive();
  const mediaKey = `${observationId}_${kind}_${index}`;

  // 재시도로 같은 파일이 두 번 올라가지 않도록 먼저 확인
  const found = await drive.files.list({
    q: `appProperties has { key='mediaKey' and value='${mediaKey}' } and trashed = false`,
    fields: 'files(id,name,mimeType,webViewLink)', supportsAllDrives: true, includeItemsFromAllDrives: true, pageSize: 1,
  });
  const existing = found.data.files?.[0];
  if (existing) return { fileId: existing.id, name: existing.name, mimeType: existing.mimeType, webViewLink: existing.webViewLink || '', storage: 'google-drive' };

  const date = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10); // 한국 시간 날짜
  const safeName = String(student.name).replace(/[\\/:*?"<>|]/g, '_');
  const name = `${date}_${safeName}_${kind === 'photo' ? '사진' : '음성'}${index + 1}_${observationId.slice(0, 8)}.${EXT[mime]}`;
  const res = await drive.files.create({
    requestBody: {
      name,
      parents: [await getFolderId(drive)],
      appProperties: {
        app: APP_TAG, mediaKey, kind, observationId,
        studentUid: a.uid, studentId: a.token.studentId, classId: student.classId, teacherId: student.teacherId,
      },
    },
    media: { mimeType: mime, body: Readable.from(buf) },
    fields: 'id,name,mimeType,webViewLink',
    supportsAllDrives: true,
  });
  return { fileId: res.data.id, name: res.data.name, mimeType: res.data.mimeType, webViewLink: res.data.webViewLink || '', storage: 'google-drive' };
});

/**
 * /api/media?id=파일ID  (firebase.json 의 rewrites 로 연결)
 * 아이들 사진을 공개 링크로 만들지 않고, 본인 학생 또는 담당 교사에게만 내려줍니다.
 */
exports.mediaProxy = onRequest({ secrets: [DRIVE_OAUTH_JSON], memory: '512MiB', timeoutSeconds: 60 }, async (req, res) => {
  res.set('Cache-Control', 'private, max-age=600');
  res.set('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'GET') { res.status(405).send('Method Not Allowed'); return; }
  const m = String(req.get('Authorization') || '').match(/^Bearer (.+)$/);
  if (!m) { res.status(401).send('Unauthorized'); return; }
  let token;
  try { token = await admin.auth().verifyIdToken(m[1], true); } catch { res.status(401).send('Unauthorized'); return; }
  const fileId = String(req.query.id || '');
  if (!/^[A-Za-z0-9_-]{10,200}$/.test(fileId)) { res.status(400).send('Bad Request'); return; }

  try {
    const drive = getDrive();
    const meta = (await drive.files.get({ fileId, fields: 'id,mimeType,appProperties', supportsAllDrives: true })).data;
    const p = meta.appProperties || {};
    if (p.app !== APP_TAG) { res.status(404).send('Not Found'); return; }
    let allowed = false;
    if (token.role === 'student') {
      const st = await db.doc(`students/${token.studentId}`).get();
      allowed = p.studentUid === token.uid && st.exists && st.data().isActive === true;
    } else if (isTeacherToken(token)) {
      allowed = p.teacherId === token.uid;
    }
    if (!allowed) { res.status(403).send('Forbidden'); return; }
    const file = await drive.files.get({ fileId, alt: 'media', supportsAllDrives: true }, { responseType: 'stream' });
    res.set('Content-Type', meta.mimeType || 'application/octet-stream');
    file.data.on('error', () => res.end()).pipe(res);
  } catch (e) {
    logger.error('mediaProxy 오류', e.message);
    res.status(e.code === 404 ? 404 : 500).send('Error');
  }
});

/* ============================================================
 * 5. Gemini AI
 *    API 키는 서버(Secret)에만 보관하고, 브라우저에는 절대 보내지 않습니다.
 * ============================================================ */
const KID_STYLE = '너는 유치원 아이들(만 3~7세)의 자연 관찰을 돕는 다정한 선생님이야. '
  + '아주 쉬운 한국어로, 한 문장을 짧게 말해. 무섭거나 잔인한 이야기는 하지 마. '
  + '독이 있거나 쏘거나 물 수 있는 생물이라면 "만지지 말고 선생님께 알려요"라고 꼭 알려 줘.';

async function gemini(parts, { json = true, temperature = 0.4 } = {}) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL.value()}:generateContent`;
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': GEMINI_API_KEY.value() },
    body: JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig: { temperature, ...(json ? { responseMimeType: 'application/json' } : {}) },
    }),
  });
  if (!r.ok) {
    logger.error('Gemini 오류', r.status, (await r.text()).slice(0, 500));
    throw new HttpsError('unavailable', 'AI가 지금 대답할 수 없어요. 잠시 후 다시 시도해 주세요.');
  }
  const j = await r.json();
  const text = (j.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('').trim();
  if (!json) return text;
  try { return JSON.parse(text.replace(/^```json\s*|```$/g, '')); } catch {
    throw new HttpsError('internal', 'AI 응답을 이해하지 못했어요.');
  }
}

function inlineData(base64, mimeType, prefix) {
  const mime = String(mimeType || '').split(';')[0].toLowerCase();
  if (!mime.startsWith(prefix)) throw new HttpsError('invalid-argument', '지원하지 않는 파일 형식입니다.');
  const data = String(base64 || '');
  if (!data || data.length > MAX_UPLOAD_BYTES * 1.4) throw new HttpsError('invalid-argument', '파일이 없거나 너무 큽니다.');
  return { inlineData: { mimeType: mime, data } };
}

exports.aiHelper = onCall({ secrets: [GEMINI_API_KEY], memory: '512MiB', timeoutSeconds: 120 }, async (req) => {
  const a = requireAuth(req);
  const { action } = req.data || {};
  const role = a.token.role;
  if (role === 'student') await requireActiveStudent(req);
  else if (!isTeacherToken(a.token)) throw new HttpsError('permission-denied', '권한이 없습니다.');

  switch (action) {
    /* 사진 속 생물 알아보기 (아이용) */
    case 'identify': {
      const r = await gemini([
        { text: `${KID_STYLE}\n사진 속 식물·곤충·동물·자연물이 무엇인지 알려 줘. 확실하지 않으면 "잘 모르겠어요"라고 해. `
          + 'JSON으로만 답해: {"name":"이름(짧게, 모르면 빈 문자열)","fact":"재미있는 사실 한 문장","question":"아이가 더 관찰해 볼 질문 한 문장"}' },
        inlineData(req.data.imageBase64, req.data.mimeType, 'image/'),
      ]);
      return { name: String(r.name || '').slice(0, 40), fact: String(r.fact || '').slice(0, 200), question: String(r.question || '').slice(0, 200) };
    }
    /* 관찰을 도와주는 질문 (아이용) */
    case 'questions': {
      const target = String(req.data.organismName || '').slice(0, 40) || '자연에서 본 것';
      const r = await gemini([{ text: `${KID_STYLE}\n아이가 "${target}"을(를) 관찰하고 있어. 색, 모양, 크기, 움직임, 느낌, 사는 곳 등을 더 잘 볼 수 있게 `
        + '짧은 질문 3개를 만들어 줘. JSON으로만 답해: {"questions":["...","...","..."]}' }], { temperature: 0.7 });
      return { questions: (Array.isArray(r.questions) ? r.questions : []).slice(0, 3).map((q) => String(q).slice(0, 120)) };
    }
    /* 사진 속 글자 읽기 (OCR) */
    case 'ocr': {
      const r = await gemini([
        { text: '이 사진에 보이는 글자를 있는 그대로 모두 옮겨 적어 줘. 설명은 하지 마. 글자가 없으면 빈 문자열. JSON으로만 답해: {"text":"..."}' },
        inlineData(req.data.imageBase64, req.data.mimeType, 'image/'),
      ], { temperature: 0 });
      return { text: String(r.text || '').slice(0, 3000) };
    }
    /* 녹음 받아쓰기 (브라우저 음성 인식을 못 쓸 때) */
    case 'transcribe': {
      const r = await gemini([
        { text: '유치원 아이가 한국어로 말한 녹음이야. 들리는 말을 그대로 한국어로 받아써 줘. 말소리가 없으면 빈 문자열. JSON으로만 답해: {"text":"..."}' },
        inlineData(req.data.audioBase64, req.data.mimeType, 'audio/'),
      ], { temperature: 0 });
      return { text: String(r.text || '').slice(0, 3000) };
    }
    /* 학생 관찰 기록 요약 (교사용) */
    case 'summary': {
      if (!isTeacherToken(a.token)) throw new HttpsError('permission-denied', '교사만 사용할 수 있습니다.');
      const st = await getOwnedStudent(a.uid, req.data.studentId);
      const qs = await db.collection('observations')
        .where('teacherId', '==', a.uid).where('studentId', '==', st.id)
        .orderBy('createdAt', 'desc').limit(60).get();
      if (qs.empty) return { summary: '아직 관찰 기록이 없습니다.' };
      const lines = qs.docs.map((d) => {
        const o = d.data();
        const date = o.createdAt?.toDate?.().toISOString().slice(0, 10) || '';
        return `- ${date} | 대상: ${o.organismName || '-'} | 감정: ${(o.emotions || []).join(', ') || '-'} | 내용: ${(o.observationText || '').slice(0, 200)} | 말: ${(o.voiceText || '').slice(0, 200)}`;
      }).reverse().join('\n');
      const text = await gemini([{ text: '너는 유아교육 전문가야. 아래는 한 유아의 자연 관찰일지 기록이야. 교사가 관찰 평가와 학부모 상담에 참고할 수 있게 '
        + '한국어로 정리해 줘. 형식: 1) 주요 관심 대상 2) 감정 표현의 특징 3) 관찰·표현 능력의 변화 4) 다음 활동 제안(2~3개). '
        + '기록에 없는 내용은 추측하지 말고, 이름은 쓰지 말고 "유아"라고 표현해.\n\n'
        + lines }], { json: false, temperature: 0.3 });
      return { summary: text.slice(0, 4000) };
    }
    default:
      throw new HttpsError('invalid-argument', '알 수 없는 AI 기능입니다.');
  }
});
