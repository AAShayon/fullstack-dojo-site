// Test and report rules without files, so the server and the online version share them.
const TEST_SIZE = 5;
/** Days until a question returns, by how many times in a row it was right. */
const INTERVALS = [1, 2, 4, 8, 16, 32];
const WEAK_BELOW = 0.7;
const STUCK_ATTEMPTS = 3;

const localDate = (time) => time.toLocaleDateString('sv');
export const today = () => localDate(new Date());
/** AWS lessons are a path of their own: one topic every day, next to the other lessons. */
const isAws = (lessonId) => lessonId.startsWith('aws-', 3);

const addDays = (date, days) => {
  const next = new Date(`${date}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + days);
  return next.toISOString().slice(0, 10);
};

export const withDay = (days, date) => (days.includes(date) ? days : [...days, date].sort());

/** Takes from both lists in turn, so neither waits for the other to end. */
const alternate = (a, b) => Array.from({ length: Math.max(a.length, b.length) }, (_, i) => [a[i], b[i]]).flat().filter(Boolean);

/** Due reviews first, then new questions, only from lessons that were started. */
export function pickTest(study, questions, progress, date = today()) {
  const started = questions.filter((q) => progress[q.lessonId]);
  const pool = started.length > 0 ? started : questions.filter((q) => q.lessonId === questions[0].lessonId);
  const due = pool.filter((q) => study.cards[q.id]?.due <= date)
    .sort((a, b) => study.cards[a.id].due.localeCompare(study.cards[b.id].due));
  const fresh = pool.filter((q) => !study.cards[q.id]);
  const mixed = alternate(fresh.filter((q) => !isAws(q.lessonId)), fresh.filter((q) => isAws(q.lessonId)));
  return [...due, ...mixed].slice(0, TEST_SIZE);
}

export function shuffle(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * answers: { [questionId]: chosen option }. Returns the new state and the marked answers.
 * Questions that are not due are skipped, so sending a test twice counts once.
 */
export function gradeTest(study, questions, answers, date = today()) {
  const cards = { ...study.cards };
  const results = [];
  for (const question of questions.filter((q) => Object.hasOwn(answers, q.id) && !(cards[q.id]?.due > date))) {
    const [correct] = question.options;
    const passed = answers[question.id] === correct;
    const old = cards[question.id] ?? { box: -1, right: 0, wrong: 0 };
    const box = passed ? Math.min(old.box + 1, INTERVALS.length - 1) : 0;
    cards[question.id] = {
      box, lastRight: passed, due: addDays(date, INTERVALS[box]), right: old.right + Number(passed), wrong: old.wrong + Number(!passed),
    };
    results.push({ id: question.id, lessonId: question.lessonId, q: question.q, chosen: answers[question.id], correct, passed, why: question.why });
  }
  if (results.length === 0) return { study, results };
  const right = results.filter((r) => r.passed).length;
  return {
    study: { cards, tests: [...study.tests, { date, right, total: results.length }], days: withDay(study.days, date) },
    results,
  };
}

function streak(days, date) {
  let count = 0;
  // Today may still be empty without breaking the streak.
  let day = days.includes(date) ? date : addDays(date, -1);
  while (days.includes(day)) { count += 1; day = addDays(day, -1); }
  return count;
}

/** Today's AWS topic: the one passed today, or else the first one left. Null when the path is done. */
function awsTopic(lessons, progress, date) {
  const topics = lessons.filter(({ id }) => isAws(id));
  const passedOn = ({ id }) => progress[id]?.passedAt && localDate(new Date(progress[id].passedAt));
  const done = topics.find((topic) => passedOn(topic) === date);
  const topic = done ?? topics.find((t) => !passedOn(t));
  return topic ? { id: topic.id, title: topic.title, done: Boolean(done) } : null;
}

export function buildReport(study, lessons, progress, date = today()) {
  const rows = lessons.map(({ id, title, track }) => {
    const { attempts = 0, passedAt = null } = progress[id] ?? {};
    const cards = Object.entries(study.cards).filter(([key]) => key.startsWith(`${id}#`)).map(([, card]) => card);
    const right = cards.reduce((sum, card) => sum + card.right, 0);
    const answered = right + cards.reduce((sum, card) => sum + card.wrong, 0);
    return { id, title, track, attempts, passed: Boolean(passedAt), right, answered };
  });
  const weak = rows.flatMap((row) => {
    const reasons = [];
    if (row.answered > 0 && row.right / row.answered < WEAK_BELOW) reasons.push(`test-e ${row.right}/${row.answered} thik`);
    if (!row.passed && row.attempts >= STUCK_ATTEMPTS) reasons.push(`${row.attempts} bar cheshta, ekhono pass hoy ni`);
    return reasons.length > 0 ? [{ id: row.id, title: row.title, reason: reasons.join(', ') }] : [];
  });
  const tracks = [...Map.groupBy(rows, (row) => row.track)].map(([track, items]) => ({
    track, total: items.length, passed: items.filter((row) => row.passed).length,
    right: items.reduce((sum, row) => sum + row.right, 0), answered: items.reduce((sum, row) => sum + row.answered, 0),
  }));
  const left = rows.filter((row) => !row.passed && !isAws(row.id));
  const next = left.find((row) => row.attempts > 0) ?? left[0] ?? null;
  return {
    passed: rows.filter((row) => row.passed).length, total: rows.length,
    aws: awsTopic(lessons, progress, date),
    testedToday: study.tests.some((test) => test.date === date),
    streak: streak(study.days, date), activeDays: study.days.length,
    tests: study.tests.slice(-10), tracks, weak, next: next && { id: next.id, title: next.title },
  };
}

/** Questions whose latest answer was wrong. */
export const findMistakes = (study, questions) =>
  questions.filter(({ id }) => study.cards[id]?.lastRight === false)
    .slice(0, 5).map(({ lessonId, q, why }) => ({ lessonId, q, why }));
