const TOTAL_Q = 8;

const state = {
  resume: '',
  messages: [],
  questionCount: 0,
  done: false,
};

// Elements
const resumeInput  = document.getElementById('resume-input');
const startBtn     = document.getElementById('start-btn');
const fileInput    = document.getElementById('file-input');
const fileStatus   = document.getElementById('file-status');
const uploadScreen = document.getElementById('upload-screen');
const chatScreen   = document.getElementById('chat-screen');
const messagesEl   = document.getElementById('messages');
const userInput    = document.getElementById('user-input');
const sendBtn      = document.getElementById('send-btn');
const qDots        = document.getElementById('q-dots');
const restartBtn   = document.getElementById('restart-btn');
const micBtn       = document.getElementById('mic-btn');

// ── Helpers ──────────────────────────────────────────────

function updateStartBtn() {
  startBtn.disabled = resumeInput.value.trim().length < 50;
}

function updateDots() {
  qDots.innerHTML = '';
  for (let i = 0; i < TOTAL_Q; i++) {
    const d = document.createElement('div');
    d.className = 'q-dot'
      + (i < state.questionCount ? ' done' : i === state.questionCount ? ' active' : '');
    qDots.appendChild(d);
  }
}

function addMessage(role, text) {
  const isFeedback = role === 'assistant'
    && (text.includes('📊') || text.toLowerCase().includes('feedback:') || text.includes('🎯'));

  const wrap = document.createElement('div');
  wrap.className = `msg ${role === 'user' ? 'user' : isFeedback ? 'feedback' : 'bot'}`;

  if (role !== 'user') {
    const av = document.createElement('div');
    av.className = 'msg-avatar';
    av.textContent = isFeedback ? '✨' : '🤖';
    wrap.appendChild(av);
  }

  const bubble = document.createElement('div');
  bubble.className = 'msg-bubble';
  bubble.textContent = text;   // textContent only — no XSS
  wrap.appendChild(bubble);

  if (role === 'user') {
    const av = document.createElement('div');
    av.className = 'msg-avatar';
    av.textContent = '🙂';
    wrap.appendChild(av);
  }

  messagesEl.appendChild(wrap);
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

function showTyping() {
  const wrap = document.createElement('div');
  wrap.className = 'msg bot';
  wrap.id = 'typing-wrap';
  const av = document.createElement('div');
  av.className = 'msg-avatar';
  av.textContent = '🤖';
  wrap.appendChild(av);
  const ind = document.createElement('div');
  ind.className = 'typing-indicator';
  for (let i = 0; i < 3; i++) {
    const d = document.createElement('div');
    d.className = 'typing-dot';
    ind.appendChild(d);
  }
  wrap.appendChild(ind);
  messagesEl.appendChild(wrap);
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

function removeTyping() {
  document.getElementById('typing-wrap')?.remove();
}

// ── API call to local server ──────────────────────────────

async function askCoach() {
  const res = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages: state.messages, resumeText: state.resume }),
  });
  if (!res.ok) throw new Error(`Server error ${res.status}`);
  const data = await res.json();
  return data.reply;
}

// ── Start interview ───────────────────────────────────────

startBtn.addEventListener('click', async () => {
  state.resume = resumeInput.value.trim().slice(0, 20000);
  state.messages = [];
  state.questionCount = 0;
  state.done = false;

  uploadScreen.classList.add('hidden');
  chatScreen.classList.remove('hidden');
  updateDots();
  userInput.disabled = true;
  sendBtn.disabled = true;
  showTyping();

  try {
    const reply = await askCoach();
    removeTyping();
    state.messages.push({ role: 'assistant', content: reply });
    state.questionCount = 1;
    updateDots();
    addMessage('assistant', reply);
    userInput.disabled = false;
    sendBtn.disabled = false;
    userInput.focus();
  } catch (e) {
    removeTyping();
    addMessage('assistant', '⚠️ Could not connect to the server. Make sure it\'s running on localhost:3000.');
  }
});

// ── Send user message ─────────────────────────────────────

async function sendMessage() {
  if (state.done) return;
  const text = userInput.value.trim();
  if (!text) return;

  userInput.value = '';
  userInput.style.height = '44px';
  addMessage('user', text);
  state.messages.push({ role: 'user', content: text });

  userInput.disabled = true;
  sendBtn.disabled = true;
  showTyping();

  try {
    const reply = await askCoach();
    removeTyping();
    state.messages.push({ role: 'assistant', content: reply });
    addMessage('assistant', reply);

    const isSummary = reply.includes('🎯') || reply.toLowerCase().includes('final summary');
    if (isSummary) {
      state.done = true;
      userInput.disabled = true;
      userInput.placeholder = 'Interview complete — hit "Start over" to go again.';
    } else {
      state.questionCount = Math.min(state.questionCount + 1, TOTAL_Q);
      updateDots();
      userInput.disabled = false;
      sendBtn.disabled = false;
      userInput.focus();
    }
  } catch (e) {
    removeTyping();
    addMessage('assistant', '⚠️ Something went wrong. Please try again.');
    userInput.disabled = false;
    sendBtn.disabled = false;
  }
}

sendBtn.addEventListener('click', sendMessage);
userInput.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); }
});
userInput.addEventListener('input', function () {
  this.style.height = '44px';
  this.style.height = Math.min(this.scrollHeight, 120) + 'px';
});

// ── File upload ───────────────────────────────────────────

fileInput.addEventListener('change', async e => {
  const file = e.target.files[0];
  if (!file) return;
  if (file.size > 500_000) { fileStatus.textContent = 'File too large (max 500 KB)'; return; }

  if (file.type === 'application/pdf' || file.name.endsWith('.pdf')) {
    fileStatus.textContent = 'Reading PDF…';
    try {
      const pdfjsLib = await import('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.4.168/pdf.min.mjs');
      pdfjsLib.GlobalWorkerOptions.workerSrc =
        'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.4.168/pdf.worker.min.mjs';
      const arrayBuffer = await file.arrayBuffer();
      const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
      let text = '';
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const content = await page.getTextContent();
        text += content.items.map(item => item.str).join(' ') + '\n';
      }
      resumeInput.value = text.slice(0, 20000);
      fileStatus.textContent = `Loaded: ${file.name}`;
      updateStartBtn();
    } catch (err) {
      fileStatus.textContent = '⚠️ Could not read PDF. Try a text-based PDF or paste your resume.';
    }
  } else {
    const reader = new FileReader();
    reader.onload = ev => {
      resumeInput.value = ev.target.result.slice(0, 20000);
      fileStatus.textContent = `Loaded: ${file.name}`;
      updateStartBtn();
    };
    reader.readAsText(file);
  }
});

// ── Speech to text ────────────────────────────────────────

const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

if (!SpeechRecognition) {
  micBtn.style.display = 'none'; // hide mic if browser doesn't support it
} else {
  const recognition = new SpeechRecognition();
  recognition.lang = 'en-US';
  recognition.interimResults = true;
  recognition.continuous = false;

  let isListening = false;
  let savedText = '';

  recognition.onstart = () => {
    isListening = true;
    micBtn.textContent = '🔴';
    micBtn.title = 'Tap to stop';
    micBtn.classList.add('mic-active');
    savedText = userInput.value;
  };

  recognition.onresult = e => {
    const transcript = Array.from(e.results).map(r => r[0].transcript).join('');
    userInput.value = savedText + (savedText ? ' ' : '') + transcript;
    userInput.style.height = '44px';
    userInput.style.height = Math.min(userInput.scrollHeight, 120) + 'px';
  };

  recognition.onend = () => {
    isListening = false;
    micBtn.textContent = '🎤';
    micBtn.title = 'Speak your answer';
    micBtn.classList.remove('mic-active');
  };

  recognition.onerror = e => {
    isListening = false;
    micBtn.textContent = '🎤';
    micBtn.classList.remove('mic-active');
    if (e.error === 'not-allowed') {
      alert('Microphone access was denied. Please allow it in your browser settings.');
    }
  };

  micBtn.addEventListener('click', () => {
    if (isListening) {
      recognition.stop();
    } else {
      recognition.start();
    }
  });
}

// ── Restart ───────────────────────────────────────────────

restartBtn.addEventListener('click', () => {
  chatScreen.classList.add('hidden');
  uploadScreen.classList.remove('hidden');
  resumeInput.value = '';
  fileStatus.textContent = '';
  messagesEl.innerHTML = '';
  userInput.placeholder = 'Type your answer…';
  userInput.disabled = false;
  sendBtn.disabled = false;
  updateStartBtn();
});

resumeInput.addEventListener('input', updateStartBtn);
