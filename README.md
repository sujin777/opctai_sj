# Google Gemini Chat (`opctai`)

Google Gemini API(`@google/genai`)와 연동된 멀티턴 웹 채팅 애플리케이션입니다.  
[`gemini-harness`](https://github.com/namojo/gemini-harness) 및 [`revfactory/harness` v2](https://github.com/revfactory/harness)의 아키텍처·품질 패턴을 참고하여 **동적 모델 조회, 실시간 SSE 스트리밍, Producer-Reviewer 적대적 검증 모드, 피드백 진화(Evolve) 규칙, 자동 재시도 및 호출 메트릭**을 탑재했습니다.

---

## 주요 업그레이드 내역

### 1. OpenAI Legacy → 최신 Google Gemini API 전환
- 지원 종료된 `openai` v3 (`text-davinci-003`) 제거 후 공식 `@google/genai` SDK 도입
- 최신 **Gemini 4 / 3.8 계열** 모델 기본 지원:
  - `gemini-4-hydrogen` (빠른 코딩·일상, 기본값)
  - `gemini-4-neon` (균형·고성능)
  - `gemini-4-argon` / `gemini-4-carbon` (프론티어 추론)
  - `gemini-3.8-flash` / `gemini-3.5-flash-lite` (고성능·저지연)

### 2. `gemini-harness` 참고 개선 사항
- **동적 모델 조회 (`GET /api/models`)**: 현재 `GEMINI_API_KEY`로 접근 가능한 `generateContent` 지원 모델을 API에서 실시간 조회하며, 키가 없거나 오프라인일 때는 최신 기본 목록으로 안전하게 폴백합니다.
- **지수 백오프 자동 재시도 (`withRetry`) & 에러 분류**: `429`(Rate Limit), `500`/`502`/`503`/`504`, 네트워크 타임아웃 등 일시적 오류 발생 시 최대 3회(1.5s → 3s) 자동 재시도하며, 인증/입력 오류는 즉시 한국어 안내를 반환합니다.
- **호출 메트릭 기록**: 모든 응답의 소요 시간(`latencyMs`) 및 토큰 사용량(`usageMetadata`)을 UI 하단에 표시하고 `server/logs/calls.jsonl`에 기록합니다.

### 3. `revfactory/harness` v2 참고 개선 사항
- **Producer → Reviewer 적대적 검증 모드 (`mode: 'verified'`)**:
  - 단일 모델이 내놓는 "그럴듯하지만 틀린" 답변을 줄이기 위해 **1단계(Producer: 초안 생성) → 2단계(Reviewer: 결함·엣지케이스 검증 및 개선안 스트리밍)** 파이프라인을 제공합니다.
- **피드백 진화 규칙 (Harness Evolve)**:
  - 상단 **`진화 규칙`** 패널에서 나만의 규칙(예: *"코드는 TypeScript로 작성"*, *"핵심 주석 포함"*)을 추가하면 모든 대화의 시스템 프롬프트에 자동 누적 반영됩니다.
- **합리적 모델 티어링**:
  - 작업 성격(빠른 응답 / 균형 / 프론티어 / 검증용 리뷰어 `GEMINI_REVIEWER_MODEL`)에 따라 최적 모델을 선택하거나 `server/.env`로 지정할 수 있습니다.

### 4. 웹 UI / UX 개선
- **실시간 SSE 스트리밍 (`POST /api/chat/stream`)** 및 생성 중 **중지** 버튼
- **역할 프리셋**: `일반 어시스턴트`, `코딩 전문가`, `핵심 요약`
- **안전한 마크다운 & 코드 블록 복사**: XSS 방지 렌더링, 코드 블록 원클릭 **`복사`** 버튼
- **대화 복원 & 내보내기**: `localStorage` 자동 복원 및 **`내보내기`** 버튼으로 `.md` 파일 다운로드
- **한글 IME 안전 입력**: 한글 조합 중 `Enter` 중복 전송 방지, `Shift+Enter` 줄바꿈 지원

---

## 설치 및 설정 방법

### 1. 의존성 설치
```powershell
cd server
npm install

cd ..\client
npm install
```

### 2. 환경 변수 설정 (`server/.env`)
`server/.env.example`을 참고하여 `server/.env` 파일을 생성하고 API 키를 입력합니다.
```env
GEMINI_API_KEY=여기에_본인의_GEMINI_API_KEY_입력
GEMINI_MODEL=gemini-4-hydrogen
# GEMINI_REVIEWER_MODEL=gemini-4-neon
PORT=5000
```

---

## 실행 방법

### 방법 A: `Run.bat` 원클릭 실행 (권장)
프로젝트 루트의 `Run.bat`을 실행합니다.
1. Gemini 서버(`http://localhost:5000`) 시작
2. Gemini 클라이언트(`http://localhost:5173`) 시작
3. **ELDO 브라우저**로 `http://localhost:5173` 자동 오픈

### 방법 B: 터미널 수동 실행
```powershell
# 터미널 1 (백엔드)
cd server
npm run server

# 터미널 2 (프론트엔드)
cd client
npm run dev
```
실행 후 브라우저에서 `http://localhost:5173`으로 접속합니다.

---

## 사용 방법

1. **실행 모드 선택**:
   - `표준 스트리밍`: 빠른 실시간 응답
   - `검증 모드 (Producer→Reviewer)`: 초안 생성 후 비평가가 한 번 더 검증·보완하여 출력
2. **역할 프리셋 & 모델 선택**: 상단 드롭다운에서 용도에 맞는 프리셋과 모델을 선택합니다. (`API 실시간 동기화` 배지가 표시되면 API 키와 연동된 최신 목록입니다.)
3. **진화 규칙 (`진화 규칙` 버튼)**: 원하는 출력 스타일·코딩 규칙을 등록해 답변 품질을 지속적으로 맞출 수 있습니다.
4. **메시지 입력**: `Enter`로 전송, `Shift + Enter`로 줄바꿈하며, 답변 중 `중지` 버튼으로 중단할 수 있습니다.
5. **내보내기 / 새 대화**: `내보내기`로 현재 대화를 Markdown(`.md`)으로 저장하고, `새 대화`로 대화 내역을 초기화할 수 있습니다.

---

## API 엔드포인트 요약 (`server/server.js`)
- `GET /`: 서버 상태, 기본 모델, API 키 설정 여부 확인
- `GET /api/models`: 사용 가능한 Gemini 모델 목록 조회 (API 실시간 조회 / 폴백)
- `POST /api/chat/stream`: SSE 실시간 스트리밍 (`standard` / `verified` 모드 지원)
- `POST /`: 단일 JSON 응답 (기존 호환용)

---

## 문제 해결
- **`GEMINI_API_KEY가 server/.env 파일에 설정되지 않았습니다.`**: `server/.env` 파일 위치와 키 값을 확인한 뒤 서버를 재시작하세요.
- **`오프라인 목록` 표시**: 백엔드 서버(`http://localhost:5000`)가 실행 중인지 확인하세요.
- **`429` 또는 일시적 서버 오류**: 서버가 자동으로 최대 3회 재시도하며, 지속될 경우 `gemini-4-hydrogen` 또는 `gemini-3.8-flash` 모델로 변경해 보세요.
