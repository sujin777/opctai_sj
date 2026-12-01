import express from 'express';
import * as dotenv from 'dotenv';
import cors from 'cors';
import {
  DEFAULT_MODEL,
  REVIEWER_MODEL,
  REVIEWER_SYSTEM_PROMPT,
  SYSTEM_PRESETS,
  getGeminiClient,
  hasValidApiKey,
} from './config.js';
import {
  buildContents,
  formatGeminiError,
  listAvailableModels,
  recordMetrics,
  withRetry,
} from './geminiService.js';

dotenv.config();

const PORT = process.env.PORT || 5000;
const app = express();
app.use(cors());
app.use(express.json({ limit: '1mb' }));

function resolveSystemInstruction(preset, customInstruction, evolveRules = []) {
  const base =
    typeof customInstruction === 'string' && customInstruction.trim()
      ? customInstruction.trim()
      : SYSTEM_PRESETS[preset] || SYSTEM_PRESETS.general;

  const rules = Array.isArray(evolveRules)
    ? evolveRules.filter((r) => typeof r === 'string' && r.trim()).slice(-10)
    : [];

  if (rules.length === 0) return base;
  return `${base}\n\n[사용자 맞춤 피드백 규칙(Evolve)]\n${rules.map((r, i) => `${i + 1}. ${r.trim()}`).join('\n')}`;
}

app.get('/', (req, res) => {
  res.status(200).send({
    status: 'ready',
    provider: 'Google Gemini',
    defaultModel: DEFAULT_MODEL,
    reviewerModel: REVIEWER_MODEL,
    apiKeyConfigured: hasValidApiKey(),
  });
});

app.get('/api/models', async (req, res) => {
  const result = await listAvailableModels();
  res.status(200).send(result);
});

app.post('/api/chat/stream', async (req, res) => {
  const startedAt = Date.now();
  const {
    prompt,
    history = [],
    model,
    preset = 'general',
    mode = 'standard',
    systemInstruction,
    evolveRules = [],
  } = req.body || {};

  if (typeof prompt !== 'string' || !prompt.trim()) {
    return res.status(400).send({ error: '질문(prompt)을 입력해 주세요.' });
  }

  const targetModel = typeof model === 'string' && model.trim() ? model.trim() : DEFAULT_MODEL;
  const contents = buildContents(prompt, history);
  const sysText = resolveSystemInstruction(preset, systemInstruction, evolveRules);

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  const sendEvent = (payload) => {
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  try {
    const ai = getGeminiClient();

    if (mode === 'verified') {
      // Phase 1: Producer generates initial draft
      sendEvent({ type: 'stage', stage: 'producer', message: `1단계(Producer: ${targetModel}) 초안 생성 중...` });
      const producerRes = await withRetry(() =>
        ai.models.generateContent({
          model: targetModel,
          contents,
          config: { systemInstruction: sysText },
        })
      );
      const draftText = producerRes?.text || '';

      // Phase 2: Reviewer critiques and streams refined final answer
      sendEvent({ type: 'stage', stage: 'reviewer', message: `2단계(Reviewer: ${REVIEWER_MODEL}) 검증 및 개선안 생성 중...` });
      const reviewPrompt = `[사용자 질문]\n${prompt.trim()}\n\n[Producer 초안]\n${draftText}`;
      const stream = await withRetry(() =>
        ai.models.generateContentStream({
          model: REVIEWER_MODEL,
          contents: [{ role: 'user', parts: [{ text: reviewPrompt }] }],
          config: { systemInstruction: REVIEWER_SYSTEM_PROMPT },
        })
      );

      let finalText = '';
      let usage = null;
      for await (const chunk of stream) {
        const text = chunk?.text || '';
        if (text) {
          finalText += text;
          sendEvent({ type: 'chunk', text });
        }
        if (chunk?.usageMetadata) {
          usage = chunk.usageMetadata;
        }
      }

      const latencyMs = Date.now() - startedAt;
      sendEvent({
        type: 'done',
        model: `${targetModel} → ${REVIEWER_MODEL}`,
        mode: 'verified',
        latencyMs,
        usage,
      });
      res.end();

      recordMetrics({
        model: targetModel,
        reviewerModel: REVIEWER_MODEL,
        mode: 'verified',
        preset,
        latencyMs,
        promptChars: prompt.length,
        responseChars: finalText.length,
        usage,
        status: 'ok',
      });
      return;
    }

    // Standard single-pass streaming
    const stream = await withRetry(() =>
      ai.models.generateContentStream({
        model: targetModel,
        contents,
        config: { systemInstruction: sysText },
      })
    );

    let fullText = '';
    let usage = null;

    for await (const chunk of stream) {
      const text = chunk?.text || '';
      if (text) {
        fullText += text;
        sendEvent({ type: 'chunk', text });
      }
      if (chunk?.usageMetadata) {
        usage = chunk.usageMetadata;
      }
    }

    const latencyMs = Date.now() - startedAt;
    sendEvent({ type: 'done', model: targetModel, mode: 'standard', latencyMs, usage });
    res.end();

    recordMetrics({
      model: targetModel,
      mode: 'standard',
      preset,
      latencyMs,
      promptChars: prompt.length,
      responseChars: fullText.length,
      usage,
      status: 'ok',
    });
  } catch (error) {
    const latencyMs = Date.now() - startedAt;
    const formatted = formatGeminiError(error);
    console.error('Gemini Stream Error:', error);
    sendEvent({ type: 'error', error: formatted.message });
    res.end();

    recordMetrics({
      model: targetModel,
      mode,
      latencyMs,
      status: 'error',
      error: formatted.message,
    });
  }
});

app.post('/', async (req, res) => {
  const startedAt = Date.now();
  try {
    const {
      prompt,
      history = [],
      model,
      preset = 'general',
      systemInstruction,
      evolveRules = [],
    } = req.body || {};

    if (typeof prompt !== 'string' || !prompt.trim()) {
      return res.status(400).send({ error: '질문(prompt)을 입력해 주세요.' });
    }

    const ai = getGeminiClient();
    const targetModel = typeof model === 'string' && model.trim() ? model.trim() : DEFAULT_MODEL;
    const contents = buildContents(prompt, history);
    const sysText = resolveSystemInstruction(preset, systemInstruction, evolveRules);

    const response = await withRetry(() =>
      ai.models.generateContent({
        model: targetModel,
        contents,
        config: { systemInstruction: sysText },
      })
    );

    const latencyMs = Date.now() - startedAt;
    const usage = response?.usageMetadata || null;

    res.status(200).send({
      bot: response.text || '',
      model: targetModel,
      latencyMs,
      usage,
    });

    recordMetrics({
      model: targetModel,
      preset,
      latencyMs,
      promptChars: prompt.length,
      responseChars: (response.text || '').length,
      usage,
      status: 'ok',
    });
  } catch (error) {
    const latencyMs = Date.now() - startedAt;
    const formatted = formatGeminiError(error);
    console.error('Gemini API Error:', error);
    res.status(formatted.status).send({ error: formatted.message });

    recordMetrics({
      model: req.body?.model || DEFAULT_MODEL,
      latencyMs,
      status: 'error',
      error: formatted.message,
    });
  }
});

app.listen(PORT, () => {
  console.log(`Google Gemini AI server started on http://localhost:${PORT} (default model: ${DEFAULT_MODEL})`);
});
