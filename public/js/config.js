/**
 * 초록이노트 설정 파일
 * ------------------------------------------------------------
 * 1) Firebase 콘솔 → 프로젝트 설정 → 내 앱(웹 앱)에서 보이는 값을
 *    아래 firebaseConfig 에 그대로 붙여 넣으세요.
 * 2) 값이 "YOUR_..." 그대로이면 앱은 자동으로 [데모 모드]로 실행됩니다.
 *    데모 모드는 이 기기(브라우저) 안에만 데이터를 저장하므로
 *    Firebase 없이도 화면과 기능을 미리 체험할 수 있습니다.
 */
export const firebaseConfig = {
  apiKey: 'YOUR_API_KEY',
  authDomain: 'YOUR_PROJECT_ID.firebaseapp.com',
  projectId: 'YOUR_PROJECT_ID',
  storageBucket: 'YOUR_PROJECT_ID.appspot.com',
  messagingSenderId: 'YOUR_SENDER_ID',
  appId: 'YOUR_APP_ID',
};

/** Cloud Functions 를 배포한 지역 (서울 = asia-northeast3) */
export const FUNCTIONS_REGION = 'asia-northeast3';

/** 불러올 Firebase JavaScript SDK 버전 (CDN) */
export const FIREBASE_SDK_VERSION = '10.12.2';

/**
 * 데모 모드 여부
 * - Firebase 설정값이 비어 있으면 자동으로 데모 모드
 * - 주소 끝에 ?demo 를 붙이면 강제로 데모 모드
 */
export const DEMO_MODE =
  firebaseConfig.apiKey.startsWith('YOUR_') ||
  new URLSearchParams(location.search).has('demo');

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
