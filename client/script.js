import geminiIcon from './assets/gemini.svg';
import userIcon from './assets/user.svg';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';
const STORAGE_KEY = 'opctai_gemini_history_v1';
const EVOLVE_KEY = 'opctai_gemini_evolve_rules_v1';

const form = document.querySelector('#chat_form');
const promptInput = document.querySelector('#prompt_input');
const sendBtn = document.querySelector('#send_btn');
const stopBtn = document.querySelector('#stop_btn');
const clearBtn = document.querySelector('#clear_btn');
const exportBtn = document.querySelector('#export_btn');
const modeSelect = document.querySelector('#mode_select');
const modelSelect = document.querySelector('#model_select');
const presetSelect = document.querySelector('#preset_select');
const modelSourceBadge = document.querySelector('#model_source_badge');
const evolveBtn = document.querySelector('#evolve_btn');
const evolveCount = document.querySelector('#evolve_count');
const evolvePanel = document.querySelector('#evolve_panel');
const evolveInput = document.querySelector('#evolve_input');
const evolveAddBtn = document.querySelector('#evolve_add_btn');
const evolveList = document.querySelector('#evolve_list');
const chatContainer = document.querySelector('#chat_container');
const welcomeBanner = document.querySelector('#welcome_banner');

let loadInterval;
let activeController = null;
let conversationHistory = [];
let evolveRules = [];

function escapeHtml(str) {
  return str
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function renderFormattedText(container, rawText) {
  const parts = rawText.split(/```([a-zA-Z0-9_-]*)\n?([\s\S]*?)```/g);
  container.innerHTML = '';

  for (let i = 0; i < parts.length; i += 3) {
    const textPart = parts[i];
    if (textPart) {
      const span = document.createElement('span');
      let safe = escapeHtml(textPart);
      safe = safe.replace(/`([^`\n]+)`/g, '<code class="inline-code">$1</code>');
      safe = safe.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
      span.innerHTML = safe;
      container.appendChild(span);
    }

    if (i + 2 < parts.length) {
      const lang = parts[i + 1] || 'code';
      const code = parts[i + 2] || '';

      const block = document.createElement('div');
      block.className = 'code-block';

      const header = document.createElement('div');
      header.className = 'code-header';

      const langLabel = document.createElement('span');
      langLabel.textContent = lang;

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'copy-code-btn';
      copyBtn.textContent = '복사';
      copyBtn.addEventListener('click', async () => {
        await navigator.clipboard.writeText(code).catch(() => {});
        copyBtn.textContent = '복사됨';
        setTimeout(() => {
          copyBtn.textContent = '복사';
        }, 1500);
      });

      header.appendChild(langLabel);
      header.appendChild(copyBtn);

      const pre = document.createElement('pre');
      pre.textContent = code;

      block.appendChild(header);
      block.appendChild(pre);
      container.appendChild(block);
    }
  }
}

function loader(element) {
  element.textContent = '';
  loadInterval = setInterval(() => {
    element.textContent += '.';
    if (element.textContent === '....') {
      element.textContent = '';
    }
  }, 300);
}

function appendChatStripe(isAi, value, metaText = '') {
  if (welcomeBanner) {
    welcomeBanner.style.display = 'none';
  }

  const wrapper = document.createElement('div');
  wrapper.className = isAi ? 'wrapper ai' : 'wrapper';

  const chat = document.createElement('div');
  chat.className = 'chat';

  const profile = document.createElement('div');
  profile.className = 'profile';

  const img = document.createElement('img');
  img.src = isAi ? geminiIcon : userIcon;
  img.alt = isAi ? 'Google Gemini' : '사용자';
  profile.appendChild(img);

  const messageCol = document.createElement('div');
  messageCol.className = 'message-col';

  const stageDiv = document.createElement('div');
  stageDiv.className = 'stage-status';

  const message = document.createElement('div');
  message.className = 'message';
  if (isAi && value) {
    renderFormattedText(message, value);
  } else {
    message.textContent = value;
  }

  const meta = document.createElement('div');
  meta.className = 'meta-info';
  if (metaText) {
    meta.textContent = metaText;
  }

  messageCol.appendChild(stageDiv);
  messageCol.appendChild(message);
  messageCol.appendChild(meta);
  chat.appendChild(profile);
  chat.appendChild(messageCol);
  wrapper.appendChild(chat);
  chatContainer.appendChild(wrapper);

  chatContainer.scrollTop = chatContainer.scrollHeight;
  return { messageDiv: message, metaDiv: meta, stageDiv };
}

function saveHistory() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(conversationHistory.slice(-40)));
  } catch {
    // Ignore storage quota errors
  }
}

function restoreHistory() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    if (Array.isArray(saved) && saved.length > 0) {
      conversationHistory = saved;
      for (const item of saved) {
        appendChatStripe(item.role === 'model', item.text, item.meta || '');
      }
    }
  } catch {
    conversationHistory = [];
  }
}

function saveEvolveRules() {
  try {
    localStorage.setItem(EVOLVE_KEY, JSON.stringify(evolveRules));
  } catch {
    // Ignore storage errors
  }
}

function renderEvolveRules() {
  evolveCount.textContent = String(evolveRules.length);
  evolveList.innerHTML = '';
  evolveRules.forEach((rule, idx) => {
    const li = document.createElement('li');
    const span = document.createElement('span');
    span.textContent = rule;
    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.textContent = '×';
    delBtn.title = '규칙 삭제';
    delBtn.addEventListener('click', () => {
      evolveRules.splice(idx, 1);
      saveEvolveRules();
      renderEvolveRules();
    });
    li.appendChild(span);
    li.appendChild(delBtn);
    evolveList.appendChild(li);
  });
}

function restoreEvolveRules() {
  try {
    const saved = JSON.parse(localStorage.getItem(EVOLVE_KEY) || '[]');
    if (Array.isArray(saved)) {
      evolveRules = saved.filter((r) => typeof r === 'string' && r.trim());
    }
  } catch {
    evolveRules = [];
  }
  renderEvolveRules();
}

async function loadModels() {
  try {
    const res = await fetch(`${API_URL}/api/models`);
    if (!res.ok) throw new Error('모델 조회 실패');
    const data = await res.json();

    if (Array.isArray(data.models) && data.models.length > 0) {
      modelSelect.innerHTML = '';
      for (const m of data.models) {
        const opt = document.createElement('option');
        opt.value = m.id;
        opt.textContent = m.label || m.id;
        if (m.id === data.defaultModel) {
          opt.selected = true;
        }
        modelSelect.appendChild(opt);
      }
    }

    if (data.source === 'api') {
      modelSourceBadge.textContent = 'API 실시간 동기화';
      modelSourceBadge.classList.add('live');
    } else {
      modelSourceBadge.textContent = '최신 기본 목록';
    }
  } catch {
    modelSourceBadge.textContent = '오프라인 목록';
  }
}

function formatMeta(model, latencyMs, usage, mode) {
  const sec = (latencyMs / 1000).toFixed(2);
  const tokens = usage?.totalTokenCount ? ` · ${usage.totalTokenCount} tokens` : '';
  const modeLabel = mode === 'verified' ? ' · 검증됨' : '';
  return `${model} · ${sec}s${tokens}${modeLabel}`;
}

function adjustTextareaHeight() {
  promptInput.style.height = 'auto';
  promptInput.style.height = `${Math.min(promptInput.scrollHeight, 160)}px`;
}

async function handleSubmit(e) {
  e.preventDefault();
  if (activeController) return;

  const prompt = promptInput.value.trim();
  if (!prompt) return;

  activeController = new AbortController();
  sendBtn.disabled = true;
  stopBtn.hidden = false;

  appendChatStripe(false, prompt);
  promptInput.value = '';
  adjustTextareaHeight();

  const { messageDiv, metaDiv, stageDiv } = appendChatStripe(true, '');
  loader(messageDiv);

  let streamedText = '';

  try {
    const response = await fetch(`${API_URL}/api/chat/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: activeController.signal,
      body: JSON.stringify({
        prompt,
        history: conversationHistory,
        model: modelSelect.value,
        preset: presetSelect.value,
        mode: modeSelect.value,
        evolveRules,
      }),
    });

    if (!response.ok || !response.body) {
      clearInterval(loadInterval);
      messageDiv.textContent = '';
      const errData = await response.json().catch(() => ({}));
      throw new Error(errData.error || 'Google Gemini 응답을 가져오는 데 실패했습니다.');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let finalMeta = '';
    let startedStreaming = false;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        if (!line.startsWith('data: ')) continue;
        const payload = JSON.parse(line.slice(6));

        if (payload.type === 'stage') {
          stageDiv.textContent = payload.message;
        } else if (payload.type === 'chunk') {
          if (!startedStreaming) {
            clearInterval(loadInterval);
            messageDiv.textContent = '';
            startedStreaming = true;
          }
          streamedText += payload.text;
          messageDiv.textContent = streamedText;
          chatContainer.scrollTop = chatContainer.scrollHeight;
        } else if (payload.type === 'done') {
          clearInterval(loadInterval);
          stageDiv.textContent = '';
          finalMeta = formatMeta(payload.model, payload.latencyMs, payload.usage, payload.mode);
          metaDiv.textContent = finalMeta;
        } else if (payload.type === 'error') {
          throw new Error(payload.error);
        }
      }
    }

    clearInterval(loadInterval);
    stageDiv.textContent = '';
    const finalText = streamedText.trim() || '(빈 응답)';
    renderFormattedText(messageDiv, finalText);
    conversationHistory.push({ role: 'user', text: prompt });
    conversationHistory.push({ role: 'model', text: finalText, meta: finalMeta });
    saveHistory();
  } catch (error) {
    clearInterval(loadInterval);
    stageDiv.textContent = '';
    if (error.name === 'AbortError') {
      const partial = streamedText.trim();
      if (partial) {
        renderFormattedText(messageDiv, partial);
        metaDiv.textContent = '사용자에 의해 중지됨';
      } else {
        messageDiv.textContent = '응답 생성이 중지되었습니다.';
      }
    } else {
      messageDiv.classList.add('error');
      messageDiv.textContent = `오류: ${error.message}`;
    }
  } finally {
    activeController = null;
    sendBtn.disabled = false;
    stopBtn.hidden = true;
    promptInput.focus();
  }
}

evolveBtn.addEventListener('click', () => {
  evolvePanel.hidden = !evolvePanel.hidden;
  if (!evolvePanel.hidden) {
    evolveInput.focus();
  }
});

function addEvolveRule() {
  const val = evolveInput.value.trim();
  if (!val) return;
  evolveRules.push(val);
  evolveInput.value = '';
  saveEvolveRules();
  renderEvolveRules();
}

evolveAddBtn.addEventListener('click', addEvolveRule);
evolveInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.isComposing) {
    e.preventDefault();
    addEvolveRule();
  }
});

exportBtn.addEventListener('click', () => {
  if (conversationHistory.length === 0) return;
  const md = conversationHistory
    .map((item) => `### ${item.role === 'model' ? 'Google Gemini' : 'User'}\n\n${item.text}\n`)
    .join('\n---\n\n');
  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `gemini-chat-${new Date().toISOString().slice(0, 10)}.md`;
  a.click();
  URL.revokeObjectURL(url);
});

stopBtn.addEventListener('click', () => {
  if (activeController) {
    activeController.abort();
  }
});

clearBtn.addEventListener('click', () => {
  conversationHistory = [];
  localStorage.removeItem(STORAGE_KEY);
  chatContainer.innerHTML = '';
  if (welcomeBanner) {
    welcomeBanner.style.display = '';
    chatContainer.appendChild(welcomeBanner);
  }
  promptInput.focus();
});

promptInput.addEventListener('input', adjustTextareaHeight);
form.addEventListener('submit', handleSubmit);
promptInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    handleSubmit(e);
  }
});

restoreHistory();
restoreEvolveRules();
loadModels();
