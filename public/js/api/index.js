/**
 * 데이터 계층 진입점
 * ------------------------------------------------------------
 * 화면 코드는 항상 `api` 객체만 사용합니다.
 * Firebase 연동 구현(firebase-api.js)을 초기화하여 연결합니다.
 *
 * 제공 함수 목록:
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
// eslint-disable-next-line import/no-mutable-exports
export let api = null;

export async function initApi() {
  const { createFirebaseApi } = await import('./firebase-api.js');
  api = await createFirebaseApi();
  return api;
}
