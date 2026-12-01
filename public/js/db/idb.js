/**
 * IndexedDB 간단 래퍼
 * ------------------------------------------------------------
 * 브라우저 안에 사진·음성 같은 큰 데이터까지 저장할 수 있는 저장소입니다.
 *  - drafts   : 작성 중인 관찰일지 (앱을 껐다 켜도 이어서 작성)
 *  - outbox   : 저장 버튼을 눌렀지만 아직 서버에 올라가지 않은 관찰일지
 *               (인터넷이 끊겼을 때 임시 보관 → 연결되면 자동 전송)
 *  - demo     : 데모 모드 전용 데이터(사진/음성 파일)
 */
const DB_NAME = 'chorogi-note';
const DB_VERSION = 1;
const STORES = ['drafts', 'outbox', 'demo'];

let dbPromise = null;

function openDB() {
  if (!('indexedDB' in window)) return Promise.reject(new Error('이 브라우저는 임시 저장을 지원하지 않아요.'));
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        STORES.forEach((s) => { if (!db.objectStoreNames.contains(s)) db.createObjectStore(s); });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => { dbPromise = null; reject(req.error); };
    });
  }
  return dbPromise;
}

/** 트랜잭션 하나를 실행하고 결과를 Promise 로 돌려줍니다. */
async function run(store, mode, fn) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = fn(tx.objectStore(store));
    let result;
    if (req) req.onsuccess = () => { result = req.result; };
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export const idb = {
  get: (store, key) => run(store, 'readonly', (s) => s.get(key)),
  set: (store, key, value) => run(store, 'readwrite', (s) => s.put(value, key)),
  del: (store, key) => run(store, 'readwrite', (s) => s.delete(key)),
  all: (store) => run(store, 'readonly', (s) => s.getAll()),
  clear: (store) => run(store, 'readwrite', (s) => s.clear()),
};
