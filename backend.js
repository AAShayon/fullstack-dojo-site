// The online version: lessons come from data.json, progress stays in this browser.
import { buildReport, findMistakes, gradeTest, pickTest, shuffle, today, withDay } from './study-rules.js';

export const ONLINE = true;
const STORE = 'dojo-online';

let loading = null;
/** A failed load is not kept, so "Abar cheshta koro" can work. */
const loadData = () => (loading ??= fetch('./data.json').then((res) => {
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}).catch((error) => { loading = null; throw error; }));

function loadState() {
  try {
    const { progress, study } = JSON.parse(localStorage.getItem(STORE));
    return { progress, study };
  } catch {
    return { progress: {}, study: { cards: {}, tests: [], days: [] } };
  }
}
const saveState = (state) => localStorage.setItem(STORE, JSON.stringify(state));

const progressOf = (state, id) => state.progress[id] ?? { attempts: 0, passedAt: null };
const fullReport = ({ study, progress }, { lessons, questions }) =>
  ({ ...buildReport(study, lessons, progress), mistakes: findMistakes(study, questions) });

function teacher(data) {
  const state = loadState();
  const title = (id) => data.lessons.find((l) => l.id === id).title;
  return {
    report: fullReport(state, data),
    test: pickTest(state.study, data.questions, state.progress)
      .map(({ id, lessonId, q, options }) => ({ id, lesson: title(lessonId), q, options: shuffle(options) })),
  };
}

function submit(data, { answers }) {
  const state = loadState();
  const { study, results } = gradeTest(state.study, data.questions, answers);
  if (results.length === 0) throw new Error('Ei proshno gulo ekhon baki nei. Page reload koro.');
  const next = { ...state, study };
  saveState(next);
  return { results, report: fullReport(next, data) };
}

function mark(id, { passed }) {
  const { progress, study } = loadState();
  if (passed) progress[id] = { attempts: 1, passedAt: new Date().toISOString() };
  else delete progress[id];
  const state = { progress, study: passed ? { ...study, days: withDay(study.days, today()) } : study };
  saveState(state);
  return { progress: progressOf(state, id) };
}

export async function api(url, { body } = {}) {
  const data = await loadData();
  if (url === '/lessons') {
    const state = loadState();
    return data.lessons.map(({ id, title, track, minutes }) => ({ id, title, track, minutes, progress: progressOf(state, id) }));
  }
  if (url === '/teacher') return teacher(data);
  if (url === '/teacher/test') return submit(data, body);

  const [, kind, id, action] = url.split('/');
  if (kind === 'docs' && Object.hasOwn(data.docs, id)) return { markdown: data.docs[id] };
  const lesson = kind === 'lessons' && data.lessons.find((l) => l.id === id);
  if (!lesson) throw new Error('Paoa jay ni');
  return action === 'mark' ? mark(id, body) : { ...lesson, solution: null, progress: progressOf(loadState(), id) };
}
