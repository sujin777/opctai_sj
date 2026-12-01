import { GoogleGenAI } from '@google/genai';

export const LATEST_MODELS = [
  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen (빠른 코딩·일상)', tier: 'fast' },
  { id: 'gemini-4-neon', label: 'Gemini 4 Neon (균형·고성능)', tier: 'balanced' },
  { id: 'gemini-4-argon', label: 'Gemini 4 Argon (프론티어 추론)', tier: 'frontier' },
  { id: 'gemini-4-carbon', label: 'Gemini 4 Carbon (최상위 프론티어)', tier: 'frontier' },
  { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash (고성능·가성비)', tier: 'fast' },
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash Lite (초경량·저지연)', tier: 'fast' },
];

export const DEFAULT_MODEL = process.env.GEMINI_MODEL || LATEST_MODELS[0].id;

export const REVIEWER_MODEL = process.env.GEMINI_REVIEWER_MODEL || 'gemini-4-neon';

export const SYSTEM_PRESETS = {
  general: '당신은 정확하고 친절한 Google Gemini AI 어시스턴트입니다. 한국어 질문에는 명확하고 구조화된 한국어로 답변하세요.',
  coding: '당신은 시니어 소프트웨어 엔지니어입니다. 코드 작성, 디버깅, 리팩토링 시 실행 가능하고 깔끔한 코드와 핵심 이유를 설명하세요.',
  concise: '핵심만 간결하게 불릿 포인트로 정리해서 답변하세요.',
};

export const REVIEWER_SYSTEM_PROMPT = `당신은 엄격한 적대적 검증자(Reviewer)입니다.
사용자의 원래 질문과 Producer가 작성한 초안을 검토하여:
1) 사실 오류, 논리 비약, 누락된 엣지케이스, 실행 불가능한 코드가 있는지 점검하고,
2) 발견된 결함을 수정하여 더 정확하고 완성도 높은 최종 답변을 작성하세요.
출력 형식:
- 먼저 "[검증 요약]" 한두 줄로 주요 보완점을 간단히 밝히고,
- 이어서 "---" 구분선 아래에 최종 개선된 답변 전체를 제공하세요.`;

export function hasValidApiKey() {
  const apiKey = process.env.GEMINI_API_KEY;
  return Boolean(apiKey && apiKey.trim() && apiKey !== 'your_gemini_api_key_here');
}

export function getGeminiClient() {
  if (!hasValidApiKey()) {
    const err = new Error('GEMINI_API_KEY가 server/.env 파일에 설정되지 않았습니다.');
    err.status = 401;
    throw err;
  }
  return new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY.trim() });
}
