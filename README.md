# Shorts Lab

YouTube Shorts를 활용한 고강도 영어 리스닝 트레이너. 영상의 오디오를 자동으로 분석하여 세그먼트별 3단계 학습(Blind Dictation → Shadowing → Over-Speed Listening)을 제공한다.

## 주요 기능

- **자동 파이프라인**: YouTube Shorts URL 입력 → yt-dlp 다운로드 → ffmpeg 변환 → whisper.cpp STT → LLM 스마트 세그먼트 분할
- **3단계 학습 플로우**:
  1. **Blind Dictation** — 영상을 블러 처리한 상태로 듣고 받아쓰기. 90% 이상 정확도 시 통과
  2. **Shadowing** — 자막을 보며 따라 말하기. 선택적 녹음 및 A/B 비교 재생
  3. **Over-Speed Listening** — 1.2x/1.5x 배속으로 듣기. 자동 완료 후 다음 세그먼트 진행
- **LLM 스마트 세그먼트 분할**: whisper.cpp STT 결과를 ollama(llama3.1:8b)에 전달하여 문장 완결성 기준으로 세그먼트 재분할. LLM 미응답 시 기존 시간 기반 로직으로 자동 폴백
- **LLM 피드백**: 딕테이션 실패 시 ollama(llama3.1:8b)를 통해 틀린 부분에 대한 구체적 피드백 제공
- **학습 유연성**: Show Answer(정답 보기), Skip(딕테이션 건너뛰기), Show/Hide Video(블러 토글)
- **세션 영속성**: localStorage에 세션과 진행 상태를 저장하여 새로고침/재접속 후에도 이어서 학습 가능
- **이전 세션 관리**: 랜딩 페이지에서 이전 세션 목록 표시, 이어하기/삭제

## 기술 스택

| 영역 | 기술 |
|---|---|
| 프레임워크 | Next.js 16 (App Router, Turbopack) |
| 언어 | TypeScript (strict) |
| 상태 관리 | Zustand |
| 스타일링 | Tailwind CSS 4 |
| STT | whisper.cpp (ggml-large-v3) |
| 오디오 다운로드 | yt-dlp |
| 오디오 변환 | ffmpeg / ffprobe |
| LLM 세그먼트 분할 / 피드백 | Ollama (llama3.1:8b) |
| 영상 재생 | YouTube IFrame API |

## 사전 요구사항

다음 도구들이 시스템에 설치되어 있어야 한다:

- **Node.js** >= 18
- **yt-dlp** — `brew install yt-dlp` 또는 [공식 설치 가이드](https://github.com/yt-dlp/yt-dlp#installation)
- **ffmpeg / ffprobe** — `brew install ffmpeg`
- **whisper.cpp** — 빌드 후 모델 다운로드 필요
  - 기본 경로: `~/whisper.cpp/build/bin/whisper-cli`
  - 기본 모델: `~/whisper.cpp/models/ggml-large-v3.bin`
  - 환경 변수로 커스텀 경로 지정 가능: `WHISPER_CPP_PATH`, `WHISPER_MODEL_PATH`
- **Ollama** — LLM 세그먼트 분할 및 피드백용 (선택사항, 없으면 시간 기반 분할 / 피드백 없이 동작)
  - `ollama pull llama3.1:8b`
  - 서버 실행: `ollama serve` (기본 `http://localhost:11434`)
  - 환경 변수로 커스텀 설정 가능: `OLLAMA_BASE_URL`, `OLLAMA_MODEL`

## 설치 및 실행

```bash
# 의존성 설치
npm install

# 개발 서버 실행
npm run dev

# 프로덕션 빌드
npm run build
npm start
```

브라우저에서 `http://localhost:3000`으로 접속.

## 사용법

1. 랜딩 페이지에서 YouTube Shorts URL을 입력하고 **Start Training** 클릭
2. 파이프라인이 오디오 추출 → STT → LLM 스마트 세그먼트 분할을 자동 처리 (수십 초 소요)
3. 학습 화면에서 세그먼트별 3단계 학습 진행:
   - **Step 1 (Blind Dictation)**: 블러 처리된 영상을 듣고 텍스트 입력 → Submit
   - 90% 미만이면 LLM 피드백 표시. Show Answer / Skip / Show Video로 유연하게 진행 가능
   - **Step 2 (Shadowing)**: 자막을 보며 따라 말하기. 녹음 후 원본과 비교 가능
   - **Step 3 (Over-Speed)**: 1.2x~1.5x 배속 리스닝. 자동 완료 후 다음 세그먼트로 이동
4. 페이지를 새로고침해도 진행 상태가 유지됨
5. 랜딩 페이지의 **Previous Sessions** 목록에서 이전 세션 이어하기 또는 삭제

## 프로젝트 구조

```
src/
├── app/
│   ├── api/
│   │   ├── evaluate/route.ts    # POST /api/evaluate — Ollama LLM 피드백
│   │   └── sessions/route.ts    # POST /api/sessions — 파이프라인 실행
│   ├── study/[sessionId]/
│   │   └── page.tsx             # 학습 화면 (localStorage 하이드레이션)
│   ├── page.tsx                 # 랜딩 페이지 (URL 입력 + 이전 세션 목록)
│   └── layout.tsx
├── components/
│   ├── BlindDictation.tsx       # 딕테이션 UI + LLM 피드백 표시
│   ├── Shadowing.tsx            # 섀도잉 UI (녹음, A/B 재생)
│   ├── OverSpeedListening.tsx   # 배속 리스닝 UI
│   ├── StudyPanel.tsx           # 3단계 스텝 라우터
│   └── VideoPlayer.tsx          # YouTube IFrame + 블러 오버레이 + 루프
├── lib/
│   ├── accuracy.ts              # Levenshtein 기반 정확도 계산
│   ├── pipeline.ts              # yt-dlp → ffmpeg → whisper.cpp → LLM 세그먼트 분할 파이프라인
│   ├── sessionStorage.ts        # localStorage 영속성 레이어
│   └── youtube.ts               # YouTube URL → videoId 추출
├── store/
│   └── useStudyStore.ts         # Zustand 전역 상태 (세션, 재생, 학습 흐름)
└── types/
    └── index.ts                 # 타입 정의 (Segment, StudySession, etc.)
```

## 환경 변수 (선택)

| 변수 | 기본값 | 설명 |
|---|---|---|
| `WHISPER_CPP_PATH` | `~/whisper.cpp/build/bin/whisper-cli` | whisper.cpp 실행 파일 경로 |
| `WHISPER_MODEL_PATH` | `~/whisper.cpp/models/ggml-large-v3.bin` | whisper 모델 파일 경로 |
| `OLLAMA_BASE_URL` | `http://localhost:11434` | Ollama 서버 주소 |
| `OLLAMA_MODEL` | `llama3.1:8b` | 세그먼트 분할에 사용할 Ollama 모델 |
