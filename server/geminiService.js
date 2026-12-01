import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_MODEL, LATEST_MODELS, getGeminiClient, hasValidApiKey } from './config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const METRICS_FILE = path.join(__dirname, 'logs', 'calls.jsonl');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isTransientError(error) {
  const status = error?.status ?? error?.code;
  if ([429, 500, 502, 503, 504].includes(Number(status))) return true;
  const msg = String(error?.message || '').toLowerCase();
  return (
    msg.includes('rate limit') ||
    msg.includes('quota') ||
    msg.includes('timeout') ||
    msg.includes('econnreset') ||
    msg.includes('temporarily unavailable')
  );
}

export async function withRetry(fn, maxAttempts = 3) {
  let lastError;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (attempt >= maxAttempts || !isTransientError(error)) {
        throw error;
      }
      const delayMs = 1500 * Math.pow(2, attempt - 1);
      await sleep(delayMs);
    }
  }
  throw lastError;
}

export function formatGeminiError(error) {
  const status = Number(error?.status || 500);
  const msg = error?.message || 'Google Gemini 응답 생성 중 오류가 발생했습니다.';
  if (status === 401 || msg.includes('API key')) {
    return { status: 401, message: 'GEMINI_API_KEY가 유효하지 않거나 설정되지 않았습니다.' };
  }
  if (status === 429) {
    return { status: 429, message: '요청 한도(Rate Limit)를 초과했습니다. 잠시 후 다시 시도해 주세요.' };
  }
  if (status >= 400 && status < 500) {
    return { status, message: msg };
  }
  return { status: 500, message: msg };
}

export function buildContents(prompt, history = []) {
  const sanitizedHistory = Array.isArray(history)
    ? history
        .filter((item) => item && typeof item.text === 'string' && item.text.trim())
        .slice(-20)
        .map((item) => ({
          role: item.role === 'model' ? 'model' : 'user',
          parts: [{ text: item.text }],
        }))
    : [];

  return [...sanitizedHistory, { role: 'user', parts: [{ text: prompt.trim() }] }];
}

export async function listAvailableModels() {
  if (!hasValidApiKey()) {
    return { source: 'fallback', defaultModel: DEFAULT_MODEL, models: LATEST_MODELS };
  }

  try {
    const ai = getGeminiClient();
    const pager = await ai.models.list();
    const fetched = [];
    for await (const model of pager) {
      const shortName = String(model?.name || '').split('/').pop();
      if (!shortName.startsWith('gemini')) continue;
      const actions = model?.supportedActions || model?.supportedGenerationMethods || [];
      if (Array.isArray(actions) && actions.length > 0 && !actions.includes('generateContent')) {
        continue;
      }
      fetched.push({
        id: shortName,
        label: model?.displayName ? `${model.displayName} (${shortName})` : shortName,
      });
    }

    if (fetched.length === 0) {
      return { source: 'fallback', defaultModel: DEFAULT_MODEL, models: LATEST_MODELS };
    }

    const knownMap = new Map(LATEST_MODELS.map((m) => [m.id, m]));
    const merged = fetched.map((m) => knownMap.get(m.id) || m);
    merged.sort((a, b) => {
      const ia = LATEST_MODELS.findIndex((x) => x.id === a.id);
      const ib = LATEST_MODELS.findIndex((x) => x.id === b.id);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return b.id.localeCompare(a.id);
    });

    return { source: 'api', defaultModel: DEFAULT_MODEL, models: merged };
  } catch {
    return { source: 'fallback', defaultModel: DEFAULT_MODEL, models: LATEST_MODELS };
  }
}

export async function recordMetrics(entry) {
  try {
    await fs.mkdir(path.dirname(METRICS_FILE), { recursive: true });
    const line = JSON.stringify({ ts: new Date().toISOString(), ...entry }) + '\n';
    await fs.appendFile(METRICS_FILE, line, 'utf-8');
  } catch {
    // Best-effort metrics logging
  }
}
