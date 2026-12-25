// The pages that lead to a lesson: today, the lesson list and the guides.
import { belt, byTrack, countPassed, STATE_LABEL, stateOf } from './belt.js';
import { api, ONLINE } from './backend.js';
import { el } from './dom.js';

export const GUIDES = {
  roadmap: ['Roadmap', '16 shoptaher plan ar kon stack kokhon'],
  floci: ['floci roadmap', 'AWS-er shob service, ki kaj ar kothay lage'],
  cloud: ['Cloud practice', 'Nijer machine-e AWS chalano'],
  workflow: ['AI workflow', 'Spec, diff, review: AI diye kaj korar dhap'],
  review: ['Review checklist', 'AI-er lekha code merge korar age'],
  ai: ['AI engineering', 'Context, RAG, agent, eval ek jaygay'],
  practice: ['opencode practice', 'Capstone-er jonno choto choto ticket'],
  capstone: ['Capstone', 'Nijer API banao, tarpor contract test'],
};

function task({ done, title, detail, href, action, primary }) {
  return el('li', { class: done ? 'task done' : 'task' },
    el('span', { class: 'tick', role: 'img', 'aria-label': done ? 'shesh' : 'baki' }),
    el('div', {}, el('h2', {}, title), el('p', {}, detail)),
    href ? el('a', { class: primary ? 'button primary' : 'button', href }, action) : null);
}

function testTask({ testedToday, tests }, questions) {
  const last = tests.at(-1);
  if (testedToday) return { done: true, title: 'Test', detail: `${last.right}/${last.total} thik`, href: '#/teacher', action: 'Aro proshno' };
  if (questions === 0) return { done: true, title: 'Test', detail: 'Ajke kono proshno baki nei' };
  return { done: false, title: 'Test', detail: `${questions} ta proshno`, href: '#/teacher', action: 'Test dao' };
}

function awsTask({ aws }, lessons) {
  if (!aws) return { done: true, title: 'AWS topic', detail: 'AWS path shesh' };
  const { minutes } = lessons.find((l) => l.id === aws.id);
  return {
    done: aws.done, title: aws.title, detail: aws.done ? 'Ajker AWS topic' : `Ajker AWS topic, pray ${minutes} minute`,
    href: `#/${aws.id}`, action: aws.done ? 'Abar dekho' : 'Shuru koro',
  };
}

export async function todayPage(lessons) {
  const { report, test } = await api('/teacher');
  const must = [testTask(report, test.length), awsTask(report, lessons)];
  const left = must.filter((item) => !item.done);
  const next = report.next && lessons.find((l) => l.id === report.next.id);
  return el('div', { class: 'page today' },
    el('h1', {}, left.length > 0 ? `Ajke ${left.length} ta kaj baki` : 'Ajker must shesh'),
    el('ul', { class: 'tasks' },
      ...must.map((item) => task({ ...item, primary: item === left[0] })),
      next ? task({
        title: next.title, detail: `Tarpor: ${next.track}, pray ${next.minutes} minute`,
        href: `#/${next.id}`, action: 'Lesson kholo', primary: left.length === 0,
      }) : null),
    el('section', { class: 'belts' },
      el('h2', {}, 'Tomar belt'),
      el('p', {}, `${countPassed(lessons)}/${lessons.length} lesson pass. Ekadhare ${report.streak} din.`),
      el('ul', {}, ...byTrack(lessons).map(({ track, items }, i) =>
        el('li', {}, el('a', { href: `#/lessons/${i + 1}` }, el('span', {}, track), belt(items, track)))))),
    report.weak.length > 0
      ? el('section', { class: 'prose' },
        el('h2', {}, 'Abar dekho'),
        el('ul', {}, ...report.weak.map(({ id, title, reason }) => el('li', {}, el('a', { href: `#/${id}` }, title), `: ${reason}`))))
      : null,
    ONLINE ? el('p', { class: 'muted' }, 'Eta porar ar test dewar online version. Code chalano ar Teacher chat laptop-er dashboard-e. Progress shudhu ei browser-e thake, laptop-er shathe mele na.') : null);
}

const lessonRow = (lesson) => {
  const state = stateOf(lesson);
  return el('li', {}, el('a', { href: `#/${lesson.id}`, class: state },
    el('span', { class: 'number' }, String(Number(lesson.id.slice(0, 2)))),
    el('span', { class: 'title' }, lesson.title),
    el('span', { class: 'side' }, state === 'new' ? `${lesson.minutes} min` : STATE_LABEL[state])));
};

export const lessonsPage = (lessons) => el('div', { class: 'page lessons' },
  el('h1', {}, `${lessons.length} ta lesson`),
  ...byTrack(lessons).map(({ track, items }, i) => el('section', { id: `track-${i + 1}` },
    el('header', {}, el('h2', {}, track), belt(items, track)),
    el('ul', {}, ...items.map(lessonRow)))));

export const guidesPage = () => el('div', { class: 'page guides' },
  el('h1', {}, 'Guide'),
  el('ul', {}, ...Object.entries(GUIDES).map(([id, [title, about]]) =>
    el('li', {}, el('a', { href: `#/${id}` }, el('strong', {}, title), el('span', {}, about))))));
