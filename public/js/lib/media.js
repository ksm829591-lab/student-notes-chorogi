/**
 * 카메라 사진 / 마이크 녹음 / 음성 받아쓰기 도우미
 * ------------------------------------------------------------
 * - 사진: <input type="file" accept="image/*" capture="environment"> 를 사용합니다.
 *   iPhone(Safari)과 Android(Chrome) 모두에서 기본 카메라 앱이 열리는 가장 안정적인 방법입니다.
 * - 녹음: MediaRecorder (iPhone 은 audio/mp4, Android 는 audio/webm 으로 자동 선택)
 * - 받아쓰기: 브라우저 음성 인식(Web Speech API, 한국어). 지원하지 않는 브라우저는
 *   녹음 후 서버(Gemini)로 받아쓰기를 요청합니다.
 * ※ 카메라·마이크는 보안 연결(https)에서만 동작합니다. Firebase Hosting 은 자동으로 https 입니다.
 */
import { LIMITS } from '../config.js';

/** 사진을 적당한 크기의 JPEG 로 줄입니다. (업로드 시간·용량 절약) */
export async function compressImage(file, maxPx = LIMITS.photoMaxPx, quality = LIMITS.photoQuality) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('사진을 열 수 없어요. 다른 사진을 골라 주세요.'));
      i.src = url;
    });
    const scale = Math.min(1, maxPx / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', quality));
    if (!blob) throw new Error('사진을 처리하지 못했어요.');
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** 이 기기에서 쓸 수 있는 녹음 형식 고르기 */
export function pickAudioMime() {
  if (!window.MediaRecorder) return null;
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/aac', 'audio/ogg;codecs=opus'];
  return candidates.find((m) => MediaRecorder.isTypeSupported?.(m)) || '';
}

export const recordingSupported = () => !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);

/** 마이크 녹음기 */
export class VoiceRecorder {
  async start() {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    const mime = pickAudioMime();
    this.recorder = new MediaRecorder(this.stream, mime ? { mimeType: mime } : undefined);
    this.chunks = [];
    this.recorder.ondataavailable = (e) => { if (e.data && e.data.size) this.chunks.push(e.data); };
    this.startedAt = Date.now();
    this.recorder.start(1000);
  }

  get seconds() { return this.startedAt ? Math.floor((Date.now() - this.startedAt) / 1000) : 0; }

  stop() {
    return new Promise((resolve) => {
      if (!this.recorder || this.recorder.state === 'inactive') { this.release(); resolve(null); return; }
      this.recorder.onstop = () => {
        const type = (this.recorder.mimeType || 'audio/webm').split(';')[0];
        const blob = new Blob(this.chunks, { type });
        const durationSec = this.seconds;
        this.release();
        resolve({ blob, durationSec });
      };
      this.recorder.stop();
    });
  }

  release() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
  }
}

/** 마이크/카메라 오류를 이해하기 쉬운 종류로 분류 */
export function mediaErrorKind(e) {
  const n = e?.name || '';
  if (n === 'NotAllowedError' || n === 'SecurityError' || n === 'PermissionDeniedError') return 'denied';
  if (n === 'NotFoundError' || n === 'DevicesNotFoundError') return 'missing';
  if (n === 'NotReadableError') return 'busy';
  return 'unknown';
}

/* ---------------- 음성 인식(받아쓰기) ---------------- */
export const speechSupported = () => !!(window.SpeechRecognition || window.webkitSpeechRecognition);

/**
 * 받아쓰기 시작
 * onText(확정된글자, 인식중인글자) 가 계속 호출됩니다.
 * continuous=true 이면 말이 잠시 끊겨도 stop() 전까지 자동으로 다시 듣습니다.
 */
export function startDictation({ onText, onEnd, onError, continuous = false }) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { onError?.('unsupported'); return null; }
  let finalText = '';
  let stopped = false;
  let rec;

  const begin = () => {
    rec = new SR();
    rec.lang = 'ko-KR';
    rec.interimResults = true;
    rec.continuous = continuous;
    rec.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i += 1) {
        const t = e.results[i][0].transcript;
        if (e.results[i].isFinal) finalText += `${t.trim()} `;
        else interim += t;
      }
      onText?.(finalText.trim(), interim.trim());
    };
    rec.onerror = (e) => {
      if (e.error === 'no-speech' || e.error === 'aborted') return;
      stopped = true;
      onError?.(e.error);
    };
    rec.onend = () => {
      if (continuous && !stopped) { try { begin(); return; } catch { /* 재시작 실패 */ } }
      onEnd?.(finalText.trim());
    };
    rec.start();
  };

  try { begin(); } catch (e) { onError?.(e.message); return null; }
  return { stop() { stopped = true; try { rec.stop(); } catch { /* 이미 종료 */ } } };
}
