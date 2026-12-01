/**
 * 저장 대기함(Outbox)
 * ------------------------------------------------------------
 * 아이가 [저장]을 누르면 관찰일지는 먼저 기기 안(IndexedDB)의 대기함에 들어갑니다.
 * 그 다음 사진·음성 업로드 → Firestore 저장 순서로 서버에 보냅니다.
 *
 *  - 인터넷이 끊겨 있으면: 대기함에 안전하게 보관 → 연결되면 자동으로 다시 보냄
 *  - 중간에 실패하면: 이미 올라간 사진은 기억해 두고 남은 것만 다시 보냄
 *  - 같은 관찰일지가 두 번 저장되지 않도록 observationId 로 중복을 막음
 */
import { idb } from './db/idb.js';
import { api } from './api/index.js';
import { errorMessage, isNetworkError } from './ui.js';

const listeners = new Set();
let running = false;
let sessionRef = null;

export function onOutboxChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
const emit = () => listeners.forEach((fn) => { try { fn(); } catch { /* 무시 */ } });

/** 로그인한 학생 정보 등록 (앱 시작 시 호출) */
export function setOutboxSession(session) {
  sessionRef = session;
  if (session?.role === 'student') processOutbox();
}

/** 현재 학생의 대기 중인 관찰일지 목록 */
export async function pendingItems() {
  if (!sessionRef) return [];
  try { return (await idb.all('outbox')).filter((i) => i.studentUid === sessionRef.uid); } catch { return []; }
}

/** 대기함에 넣고 바로 전송을 시도합니다. 결과: 'saved' | 'queued' */
export async function enqueue(item) {
  await idb.set('outbox', item.observationId, { ...item, attempts: 0, studentUid: sessionRef.uid, queuedAt: Date.now() });
  emit();
  await processOutbox();
  const still = await idb.get('outbox', item.observationId);
  return still ? 'queued' : 'saved';
}

/** 대기함에 있는 모든 항목을 차례대로 전송 */
export async function processOutbox() {
  if (running || !sessionRef || sessionRef.role !== 'student' || !navigator.onLine) return;
  running = true;
  try {
    const items = await pendingItems();
    for (const item of items) {
      try {
        await sendItem(item);
        await idb.del('outbox', item.observationId);
      } catch (e) {
        item.attempts = (item.attempts || 0) + 1;
        item.lastError = errorMessage(e);
        item.lastTriedAt = Date.now();
        await idb.set('outbox', item.observationId, item);
        console.warn('[초록이노트] 저장 재시도 예정:', item.lastError);
        if (isNetworkError(e)) break; // 인터넷 문제면 나머지는 다음에
      }
      emit();
    }
  } finally {
    running = false;
    emit();
  }
}

async function sendItem(item) {
  // 1) 사진 업로드 (이미 올라간 사진은 건너뜀)
  for (let i = 0; i < item.photos.length; i += 1) {
    const p = item.photos[i];
    if (!p.uploaded) {
      const uploaded = await api.uploadMedia({ blob: p.blob, kind: 'photo', observationId: item.observationId, index: i });
      item.photos[i] = { uploaded }; // 원본 Blob 은 지워서 기기 용량 절약
      await idb.set('outbox', item.observationId, item);
    }
  }
  // 2) 음성 업로드
  if (item.audio && !item.audio.uploaded) {
    const uploaded = await api.uploadMedia({ blob: item.audio.blob, kind: 'audio', observationId: item.observationId, index: 0 });
    item.audio = { uploaded };
    await idb.set('outbox', item.observationId, item);
  }
  // 3) Firestore 에 관찰일지 저장
  await api.saveObservation({
    observationId: item.observationId,
    organismName: item.organismName,
    observationText: item.observationText,
    voiceText: item.voiceText,
    emotions: item.emotions,
    createdAtMs: item.createdAtMs,
    photos: item.photos.map((p) => p.uploaded),
    voice: item.audio?.uploaded || null,
  }, sessionRef);
}

// 인터넷이 다시 연결되면 자동 전송, 그리고 1분마다 한 번씩 재시도
window.addEventListener('online', () => processOutbox());
setInterval(() => processOutbox(), 60000);
