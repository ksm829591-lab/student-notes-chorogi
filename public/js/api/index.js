/**
 * 데이터 계층 진입점
 * ------------------------------------------------------------
 * 화면 코드는 항상 `api` 객체만 사용합니다.
 * 설정에 따라 실제 Firebase(firebase-api.js) 또는
 * 브라우저 내부 저장소를 쓰는 데모(demo-api.js)가 연결됩니다.
 *
 * 두 구현은 똑같은 함수 목록을 가지고 있습니다:
 *   인증     onAuth, currentUid, signInEmail, signUpEmail, signInGoogle,
 *            resetPassword, signOut, redeemSetupCode, setupThisDevice
 *   학급     listClasses, createClass, renameClass
 *   학생     listStudents, createStudent, updateStudent, setStudentActive,
 *            revokeStudentSessions, createSetupCode, watchStudent
 *   관찰일지 listMyObservations, listTeacherObservations, saveObservation,
 *            updateObservation, deleteObservation
 *   파일     uploadMedia, mediaUrl
 *   AI       ai(action, payload)  // identify | questions | ocr | transcribe | summary
 */
import { DEMO_MODE } from '../config.js';

// eslint-disable-next-line import/no-mutable-exports
export let api = null;

export async function initApi() {
  if (DEMO_MODE) {
    const { createDemoApi } = await import('./demo-api.js');
    api = createDemoApi();
  } else {
    const { createFirebaseApi } = await import('./firebase-api.js');
    api = await createFirebaseApi();
  }
  return api;
}
