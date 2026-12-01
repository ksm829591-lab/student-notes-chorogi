/**
 * 실제 Firebase 연동 구현
 * ------------------------------------------------------------
 * - Firebase Authentication : 교사(이메일/Google), 학생(연결 코드 → 커스텀 토큰)
 * - Cloud Firestore         : 학급/학생/관찰일지 데이터
 * - Cloud Functions         : 학생 계정 생성, 연결 코드, 사진·음성 Google Drive 업로드, Gemini AI
 *
 * 중요한 권한 검사는 모두 서버(Functions)와 Firestore 보안 규칙에서 다시 확인합니다.
 * 이 파일의 검사는 "편의"일 뿐, 보안의 기준이 아닙니다.
 */
import { firebaseConfig, FUNCTIONS_REGION, FIREBASE_SDK_VERSION, USE_EMULATORS } from '../config.js';
import { blobToBase64, errorMessage } from '../ui.js';

const CDN = `https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VERSION}`;

export async function createFirebaseApi() {
  // Firebase SDK 를 CDN 에서 불러옵니다. (별도 빌드 도구 불필요)
  const [{ initializeApp }, A, F, Fn] = await Promise.all([
    import(`${CDN}/firebase-app.js`),
    import(`${CDN}/firebase-auth.js`),
    import(`${CDN}/firebase-firestore.js`),
    import(`${CDN}/firebase-functions.js`),
  ]);

  const app = initializeApp(firebaseConfig);
  const auth = A.getAuth(app);
  auth.languageCode = 'ko';
  // ★ 자동 로그인의 핵심: 브라우저를 닫아도 로그인 상태를 유지(LOCAL)
  await A.setPersistence(auth, A.browserLocalPersistence);
  const db = F.getFirestore(app);
  const functions = Fn.getFunctions(app, FUNCTIONS_REGION);
  if (USE_EMULATORS) {
    // 개발용 에뮬레이터 연결 (firebase emulators:start)
    A.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    F.connectFirestoreEmulator(db, '127.0.0.1', 8080);
    Fn.connectFunctionsEmulator(functions, '127.0.0.1', 5001);
  }

  /** Cloud Function(호출형)을 실행하는 도우미 */
  async function call(name, data = {}, timeout = 120000) {
    try {
      const res = await Fn.httpsCallable(functions, name, { timeout })(data);
      return res.data;
    } catch (e) {
      const err = new Error(e.message || errorMessage(e));
      err.code = e.code;
      throw err;
    }
  }

  const uid = () => auth.currentUser?.uid || null;
  const withId = (d) => ({ id: d.id, ...d.data() });
  const mediaCache = new Map();

  /** 로그인 사용자 정보를 앱에서 쓰기 좋은 모양으로 정리 */
  async function buildSession(user) {
    let token = await user.getIdTokenResult();
    // 처음 로그인한 교사는 아직 역할(role)이 없으므로 서버에 교사 등록을 요청
    if (!token.claims.role) {
      try {
        await call('ensureTeacherProfile');
        token = await user.getIdTokenResult(true); // 새 권한 정보 반영
      } catch (e) {
        // Cloud Functions 미배포 상태에서도 교사 로그인은 통과하도록 임시 fallback
        if (!/internal|unavailable|not-found/i.test(String(e?.code || ''))) throw e;
      }
    }
    const c = token.claims;
    return {
      uid: user.uid,
      role: c.role || 'teacher',
      studentId: c.studentId || null,
      classId: c.classId || null,
      teacherId: c.teacherId || null,
      name: user.displayName || '',
      email: user.email || '',
      authTime: Date.parse(token.authTime) || Date.now(),
    };
  }

  return {
    mode: 'firebase',
    currentUid: uid,

    /* ======================= 인증 ======================= */
    onAuth(cb) {
      const KEY = 'chorogi-session-cache';
      return A.onAuthStateChanged(auth, async (user) => {
        if (!user) { localStorage.removeItem(KEY); return cb(null); }
        try {
          const session = await buildSession(user);
          localStorage.setItem(KEY, JSON.stringify(session));
          cb(session);
        } catch (e) {
          // 인터넷이 끊긴 상태라면 마지막 로그인 정보를 그대로 사용 (아이가 로그아웃되지 않도록)
          const offline = !navigator.onLine || /network|unavailable/i.test(String(e.code || e.message));
          let cached = null;
          try { cached = JSON.parse(localStorage.getItem(KEY)); } catch { /* 무시 */ }
          if (offline && cached?.uid === user.uid) return cb(cached);
          await A.signOut(auth);
          cb({ error: e });
        }
      });
    },
    async signInEmail(email, password) {
      await A.signInWithEmailAndPassword(auth, email, password);
    },
    async signUpEmail(name, email, password) {
      const cred = await A.createUserWithEmailAndPassword(auth, email, password);
      if (name) await A.updateProfile(cred.user, { displayName: name });
      A.sendEmailVerification(cred.user).catch(() => {});
    },
    async signInGoogle() {
      const provider = new A.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      try {
        await A.signInWithPopup(auth, provider);
      } catch (e) {
        // 모바일 등에서 팝업이 막히면 페이지 이동 방식으로 재시도
        if (['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment'].includes(e.code)) {
          await A.signInWithRedirect(auth, provider);
        } else throw e;
      }
    },
    resetPassword: (email) => A.sendPasswordResetEmail(auth, email),
    signOut: () => A.signOut(auth),

    /** 학생 기기: 교사가 만든 연결 코드로 최초 로그인 → 이후 자동 로그인 유지 */
    async redeemSetupCode(code) {
      const { token } = await call('redeemSetupCode', { code });
      await A.signInWithCustomToken(auth, token);
    },
    /** 교사가 지금 들고 있는 이 기기를 학생 기기로 바로 설정 */
    async setupThisDevice(studentId) {
      const { code } = await call('createSetupCode', { studentId });
      await A.signOut(auth);
      const { token } = await call('redeemSetupCode', { code });
      await A.signInWithCustomToken(auth, token);
    },

    /* ======================= 학급 ======================= */
    async listClasses() {
      const q = F.query(F.collection(db, 'classes'), F.where('teacherId', '==', uid()));
      return (await F.getDocs(q)).docs.map(withId);
    },
    async createClass(className) {
      const ref = F.doc(F.collection(db, 'classes'));
      await F.setDoc(ref, {
        classId: ref.id, className, teacherId: uid(), createdAt: F.serverTimestamp(),
      });
      return ref.id;
    },
    renameClass: (classId, className) =>
      F.updateDoc(F.doc(db, 'classes', classId), { className, updatedAt: F.serverTimestamp() }),

    /* ======================= 학생 ======================= */
    async listStudents() {
      const q = F.query(F.collection(db, 'students'), F.where('teacherId', '==', uid()));
      return (await F.getDocs(q)).docs.map(withId);
    },
    createStudent: (data) => call('createStudent', data),
    updateStudent: (studentId, { name, profileImage }) =>
      F.updateDoc(F.doc(db, 'students', studentId), { name, profileImage, updatedAt: F.serverTimestamp() }),
    setStudentActive: (studentId, isActive) => call('setStudentActive', { studentId, isActive }),
    revokeStudentSessions: (studentId) => call('revokeStudentSessions', { studentId }),
    createSetupCode: (studentId) => call('createSetupCode', { studentId }),
    /** 학생 본인 문서를 실시간 감시 → 비활성화/원격 로그아웃 즉시 반영 */
    watchStudent(studentId, cb) {
      return F.onSnapshot(
        F.doc(db, 'students', studentId),
        (s) => cb(s.exists() ? withId(s) : null),
        (err) => cb(null, err),
      );
    },

    /* ======================= 관찰일지 ======================= */
    async listMyObservations() {
      const q = F.query(F.collection(db, 'observations'),
        F.where('studentUid', '==', uid()), F.orderBy('createdAt', 'desc'));
      return (await F.getDocs(q)).docs.map(withId);
    },
    async listTeacherObservations() {
      const q = F.query(F.collection(db, 'observations'),
        F.where('teacherId', '==', uid()), F.orderBy('createdAt', 'desc'));
      return (await F.getDocs(q)).docs.map(withId);
    },
    /**
     * 학생 관찰일지 저장
     * observationId 를 문서 ID 로 쓰기 때문에 같은 내용이 두 번 저장되지 않습니다.(중복 저장 방지)
     */
    async saveObservation(o, session) {
      const ref = F.doc(db, 'observations', o.observationId);
      const existing = await F.getDoc(ref);
      if (existing.exists()) return { duplicated: true }; // 이미 저장됨 (재시도 상황)
      await F.setDoc(ref, {
        observationId: o.observationId,
        studentId: session.studentId,
        studentUid: session.uid,
        classId: session.classId,
        teacherId: session.teacherId,
        organismName: o.organismName || '',
        observationText: o.observationText || '',
        voiceText: o.voiceText || '',
        emotions: o.emotions || [],
        photos: o.photos || [],
        voiceRecordingPath: o.voice?.fileId || '',
        voiceRecordingLink: o.voice?.webViewLink || '',
        createdAt: F.Timestamp.fromMillis(o.createdAtMs || Date.now()),
        updatedAt: F.serverTimestamp(),
      });
      return { duplicated: false };
    },
    updateObservation: (id, patch) =>
      F.updateDoc(F.doc(db, 'observations', id), { ...patch, updatedBy: uid(), updatedAt: F.serverTimestamp() }),
    deleteObservation: (id) => F.deleteDoc(F.doc(db, 'observations', id)),

    /* ======================= 사진·음성 파일 ======================= */
    /** 파일을 Cloud Function 으로 보내 Google Drive 에 저장 */
    async uploadMedia({ blob, kind, observationId, index = 0 }) {
      const base64 = await blobToBase64(blob);
      return call('uploadMedia', { observationId, kind, index, mimeType: blob.type || 'application/octet-stream', base64 }, 180000);
    },
    /**
     * Drive 파일을 화면에 보여줄 주소로 변환
     * 아이들 사진이 외부에 공개되지 않도록 Drive 파일은 비공개로 두고,
     * 로그인 토큰을 확인하는 서버(/api/media)를 거쳐서만 내려받습니다.
     */
    async mediaUrl(fileId) {
      if (!fileId) return '';
      if (mediaCache.has(fileId)) return mediaCache.get(fileId);
      const token = await auth.currentUser.getIdToken();
      const res = await fetch(`/api/media?id=${encodeURIComponent(fileId)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error(`파일을 불러오지 못했어요 (${res.status})`);
      const url = URL.createObjectURL(await res.blob());
      mediaCache.set(fileId, url);
      return url;
    },

    /* ======================= Gemini AI ======================= */
    ai: (action, payload = {}) => call('aiHelper', { action, ...payload }, 120000),
  };
}
