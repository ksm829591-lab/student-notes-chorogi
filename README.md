# 🌱 초록이노트 — 유아 자연 관찰일지 웹앱

아이들이 주변의 식물·곤충·자연물을 **사진, 음성, 그림(감정 아이콘), 글**로 기록하고,
교사는 학생별 기록을 관리하고 엑셀로 내려받을 수 있는 웹앱입니다.

- **프론트엔드**: HTML + CSS + JavaScript (빌드 도구 없이 바로 실행)
- **백엔드**: Firebase (Authentication, Cloud Firestore, Cloud Functions, Hosting)
- **사진·음성 저장**: Google Drive
- **AI**: Gemini API (서버에서만 호출, API 키는 브라우저에 노출되지 않음)
- **지원 환경**: 휴대폰 · 태블릿 · PC (iPhone/iPad Safari, Android Chrome 카메라·마이크 지원)

---

## 목차
1. [바로 체험하기 (데모 모드)](#1-바로-체험하기-데모-모드)
2. [폴더 구조](#2-폴더-구조)
3. [Firebase 설정 및 배포 (단계별)](#3-firebase-설정-및-배포-단계별)
4. [처음 사용하는 방법](#4-처음-사용하는-방법)
5. [기능 설명](#5-기능-설명)
6. [보안 구조](#6-보안-구조)
7. [기기·브라우저 주의사항](#7-기기브라우저-주의사항)
8. [문제 해결](#8-문제-해결)
9. [기존 서비스가 있을 때](#9-기존-서비스가-있을-때)
10. [PRD 체크리스트 대응표](#10-prd-체크리스트-대응표)

---

## 1. 바로 체험하기 (데모 모드)

`public/js/config.js` 의 Firebase 설정값이 `YOUR_...` 그대로이면 앱은 **데모 모드**로 실행됩니다.
데모 모드는 Firebase 없이 이 브라우저 안(localStorage/IndexedDB)에만 저장하며, 예시 학급·학생·기록이 자동으로 만들어집니다.

```bash
cd public
python3 -m http.server 8000      # 또는: npx serve .
```

브라우저에서 `http://localhost:8000` 을 엽니다.

1. **선생님** → 아무 이메일·비밀번호로 로그인 → 대시보드 확인
2. **학생 관리** → 학생 옆 **연결** → **연결 코드 만들기** → 코드 복사
3. 오른쪽 위 로그아웃 → **학생 기기 연결** → 코드 입력 → 아동용 화면

> 데모 모드에서 AI 기능은 예시 응답만 보여 줍니다. 카메라·마이크는 `localhost` 또는 `https` 에서만 동작합니다.

---

## 2. 폴더 구조

```
chorogi-note/
├─ public/                     ← 웹앱 (Firebase Hosting 으로 배포되는 폴더)
│  ├─ index.html
│  ├─ manifest.webmanifest     ← 홈 화면에 추가할 때 앱처럼 보이게
│  ├─ css/
│  │  ├─ base.css              ← 공통(색상, 버튼, 팝업, 알림)
│  │  ├─ teacher.css           ← 교사용: 전문적인 관리 대시보드
│  │  └─ kid.css               ← 아동용: 큰 버튼, 아이콘 중심
│  ├─ js/
│  │  ├─ config.js             ← ★ Firebase 설정값을 넣는 곳
│  │  ├─ app.js                ← 시작점: 로그인 확인 → 역할별 화면 이동
│  │  ├─ constants.js          ← 감정 아이콘, 빠른 선택 목록
│  │  ├─ ui.js                 ← 공통 도우미(팝업, 날짜, 보안 이스케이프)
│  │  ├─ outbox.js             ← 저장 대기함(오프라인 임시 저장 → 자동 재전송)
│  │  ├─ views-public.js       ← 첫 화면, 교사 로그인, 학생 기기 연결
│  │  ├─ api/
│  │  │  ├─ index.js           ← 데이터 계층 선택(실제/데모)
│  │  │  ├─ firebase-api.js    ← 실제 Firebase 연동
│  │  │  └─ demo-api.js        ← 데모 모드(브라우저 저장)
│  │  ├─ db/idb.js             ← IndexedDB(작성 중 내용, 저장 대기함)
│  │  ├─ lib/
│  │  │  ├─ media.js           ← 사진 압축, 녹음, 음성 받아쓰기
│  │  │  ├─ excel.js           ← 엑셀 다운로드
│  │  │  └─ art.js             ← 마스코트·배경·아이콘 그림
│  │  ├─ kid/                  ← 아동용 화면 (첫 화면, 작성, 내 기록)
│  │  └─ teacher/              ← 교사용 화면 (대시보드, 학생, 관찰일지, 다운로드)
│  ├─ icons/                   ← 앱 아이콘
│  └─ vendor/xlsx.full.min.js  ← 엑셀 라이브러리(인터넷 CDN 실패 시 예비용)
├─ functions/                  ← Cloud Functions (서버 기능)
│  ├─ index.js
│  ├─ package.json
│  └─ .env.example             ← 설정 예시 (복사해서 .env 로 사용)
├─ firestore.rules             ← 데이터 접근 보안 규칙
├─ firestore.indexes.json      ← 검색용 색인
└─ firebase.json               ← 배포 설정
```

---

## 3. Firebase 설정 및 배포 (단계별)

> 처음 하시는 분도 따라 할 수 있도록 순서대로 적었습니다. 전체 30~60분 정도 걸립니다.

### 3-1. 준비물
- Google 계정
- [Node.js](https://nodejs.org) 20 이상 (LTS 버전 설치)
- 터미널(명령 프롬프트) 사용 가능

### 3-2. Firebase 프로젝트 만들기
1. [Firebase 콘솔](https://console.firebase.google.com) → **프로젝트 추가** → 이름 입력(예: `chorogi-note`)
2. 왼쪽 아래 **업그레이드** → **Blaze(종량제) 요금제**로 변경
   - Cloud Functions 사용과 외부 API(Gemini, Google Drive) 호출에 Blaze 요금제가 필요합니다.
   - 무료 사용량이 포함되어 있어 한 학급 규모에서는 비용이 거의 발생하지 않는 경우가 많지만, 정확한 요금은 Firebase 요금 안내를 확인하고 **예산 알림**을 설정해 두세요.

### 3-3. Authentication(로그인) 켜기
1. **빌드 → Authentication → 시작하기**
2. **로그인 방법** 탭에서
   - **이메일/비밀번호** → 사용 설정
   - **Google** → 사용 설정 → 지원 이메일 선택
3. **설정 → 승인된 도메인**에 배포 주소(`프로젝트ID.web.app`, `프로젝트ID.firebaseapp.com`)가 있는지 확인
   (직접 도메인을 연결하면 그 도메인도 추가)

### 3-4. Firestore(데이터베이스) 만들기
1. **빌드 → Firestore Database → 데이터베이스 만들기**
2. 위치: **asia-northeast3 (서울)** 권장
3. **프로덕션 모드**로 시작 (보안 규칙은 아래 배포 단계에서 자동 적용)

### 3-5. 웹 앱 등록 → `config.js` 입력
1. 프로젝트 개요 옆 ⚙️ → **프로젝트 설정 → 일반 → 내 앱 → 웹(</>)** 아이콘
2. 앱 닉네임 입력 → **앱 등록** (Hosting 체크는 안 해도 됨)
3. 화면에 나온 `firebaseConfig` 값을 `public/js/config.js` 에 붙여 넣기

```js
export const firebaseConfig = {
  apiKey: 'AIza...',
  authDomain: 'chorogi-note.firebaseapp.com',
  projectId: 'chorogi-note',
  storageBucket: 'chorogi-note.appspot.com',
  messagingSenderId: '1234567890',
  appId: '1:1234567890:web:abcdef',
};
```
> 이 값들은 공개되어도 괜찮은 "주소" 정보입니다. 실제 보안은 보안 규칙과 서버 함수가 담당합니다.

### 3-6. Firebase CLI 설치 및 프로젝트 연결
```bash
npm install -g firebase-tools
firebase login
cd chorogi-note
firebase use --add            # 방금 만든 프로젝트 선택, 별칭은 default
```

### 3-7. Gemini API 키 등록 (AI 기능)
1. [Google AI Studio](https://aistudio.google.com/apikey) → **API 키 만들기**
2. 터미널에서 비밀값으로 등록 (화면에 붙여 넣기)
```bash
firebase functions:secrets:set GEMINI_API_KEY
```

### 3-8. Google Drive 연결 (사진·음성 저장)
Google Cloud 콘솔(https://console.cloud.google.com, 같은 프로젝트 선택)에서
**API 및 서비스 → 라이브러리 → "Google Drive API" → 사용**을 먼저 눌러 주세요.

그다음 **두 가지 방법 중 하나**를 고릅니다.

#### 방법 A — 학교 Google Workspace 의 **공유 드라이브**가 있는 경우 (권장)
1. 공유 드라이브에 폴더를 하나 만듭니다. (예: `초록이노트 자료`)
2. 함수 실행 계정 이메일을 확인합니다:
   `프로젝트번호-compute@developer.gserviceaccount.com`
   (프로젝트 번호는 Firebase 프로젝트 설정 → 일반에 있습니다)
3. 공유 드라이브 **구성원 관리**에서 위 이메일을 **콘텐츠 관리자**로 추가
4. 폴더 주소 `https://drive.google.com/drive/folders/XXXX` 의 `XXXX` 를 복사해 `functions/.env` 의 `DRIVE_FOLDER_ID` 에 입력
5. 비밀값은 빈 설정으로 등록:
```bash
firebase functions:secrets:set DRIVE_OAUTH_JSON     # 입력값: {}
```
> 서비스 계정은 자체 저장 공간이 없어서 **개인 '내 드라이브' 폴더에는 저장할 수 없습니다.** 반드시 공유 드라이브를 사용하세요.

#### 방법 B — 개인 Gmail 계정의 Drive 를 쓰는 경우
1. Google Cloud 콘솔 → **API 및 서비스 → OAuth 동의 화면** 설정 (외부, 앱 이름 입력)
   - **게시 상태를 '프로덕션'으로** 바꿔 주세요. '테스트' 상태이면 토큰이 7일 뒤 만료됩니다.
2. **사용자 인증 정보 → 사용자 인증 정보 만들기 → OAuth 클라이언트 ID → 웹 애플리케이션**
   - 승인된 리디렉션 URI: `https://developers.google.com/oauthplayground`
   - 만들어진 **클라이언트 ID / 클라이언트 보안 비밀** 복사
3. [OAuth Playground](https://developers.google.com/oauthplayground) 접속
   - 오른쪽 위 ⚙️ → **Use your own OAuth credentials** 체크 → 위 ID/비밀 입력
   - 왼쪽 입력란에 `https://www.googleapis.com/auth/drive.file` 입력 → **Authorize APIs** → 사진을 저장할 Google 계정으로 로그인·허용
   - **Exchange authorization code for tokens** → **Refresh token** 복사
4. 비밀값 등록 (아래 한 줄 JSON 을 붙여 넣기):
```bash
firebase functions:secrets:set DRIVE_OAUTH_JSON
# {"client_id":"...apps.googleusercontent.com","client_secret":"...","refresh_token":"1//..."}
```
5. `functions/.env` 의 `DRIVE_FOLDER_ID` 는 **비워 두세요.** 첫 업로드 때 `초록이노트 자료` 폴더가 자동으로 만들어집니다.

### 3-9. 함수 설정 파일 만들기
```bash
cp functions/.env.example functions/.env
```
`functions/.env` 내용:
| 항목 | 설명 |
|---|---|
| `DRIVE_FOLDER_ID` | 방법 A: 공유 드라이브 폴더 ID / 방법 B: 비워 둠 |
| `GEMINI_MODEL` | 기본 `gemini-2.5-flash`. AI Studio 에서 사용 가능한 다른 모델 이름으로 바꿀 수 있음 |
| `TEACHER_EMAIL_ALLOWLIST` | 교사로 가입할 수 있는 이메일·도메인. 예: `@myschool.kr,kim@gmail.com` (비우면 누구나 가입 가능 — **운영 시 설정 권장**) |

### 3-10. ★ 학생 로그인 토큰 권한 부여 (꼭 필요)
학생 기기 연결은 서버가 로그인 토큰을 만들어 주는 방식이라, 함수 실행 계정에 **토큰 생성 권한**이 필요합니다.

Google Cloud 콘솔에서:
1. **API 및 서비스 → 라이브러리 → "IAM Service Account Credentials API" → 사용**
2. **IAM 및 관리자 → IAM** → `프로젝트번호-compute@developer.gserviceaccount.com` 옆 ✏️ → **역할 추가 → "서비스 계정 토큰 생성자(Service Account Token Creator)"** → 저장

또는 터미널(gcloud 설치 시):
```bash
gcloud iam service-accounts add-iam-policy-binding \
  프로젝트번호-compute@developer.gserviceaccount.com \
  --member="serviceAccount:프로젝트번호-compute@developer.gserviceaccount.com" \
  --role="roles/iam.serviceAccountTokenCreator" --project=프로젝트ID
```
> 이 단계를 빠뜨리면 학생 기기 연결 시 "서버에서 문제가 생겼습니다" 오류가 나고, 함수 로그에 `iam.serviceAccounts.signBlob` 권한 오류가 보입니다.

### 3-11. 배포
```bash
cd functions && npm install && cd ..
firebase deploy
```
처음 배포는 몇 분 걸립니다. 완료되면 `https://프로젝트ID.web.app` 주소가 표시됩니다.

일부만 다시 배포할 때:
```bash
firebase deploy --only hosting            # 화면(public)만
firebase deploy --only functions          # 서버 함수만
firebase deploy --only firestore          # 보안 규칙·색인만
```

### 3-12. (선택) 만료된 연결 코드 자동 삭제
```bash
gcloud firestore fields ttls update expiresAt --collection-group=setupCodes --enable-ttl --project=프로젝트ID
```

### 3-13. (선택) 내 컴퓨터에서 에뮬레이터로 시험
```bash
firebase emulators:start
```
`http://localhost:5000/?emulator` 로 열면 실제 서비스 대신 에뮬레이터에 연결됩니다.
(Drive·Gemini 기능은 실제 계정 정보가 필요합니다. `functions/.secret.local` 파일에 `GEMINI_API_KEY=...`, `DRIVE_OAUTH_JSON={...}` 를 적어 두면 사용됩니다.)

---

## 4. 처음 사용하는 방법

### 교사
1. `https://프로젝트ID.web.app` → **선생님** → 이메일 회원가입 또는 Google 로그인
2. **학생 관리 → 학급 만들기** (예: 햇살반)
3. **학생 추가** → 이름을 한 줄에 한 명씩 입력 → 학생별 계정과 동물 아이콘이 자동 생성
4. 학생 옆 **연결** 버튼 → 둘 중 하나
   - **연결 코드**: 학생 기기에서 앱 주소 → **학생 기기 연결** → 8자리 코드 입력 (15분, 1회용)
   - **이 기기를 학생 기기로**: 지금 들고 있는 기기를 그 학생에게 줄 때
5. 이후 그 기기에서는 **로그인 없이** 바로 아동용 화면이 열립니다.

### 아이
1. 앱 아이콘(또는 주소)을 누르면 바로 내 화면 (상단에 내 동물 아이콘과 이름)
2. **📷 관찰하기** → 5단계: 📷 사진 → 🔍 이름 → 🎤 이야기 → 😊 기분 → ✅ 저장
3. **📚 내 기록** → 사진 카드로 날짜별 기록 보기 → 눌러서 자세히 보기

### 기기 관리 (교사)
- 아이 화면 오른쪽 위 ⚙️ → 곱셈 문제(어른 확인) → 저장 대기 확인 / **이 기기 로그아웃**
- 교사 화면 **학생 관리**에서 **원격 로그아웃**(📱) 또는 **비활성화**(⏻) → 연결된 기기에서 즉시 사용 중지

---

## 5. 기능 설명

| 기능 | 동작 |
|---|---|
| 자동 로그인 | Firebase Auth `browserLocalPersistence` 로 앱을 껐다 켜도, 새로고침해도 로그인 유지 |
| 사진 | 기본 카메라 앱으로 촬영 또는 앨범 선택, 최대 3장, 미리보기·다시 찍기·삭제, 자동 크기 축소(1600px JPEG) |
| 음성 녹음 | iPhone(m4a)·Android(webm) 자동 형식 선택, 최대 3분, 다시 듣기·삭제 |
| 자동 받아쓰기 | 녹음과 동시에 브라우저 한국어 음성 인식 → 글자 표시, 아이·교사가 수정 가능. 인식이 안 되는 브라우저는 **🔤 글자로 바꾸기**(Gemini) |
| 감정 아이콘 | 😍좋아요 😮신기해요 🥰귀여워요 😨무서워요 😖징그러워요 😢슬퍼요 🤔궁금해요 😆재미있어요 — 여러 개 선택 |
| 관찰 대상 | 직접 쓰기, 🎤 말로 쓰기, 그림 12개 중 고르기, **✨ 이게 뭘까?**(사진을 Gemini 가 알려 줌) |
| OCR | 사진의 🔤 버튼 → 글자 추출 → **매번** "이름에 / 관찰 내용에 / 복사 / 안 넣기" 선택 |
| 💡 질문 받기 | Gemini 가 관찰을 돕는 짧은 질문 3개 제안 |
| 임시 저장 | 작성 중인 내용(사진·녹음 포함)을 IndexedDB 에 자동 저장 → 나갔다 와도 **이어서 하기** |
| 오프라인 | 인터넷이 없을 때 저장하면 기기에 보관 → 연결되면 자동 전송 (내 기록에 ⏳ 표시) |
| 중복 저장 방지 | 관찰일지마다 고유 ID 를 문서 ID 로 사용, 사진도 같은 ID 로 중복 업로드 확인 |
| 교사 대시보드 | 전체 학생 수, 전체·오늘·7일 기록 수, 참여 학생, 최근 관찰일지, 학급별 현황, 감정 분포, 자주 관찰한 대상 |
| 관찰일지 관리 | 학급·학생·기간·검색어·감정 필터, 상세 보기(사진·녹음), 수정, 삭제 |
| ✨ AI 관찰 요약 | 학생 선택 후 → 관심 대상, 감정 표현, 변화, 다음 활동 제안 정리 (참고용) |
| 엑셀 | 전체 통합(학급별 선택 가능) / 학생별 개별 / 현재 검색 결과. 학생 이름, 학급, 작성 날짜, 관찰 대상, 감정, 관찰 내용, 음성 텍스트, 사진 링크, 음성 링크, 생성 시간 + '요약' 시트 |

---

## 6. 보안 구조

- **역할 구분**: 서버가 부여한 Firebase Auth 커스텀 클레임 `role`(teacher / student)로 판단합니다. 화면에서 바꿀 수 없습니다.
- **학생 계정**: 이메일·비밀번호 없이 서버(`createStudent`)만 만들 수 있습니다. 로그인은 교사가 발급한 1회용 연결 코드로만 가능하며, 서버에는 코드의 해시값만 저장됩니다.
- **Firestore 규칙** (`firestore.rules`)
  - 학생: 본인 관찰일지만 읽기/작성. 저장할 때 학생 ID·학급·담당 교사가 로그인 정보와 일치해야 함. 계정이 비활성화되면 읽기·쓰기 모두 차단
  - 교사: 본인 학급·학생·관찰일지만 조회·수정·삭제. 학생 계정 상태(활성화 등)는 직접 수정 불가 → 서버 함수로만
- **사진·음성**: Drive 파일을 공개 링크로 만들지 않습니다. `/api/media` 서버가 로그인 토큰과 권한(본인 학생 또는 담당 교사)을 확인한 뒤에만 내려줍니다.
- **Gemini API 키**: Cloud Functions 비밀값(Secret Manager)에만 저장됩니다.
- **비활성화·원격 로그아웃**: Auth 계정 비활성화 + 토큰 폐기 + 학생 기기에서 실시간 감지 후 즉시 로그아웃.
- **화면 출력**: 사용자 입력은 모두 HTML 이스케이프 후 표시합니다.

---

## 7. 기기·브라우저 주의사항

- **학생 1명 = 기기 1대(또는 브라우저 프로필 1개)** 가 기본입니다. 한 기기를 여러 학생이 번갈아 쓰려면 별도의 학생 전환·본인 확인 기능이 필요합니다(현재 버전 미포함).
- **iPhone·iPad**: Safari 는 일정 기간 방문하지 않은 웹사이트의 저장 데이터를 지울 수 있습니다. **공유 버튼 → 홈 화면에 추가** 후 그 아이콘으로 열고, 그 안에서 기기 연결을 하면 로그인이 안정적으로 유지됩니다. (홈 화면 앱과 Safari 는 저장 공간이 서로 분리되어 있습니다)
- 카메라·마이크 권한을 거부했다면:
  - iPhone/iPad: **설정 → Safari → 카메라/마이크 → 허용** (홈 화면 앱이면 해당 앱 설정)
  - Android Chrome: 주소창 왼쪽 자물쇠 → **권한 → 카메라/마이크 허용**
- 자동 받아쓰기는 브라우저 음성 인식을 사용합니다. 지원하지 않는 브라우저(예: Firefox)에서는 녹음 후 **🔤 글자로 바꾸기**를 누르면 Gemini 로 받아씁니다.

---

## 8. 문제 해결

| 증상 | 확인할 것 |
|---|---|
| 화면에 "데모 모드"가 계속 보임 | `public/js/config.js` 의 `apiKey` 가 `YOUR_...` 인지 확인 후 다시 배포 |
| 교사 로그인 후 바로 로그아웃됨 | `TEACHER_EMAIL_ALLOWLIST` 에 포함된 이메일인지, 이메일 인증을 했는지 확인. `firebase functions:log` 로 오류 확인 |
| Google 로그인 팝업 오류 | Authentication → 승인된 도메인에 현재 주소가 있는지 |
| 학생 기기 연결 시 서버 오류 | [3-10](#3-10--학생-로그인-토큰-권한-부여-꼭-필요) 토큰 생성자 권한 / IAM Credentials API |
| 사진이 "저장 기다리는 중"에서 안 넘어감 | Drive API 사용 설정, `DRIVE_OAUTH_JSON`·`DRIVE_FOLDER_ID` 확인. 아이 화면 ⚙️ → 저장 대기에 오류 문구가 표시됨 |
| 사진이 안 보임(깨짐) | `firebase.json` 의 `/api/media` 연결 확인 (Hosting 주소로 접속해야 함) |
| AI 버튼이 "대답할 수 없어요" | `GEMINI_API_KEY` 등록 여부, `GEMINI_MODEL` 이름이 사용 가능한지 |
| 목록이 안 나오고 index 오류 | `firebase deploy --only firestore` 로 색인 배포 후 몇 분 대기 |
| 엑셀이 안 받아짐 | 인터넷 연결 확인(예비 파일 `vendor/xlsx.full.min.js` 도 함께 배포됐는지) |

함수 오류 확인: `firebase functions:log` 또는 Google Cloud 콘솔 → Logging

---

## 9. 기존 서비스가 있을 때

이미 쓰던 관찰일지 앱이 있다면 바로 덮어쓰지 말고 다음을 먼저 확인하세요.
1. 기존 Firestore 컬렉션 이름·필드 비교: 이 앱은 `users`, `classes`, `students`, `observations`, `setupCodes`, `config` 를 사용합니다.
2. 기존 관찰일지에 `teacherId`, `studentUid`, `classId` 필드가 없으면 보안 규칙 때문에 보이지 않습니다. 이 필드를 채우는 일회성 변환 스크립트가 필요합니다.
3. 기존 보안 규칙을 백업한 뒤 `firestore.rules` 를 배포하세요.
4. 기존 학생 계정이 있다면 커스텀 클레임(`role:'student', studentId, classId, teacherId`)을 부여해야 합니다.

---

## 10. PRD 체크리스트 대응표

| PRD 항목 | 구현 위치 |
|---|---|
| 서비스명 초록이노트 | 전체 화면, `manifest.webmanifest` |
| 교사·학생 화면 완전 분리 | `css/teacher.css` / `css/kid.css`, `js/teacher/*` / `js/kid/*`, `app.js` 역할별 라우팅 |
| 교사 이메일·Google 로그인 | `views-public.js` → `renderTeacherLogin` |
| 교사가 학생별 계정 생성 | `teacher/students.js` → `functions:createStudent` |
| 학생별 최초 로그인 설정 | 연결 코드 `createSetupCode` / `redeemSetupCode`, "이 기기를 학생 기기로" |
| 최초 로그인 후 자동 로그인 유지 | `firebase-api.js` `browserLocalPersistence` |
| 학생 로그인 없이 바로 기록 | `app.js` 학생 → `#/kid` 바로 이동 |
| 학생별 기록 분리 저장 | `observations.studentUid/studentId` + `firestore.rules` |
| 아동용 아이콘 중심 | `kid/*` 이모지·그림 버튼, 5단계 작성 |
| 교사용 전문적 디자인 | `teacher.css` (Deep Green/Sage/Ivory/Muted Yellow/Charcoal) |
| 사진 촬영·저장 | `kid/write.js` 사진 단계 → `uploadMedia`(Google Drive) |
| 음성 녹음·자동 받아쓰기 | `lib/media.js`, `kid/write.js` 이야기 단계, `aiHelper:transcribe` |
| 감정 다중 선택 | `kid/write.js` 기분 단계 |
| 안정적 저장 | `outbox.js` (임시 보관·재시도·중복 방지) |
| 교사 학생별 기록 확인 | `teacher/observations.js` |
| 전체·개별 엑셀 | `teacher/export.js`, `lib/excel.js` |
| 접근 권한·계정 보안 | `firestore.rules`, `functions/index.js` |
| 모바일·태블릿 | 반응형 CSS, 카메라 `capture`, MediaRecorder 형식 자동 선택 |

---

### 라이선스 참고
- 엑셀 생성: [SheetJS](https://sheetjs.com) (Apache-2.0, `public/vendor/xlsx-LICENSE.txt`)
- 글꼴: Pretendard (OFL), Jua (OFL) — CDN 으로 불러오며 실패 시 기본 글꼴 사용
