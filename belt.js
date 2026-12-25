// The belt: one segment per lesson, filled when the lesson passes.
import { el } from './dom.js';

export const stateOf = ({ progress }) => (progress.passedAt ? 'pass' : progress.attempts ? 'tried' : 'new');
export const STATE_LABEL = { pass: 'pass', tried: 'cholche', new: 'baki' };

export const countPassed = (lessons) => lessons.filter((l) => l.progress.passedAt).length;
export const byTrack = (lessons) => [...Map.groupBy(lessons, (l) => l.track)].map(([track, items]) => ({ track, items }));

/** Shape carries the state as well as color: full, half or empty. */
export const belt = (lessons, label) =>
  el('span', { class: 'belt', role: 'img', 'aria-label': `${label}: ${countPassed(lessons)}/${lessons.length} pass` },
    ...lessons.map((lesson) => el('i', { class: stateOf(lesson) })));
