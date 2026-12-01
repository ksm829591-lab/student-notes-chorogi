/**
 * 초록이노트 설정 파일
 * ------------------------------------------------------------
 * Firebase 콘솔 → 프로젝트 설정 → 내 앱(웹 앱)에서 보이는 값을
 * 아래 firebaseConfig 에 그대로 붙여 넣으세요.
 */
export const firebaseConfig = {
  apiKey: 'AIzaSyDHvHb24WFRwEOHnPTksyIMnbaUTZoV2EY',
  authDomain: 'chorogi-note.firebaseapp.com',
  projectId: 'chorogi-note',
  storageBucket: 'chorogi-note.firebasestorage.app',
  messagingSenderId: '336543662991',
  appId: '1:336543662991:web:b01da10b9fc584e45e41fa',
};

/** Cloud Functions 를 배포한 지역 (서울 = asia-northeast3) */
export const FUNCTIONS_REGION = 'asia-northeast3';

/** 불러올 Firebase JavaScript SDK 버전 (CDN) */
export const FIREBASE_SDK_VERSION = '10.12.2';

/**
 * 개발용: 내 컴퓨터에서 Firebase 에뮬레이터로 시험할 때
 * (localhost 주소 끝에 ?emulator 를 붙이면 켜집니다. 실제 배포에는 영향 없음)
 */
export const USE_EMULATORS =
  ['localhost', '127.0.0.1'].includes(location.hostname) &&
  new URLSearchParams(location.search).has('emulator');

/** 앱 동작 한도값 */
export const LIMITS = {
  maxPhotos: 3,          // 관찰일지 1개당 사진 수
  maxRecordSec: 180,     // 최대 녹음 시간(초)
  photoMaxPx: 1600,      // 사진 긴 변 최대 픽셀 (업로드 용량 줄이기)
  photoQuality: 0.82,    // JPEG 품질
  setupCodeMinutes: 15,  // 학생 기기 연결 코드 유효 시간(분)
};
