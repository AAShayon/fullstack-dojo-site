import { api, ONLINE } from './backend.js';
import { belt, byTrack, countPassed, STATE_LABEL, stateOf } from './belt.js';
import { ask, hideChat, mountChat, setChatContext, toggleChat } from './chat.js';
import { $, el, icon } from './dom.js';
import { renderMarkdown } from './markdown.js';
import { GUIDES, guidesPage, lessonsPage, todayPage } from './pages.js';
import { showTeacher } from './teacher.js';

const HOME = 'today';
const PLACES = [['today', 'Ajke'], ['lessons', 'Lesson'], ['teacher', 'Test', 'test'], ['guides', 'Guide']];
let lessons = [];
let due = ''; // What is left of today's test and AWS topic
let current = null; // { lesson, tab, drafts: Map<name, text>, hints }

const pageId = () => location.hash.slice(2) || HOME;

// --- Menu: a sidebar, a narrow rail or a bottom bar, by screen width ---
function placeOf(id) {
  if (id.startsWith('lessons') || lessons.some((l) => l.id === id)) return 'lessons';
  return Object.hasOwn(GUIDES, id) ? 'guides' : id;
}

function renderNav() {
  const id = pageId();
  const place = placeOf(id);
  const openTrack = (lessons.find((l) => l.id === id) ?? lessons.find((l) => !l.progress.passedAt))?.track;
  const opened = new Set([...document.querySelectorAll('.tree details[open]')].map((node) => node.dataset.track));
  const scroll = $('.tree')?.scrollTop ?? 0;

  $('#nav').replaceChildren(
    el('a', { href: `#/${HOME}`, class: 'brand' }, 'Fullstack Dojo', belt(lessons, 'Shob lesson')),
    el('ul', { class: 'places' },
      ...PLACES.map(([href, title, name = href]) => el('li', {},
        el('a', { href: `#/${href}`, 'aria-current': place === href ? (id === href ? 'page' : 'true') : null },
          icon(name), el('span', {}, title),
          href === HOME && due ? el('span', { class: 'due' }, due) : null))),
      ONLINE ? null : el('li', {}, el('button', {
        id: 'chat-toggle', type: 'button', 'aria-expanded': String(document.body.classList.contains('chat-open')), onclick: toggleChat,
      }, icon('teacher'), el('span', {}, 'Teacher')))),
    el('div', { class: 'tree' }, ...byTrack(lessons).map(({ track, items }) =>
      el('details', { 'data-track': track, open: track === openTrack || opened.has(track) },
        el('summary', {}, el('span', {}, track), el('span', { class: 'count' }, `${countPassed(items)}/${items.length}`)),
        el('ul', {}, ...items.map((l) => el('li', {},
          el('a', { href: `#/${l.id}`, 'aria-current': id === l.id ? 'page' : null },
            el('i', { class: `seg ${stateOf(l)}`, role: 'img', 'aria-label': STATE_LABEL[stateOf(l)] }), l.title))))))));
  $('.tree').scrollTop = scroll;
  $('.tree [aria-current]')?.scrollIntoView({ block: 'nearest' });
}

async function refreshDue(state) {
  const { report, test } = state ?? await api('/teacher');
  const left = [!report.testedToday && test.length > 0 && 'test', report.aws && !report.aws.done && 'AWS'].filter(Boolean);
  due = left.join(' + ');
  renderNav();
}

// --- Documents ---
/** Narrow screens show each table row as a block, so cells need their column name. */
function labelCells(article) {
  for (const table of article.querySelectorAll('table')) {
    const names = [...table.querySelectorAll('th')].map((th) => th.textContent);
    for (const row of table.tBodies[0].rows) [...row.cells].forEach((cell, i) => { cell.dataset.label = names[i]; });
  }
}

/** Page links cannot use the hash, because it holds the route. */
function contents(article) {
  const headings = [...article.querySelectorAll('h2')];
  if (headings.length < 5) return null;
  const list = el('ul', {}, ...headings.map((heading) => el('li', {}, el('button', {
    type: 'button',
    onclick: () => { heading.tabIndex = -1; heading.focus({ preventScroll: true }); heading.scrollIntoView(); },
  }, heading.textContent))));
  return el('details', { class: 'contents', open: matchMedia('(min-width: 1100px)').matches }, el('summary', {}, 'Ei page-e'), list);
}

async function showDoc(id) {
  const { markdown } = await api(`/docs/${id}`);
  const article = el('article', { class: 'prose', html: renderMarkdown(markdown) });
  labelCells(article);
  if (id === 'capstone' && !ONLINE) article.append(contractForm());
  $('#main').replaceChildren(el('div', { class: 'page doc' }, contents(article), article));
}

function contractForm() {
  const output = el('div', { 'aria-live': 'polite' });
  const input = el('input', { name: 'url', value: 'http://localhost:4611', 'aria-label': 'API URL', required: true });
  const button = el('button', { class: 'primary' }, 'Contract test');
  const submit = async (event) => {
    event.preventDefault();
    button.disabled = true;
    output.replaceChildren(el('p', {}, 'Test cholche...'));
    try {
      const { results } = await api('/contract', { method: 'POST', body: { url: input.value } });
      output.replaceChildren(checkList(results));
    } catch (error) {
      output.replaceChildren(el('p', { class: 'error' }, error.message));
    } finally {
      button.disabled = false;
    }
  };
  return el('section', {}, el('h2', {}, 'Tomar API test koro'), el('form', { class: 'row', onsubmit: submit }, input, button), output);
}

const checkList = (checks) => el('ul', { class: 'checks' }, ...checks.map(({ name, passed, error }) =>
  el('li', { class: passed ? 'pass' : 'fail' }, name, error ? el('code', {}, error) : null)));

// --- Lesson ---
/** Narrow screens show the text or the code, not both. */
function showPane(name) {
  $('.lesson').dataset.pane = name;
  document.querySelectorAll('.switch button').forEach((button) => button.setAttribute('aria-pressed', String(button.value === name)));
}

function neighbours(id) {
  const at = lessons.findIndex((l) => l.id === id);
  const link = (lesson, label) => (lesson ? el('a', { href: `#/${lesson.id}` }, el('span', {}, label), lesson.title) : null);
  return el('nav', { class: 'neighbours', 'aria-label': 'Onno lesson' }, link(lessons[at - 1], 'Ager'), link(lessons[at + 1], 'Porer'));
}

async function showLesson(id) {
  const lesson = await api(`/lessons/${id}`);
  current = { lesson, tab: lesson.files[0].name, drafts: new Map(), hints: 0 };
  const track = byTrack(lessons).findIndex((group) => group.track === lesson.track);
  const text = el('div', { html: renderMarkdown(lesson.markdown) });
  labelCells(text);
  const pane = (value, label) => el('button', { type: 'button', value, onclick: () => { showPane(value); scrollTo(0, 0); $('#main').scrollTop = 0; } }, label);
  $('#main').replaceChildren(el('div', { class: 'lesson' },
    el('div', { class: 'switch' }, pane('read', 'Poro'), pane('code', 'Code')),
    el('article', { class: 'prose' },
      el('p', { class: 'meta' }, `Lesson ${Number(id.slice(0, 2))}, pray ${lesson.minutes} minute. `,
        el('a', { href: `#/lessons/${track + 1}` }, lesson.track)),
      text,
      el('section', { id: 'hints' }),
      neighbours(id)),
    el('section', { class: 'work', 'aria-label': 'Code' },
      el('div', { id: 'tabs', role: 'tablist' }),
      el('textarea', {
        id: 'editor', spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', wrap: 'off',
        'aria-label': 'Code editor', readonly: ONLINE, oninput: onEdit, onkeydown: ONLINE ? () => {} : onKey,
      }),
      ONLINE ? markActions(lesson) : el('div', { class: 'row actions' },
        el('button', { id: 'run', class: 'primary', onclick: runTests }, 'Test chalao'),
        el('button', { onclick: () => ask('Ami atke gechi. Amar code ar shesh test dekhe ekta choto hint dao.') }, 'Teacher-er hint'),
        el('button', { onclick: resetLesson }, 'Reset'),
        el('span', { id: 'saved', role: 'status' })),
      el('div', { id: 'result', 'aria-live': 'polite' },
        el('p', { class: 'muted' }, ONLINE
          ? `Eta shuru-r code. Laptop-e ${lesson.folder}/ khule lekho, tarpor ./dojo check ${Number(id.slice(0, 2))} chalao.`
          : `Editor-e ba VS Code-e ${lesson.folder}/ kholo. Ctrl/Cmd + Enter dile test chole.`),
        lesson.cloud ? el('p', { class: 'muted' }, 'Ei test tomar machine-er floci-te chole. floci bondho thakle nijei chalu hoy, tai prothom bar ektu deri.') : null,
        lesson.note ? el('p', { class: 'note' }, lesson.note) : null),
      lesson.try ? tryForm(lesson) : null)));
  setChatContext({ lesson, beforeAsk: () => save() });
  showPane('read');
  renderTabs();
  renderHints();
}

/** The online version cannot run code, so the learner marks what passed on the laptop. */
function markActions(lesson) {
  const passed = Boolean(lesson.progress.passedAt);
  const mark = async () => {
    const { progress } = await api(`/lessons/${lesson.id}/mark`, { method: 'POST', body: { passed: !passed } });
    lesson.progress = progress;
    lessons.find((l) => l.id === lesson.id).progress = progress;
    $('.actions').replaceWith(markActions(lesson));
    $('.actions button').focus();
    await refreshDue();
  };
  return el('div', { class: 'row actions' },
    el('button', { class: passed ? '' : 'primary', onclick: () => mark().catch(showError) }, passed ? 'Pass mark shorao' : 'Laptop-e pass korechi'));
}

/** Runs the learner's code against the real model. It never affects pass or fail. */
function tryForm(lesson) {
  const output = el('div', { 'aria-live': 'polite' });
  const input = el('input', { name: 'input', value: lesson.try, 'aria-label': 'Asol model-er input', required: true });
  const button = el('button', {}, 'Asol model-e chalao');
  const submit = async (event) => {
    event.preventDefault();
    button.disabled = true;
    output.replaceChildren(el('p', { class: 'muted' }, 'Cholche, ektu shomoy lagte pare...'));
    try {
      await save();
      const result = await api(`/lessons/${lesson.id}/try`, { method: 'POST', body: { input: input.value } });
      output.replaceChildren(el('pre', {}, result.output));
    } catch (error) {
      output.replaceChildren(el('p', { class: 'error' }, error.message));
    } finally {
      button.disabled = false;
    }
  };
  return el('details', { class: 'try' },
    el('summary', {}, 'Tomar code asol model diye chalao'),
    el('p', { class: 'muted' }, 'Test pass korar por koro. Model protibar alada uttor dite pare.'),
    el('form', { class: 'row', onsubmit: submit }, input, button), output);
}

const SOLUTION = 'solution: ';
const isSolution = () => current.tab.startsWith(SOLUTION);

function tabText() {
  const { lesson, tab, drafts } = current;
  if (isSolution()) return lesson.solution.find((f) => SOLUTION + f.name === tab).content;
  return drafts.get(tab) ?? lesson.files.find((f) => f.name === tab).content;
}

function renderTabs() {
  const { lesson, tab } = current;
  const names = [...lesson.files.map((f) => f.name), ...(lesson.solution ?? []).map((f) => SOLUTION + f.name)];
  $('#tabs').replaceChildren(...names.map((name) => el('button', {
    role: 'tab', 'aria-selected': String(name === tab), onclick: () => { current.tab = name; renderTabs(); },
  }, name)));
  const editor = $('#editor');
  editor.value = tabText();
  editor.readOnly = ONLINE || isSolution();
  editor.scrollTop = 0;
}

function renderHints() {
  const { lesson, hints } = current;
  const left = lesson.attemptsToUnlock - lesson.progress.attempts;
  $('#hints').replaceChildren(
    el('h2', {}, 'Atke gele'),
    el('ol', {}, ...lesson.hints.slice(0, hints).map((hint) => el('li', { html: renderMarkdown(hint) }))),
    hints < lesson.hints.length
      ? el('button', { onclick: () => { current.hints += 1; renderHints(); } }, `Hint ${hints + 1}/${lesson.hints.length}`) : null,
    el('p', { class: 'muted' }, ONLINE ? 'Solution laptop-er dashboard-e khole.' : lesson.solution
      ? 'Solution khola: editor-er tab-e dekho, tomar code-er shathe milao.'
      : `Solution khulbe pass korle, ba aro ${left} bar test chalanor por.`),
  );
}

function onEdit() {
  current.drafts.set(current.tab, $('#editor').value);
  $('#saved').textContent = 'Save hoy ni';
}

function onKey(event) {
  const command = event.metaKey || event.ctrlKey;
  if (command && event.key === 'Enter') { event.preventDefault(); runTests(); }
  else if (command && event.key === 's') { event.preventDefault(); save().catch(showError); }
  else if (event.key === 'Tab' && !event.shiftKey && !isSolution()) {
    event.preventDefault();
    const { selectionStart, selectionEnd } = event.target;
    event.target.setRangeText('  ', selectionStart, selectionEnd, 'end');
    onEdit();
  }
}

async function save(view = current) {
  for (const [name, content] of [...view.drafts]) {
    await api(`/lessons/${view.lesson.id}/file`, { method: 'PUT', body: { name, content } });
    view.lesson.files.find((f) => f.name === name).content = content;
    if (view.drafts.get(name) === content) view.drafts.delete(name);
  }
  if (view === current && $('#saved')) $('#saved').textContent = 'Save hoyeche';
}

function showError(error) {
  $('#result')?.replaceChildren(el('p', { class: 'error' }, error.message));
}

/** Test runners print one ✔ or ✖ line per test before the failure details. */
function parseOutput(output) {
  const [summary] = output.split('✖ failing tests:');
  return [...summary.matchAll(/^\s*(✔|✖|✘) (.+?)(?: \([\d.]+ms\))?$/gm)].map(([, mark, name]) => ({ name, passed: mark === '✔' }));
}

async function runTests() {
  const view = current;
  const button = $('#run');
  if (button.disabled) return;
  button.disabled = true;
  button.textContent = 'Cholche...';
  $('#result').replaceChildren(el('p', { class: 'muted' },
    view.lesson.cloud ? 'Test cholche. floci bondho thakle chalu hote adha minute lagte pare.' : 'Test cholche...'));
  try {
    await save(view);
    const { passed, output, lesson } = await api(`/lessons/${view.lesson.id}/check`, { method: 'POST' });
    lessons.find((l) => l.id === lesson.id).progress = lesson.progress;
    renderNav();
    if (passed) refreshDue().catch(showError);
    if (view !== current) return;
    // Text typed while the tests ran stays in drafts.
    view.lesson = lesson;
    const checks = parseOutput(output);
    const next = lessons[lessons.findIndex((l) => l.id === lesson.id) + 1];
    $('#result').replaceChildren(
      el('h2', { class: passed ? 'pass' : 'fail' }, passed ? 'Pass!' : `${checks.filter((c) => c.passed).length}/${checks.length} test pass`),
      checkList(checks),
      passed && next ? el('p', {}, el('a', { class: 'button', href: `#/${next.id}` }, `Porer: ${next.title}`)) : '',
      el('details', { open: !passed && checks.length === 0 }, el('summary', {}, 'Puro output'), el('pre', {}, output)),
    );
    const { selectionStart, selectionEnd, scrollTop } = $('#editor');
    renderTabs();
    Object.assign($('#editor'), { selectionStart, selectionEnd, scrollTop });
    renderHints();
    if ($('.switch').offsetParent) $('#result').scrollIntoView({ block: 'nearest' });
  } catch (error) {
    if (view === current) showError(error);
  } finally {
    button.disabled = false;
    button.textContent = 'Test chalao';
  }
}

async function resetLesson() {
  if (!confirm('Starter code-e ferot jabe? Tomar ekhonkar code .data/backups-e thakbe.')) return;
  try {
    await save();
    current.lesson = await api(`/lessons/${current.lesson.id}/reset`, { method: 'POST' });
    current.tab = current.lesson.files[0].name;
    renderTabs();
    $('#saved').textContent = 'Reset hoyeche';
  } catch (error) {
    showError(error);
  }
}

// Picks up edits made in VS Code, unless there is unsaved text here.
async function refreshFiles() {
  if (ONLINE) return;
  const view = current;
  if (!view || view.drafts.size > 0) return;
  const { files } = await api(`/lessons/${view.lesson.id}`);
  if (view !== current || view.drafts.size > 0) return;
  view.lesson.files = files;
  if (!isSolution() && $('#editor').value !== tabText()) renderTabs();
}

async function show(id) {
  if (id === HOME) return $('#main').replaceChildren(await todayPage(lessons));
  if (id === 'guides') return $('#main').replaceChildren(guidesPage());
  if (id === 'teacher') return showTeacher((report) => refreshDue({ report, test: [] }));
  if (Object.hasOwn(GUIDES, id)) return showDoc(id);
  const list = /^lessons(?:\/(\d+))?$/.exec(id);
  if (!list) return showLesson(id);
  $('#main').replaceChildren(lessonsPage(lessons));
}

async function route() {
  const id = pageId();
  try {
    if (current?.drafts.size) await save();
    current = null;
    setChatContext({ lesson: null, beforeAsk: async () => {} });
    await show(id);
  } catch (error) {
    $('#main').replaceChildren(el('div', { class: 'page' },
      el('h1', {}, 'Page khola gelo na'), el('p', { class: 'error' }, error.message), el('button', { class: 'primary', onclick: route }, 'Abar cheshta koro')));
  }
  renderNav();
  const heading = $('#main h1')?.textContent;
  document.title = heading ? `${heading} | Fullstack Dojo` : 'Fullstack Dojo';
  $('#main').scrollTop = 0;
  window.scrollTo(0, 0);
  const [, track] = id.split('/');
  if (track) $(`#track-${Number(track)}`)?.scrollIntoView();
}

async function changePage() {
  hideChat();
  await route();
  $('#main').focus({ preventScroll: true });
}

addEventListener('hashchange', changePage);
addEventListener('focus', () => refreshFiles().catch(() => {}));
addEventListener('beforeunload', (event) => { if (current?.drafts.size) event.preventDefault(); });

try {
  if (!ONLINE) mountChat();
  lessons = await api('/lessons');
  await route();
  await refreshDue();
} catch (error) {
  $('#main').replaceChildren(el('p', { class: 'page error' }, ONLINE
    ? `Lesson load hoy ni. Internet dekhe page reload dao. (${error.message})`
    : `Server paoa jay ni. Terminal-e ./dojo start dao. (${error.message})`));
}
