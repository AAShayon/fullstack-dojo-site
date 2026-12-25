// The teacher chat. It stays open while the learner moves between pages.
import { $, el } from './dom.js';
import { renderMarkdown } from './markdown.js';

const STORE = 'dojo-chat';
const KEEP = 40;
/** Below this width the chat covers the page, so it opens only when asked. */
const BESIDE_PAGE = matchMedia('(min-width: 1280px)');
const PROMPTS = {
  lesson: ['Ekta choto hint dao', 'Shesh test-er error ta bujhao', 'Flutter-er shathe tulona kore bujhao', 'Ei lesson theke ekta proshno koro'],
  other: ['Ajke ki korbo?', 'Ami kothay durbol?', 'Amar oral test nao'],
};

let messages = JSON.parse(localStorage.getItem(STORE) ?? '[]');
let streaming = null; // AbortController while an answer is arriving
let context = { lesson: null, beforeAsk: async () => {} };

function store() {
  messages = messages.slice(-KEEP);
  localStorage.setItem(STORE, JSON.stringify(messages));
}

/** Tells the chat which lesson is on screen. beforeAsk saves unsaved code first. */
export function setChatContext(next) {
  context = next;
  renderContext();
}

function renderContext() {
  if (!$('#chat')) return;
  $('#chat-context').textContent = context.lesson ? `Dekhche: ${context.lesson.title}` : 'Dekhche: tomar progress';
  $('#chat-prompts').replaceChildren(...PROMPTS[context.lesson ? 'lesson' : 'other'].map((text) =>
    el('button', { type: 'button', disabled: Boolean(streaming), onclick: () => ask(text) }, text)));
}

const bubble = ({ role, content }) =>
  (role === 'user' ? el('p', { class: 'mine' }, content) : el('div', { class: 'prose', html: renderMarkdown(content) }));

function renderLog() {
  $('#chat-log').replaceChildren(...(messages.length > 0
    ? messages.map(bubble)
    : [el('p', { class: 'muted' }, 'Ami tomar teacher. Hint, error bujhano, oral test, ba ajke ki porbe, ja lage jiggesh koro.')]));
  $('#chat-log').scrollTop = $('#chat-log').scrollHeight;
}

/** Yields one event per line of the response. */
async function* readLines(body) {
  let buffer = '';
  const reader = body.pipeThrough(new TextDecoderStream()).getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    buffer += value;
    const lines = buffer.split('\n');
    buffer = lines.pop();
    for (const line of lines) yield JSON.parse(line);
  }
}

async function request(signal, onEvent) {
  const res = await fetch('/api/chat', {
    method: 'POST', signal, headers: { 'x-dojo': '1' }, body: JSON.stringify({ messages, lessonId: context.lesson?.id }),
  });
  if (!res.ok) throw new Error((await res.json()).error);
  for await (const event of readLines(res.body)) {
    if (event.error) throw new Error(event.error);
    onEvent(event);
  }
}

function setBusy(busy) {
  $('#chat-send').textContent = busy ? 'Thamao' : 'Pathao';
  $('#chat-log').setAttribute('aria-busy', String(busy));
  $('#chat-prompts').querySelectorAll('button').forEach((button) => { button.disabled = busy; });
}

export async function ask(text) {
  openChat();
  if (streaming || !text.trim()) return;
  const controller = new AbortController();
  streaming = controller;
  setBusy(true);
  const started = Date.now();
  const clock = setInterval(() => { $('#chat-status').textContent = `Bhabche... ${Math.round((Date.now() - started) / 1000)}s`; }, 1000);
  $('#chat-status').textContent = 'Bhabche...';
  messages.push({ role: 'user', content: text });
  renderLog();

  const answer = { role: 'assistant', content: '' };
  const log = $('#chat-log');
  const node = el('div', { class: 'prose' });
  log.append(node);
  let status = '';
  try {
    await context.beforeAsk();
    await request(controller.signal, (event) => {
      if (event.truncated) answer.content += '\n\n*(Uttor beshi lomba, tai kete geche.)*';
      if (event.model) status = `Model: ${event.model}`;
      if (!event.text) return;
      clearInterval(clock);
      answer.content += event.text;
      $('#chat-status').textContent = 'Likhche...';
      const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
      node.innerHTML = renderMarkdown(answer.content);
      if (atBottom) log.scrollTop = log.scrollHeight;
    });
  } catch (error) {
    status = controller.signal.aborted ? 'Thamano hoyeche' : error.message;
  } finally {
    clearInterval(clock);
    streaming = null;
    if (answer.content) messages.push(answer);
    else {
      // Nothing came back, so the question returns to the box and can be sent again.
      messages.pop();
      if (!$('#chat-input').value) $('#chat-input').value = text;
    }
    store();
    renderLog();
    setBusy(false);
    $('#chat-status').textContent = status;
  }
}

function submit(event) {
  event?.preventDefault();
  if (streaming) return streaming.abort();
  const input = $('#chat-input');
  const text = input.value;
  input.value = '';
  ask(text);
}

function clear() {
  streaming?.abort();
  messages = [];
  store();
  renderLog();
  $('#chat-status').textContent = '';
}

function setOpen(open) {
  document.body.classList.toggle('chat-open', open);
  if (open && $('#chat-log')) $('#chat-log').scrollTop = $('#chat-log').scrollHeight;
  $('#chat-toggle')?.setAttribute('aria-expanded', String(open));
}

function closeChat() {
  setOpen(false);
  localStorage.removeItem(`${STORE}-open`);
  $('#chat-toggle').focus();
}

/** For a page change: a chat that covers the page gets out of the way. */
export function hideChat() {
  if (!BESIDE_PAGE.matches) setOpen(false);
}

export function toggleChat() {
  if (document.body.classList.contains('chat-open')) return closeChat();
  openChat();
  $('#chat-input').focus();
}

export function openChat() {
  setOpen(true);
  localStorage.setItem(`${STORE}-open`, '1');
}

export function mountChat() {
  document.body.append(
    el('aside', { id: 'chat', 'aria-label': 'Teacher chat', onkeydown: (event) => { if (event.key === 'Escape') closeChat(); } },
      el('header', {},
        el('div', {}, el('strong', {}, 'Teacher'), el('span', { id: 'chat-context' })),
        el('button', { type: 'button', onclick: clear }, 'Notun chat'),
        el('button', { type: 'button', onclick: closeChat }, 'Bondho')),
      el('div', { id: 'chat-log', role: 'log', tabindex: '0', 'aria-label': 'Kotha' }),
      el('div', { id: 'chat-prompts' }),
      el('form', { onsubmit: submit },
        el('textarea', {
          id: 'chat-input', rows: '2', 'aria-label': 'Proshno', placeholder: 'Proshno lekho',
          onkeydown: (event) => { if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) submit(event); },
        }),
        el('button', { id: 'chat-send', class: 'primary' }, 'Pathao')),
      el('p', { id: 'chat-status', role: 'status' }),
      el('p', { class: 'fine' }, 'Lekha ar khola lesson-er code FreeLLMAPI hoye baire-r model-e jay. Password, key ba office-er code dio na. Model bhul bolte pare.')),
  );
  if (localStorage.getItem(`${STORE}-open`) && BESIDE_PAGE.matches) openChat();
  renderContext();
  renderLog();
}
