// Teacher page: today's test, results and the progress report.
import { api, ONLINE } from './backend.js';
import { ask } from './chat.js';
import { $, el } from './dom.js';
import { renderInline } from './markdown.js';

/** Quiz text uses `code` marks. */
const rich = (tag, text, props = {}) => el(tag, { ...props, html: renderInline(text) });

const lessonLink = ({ id, title }) => el('a', { href: `#/${id}` }, title);

function questionField({ id, lesson, q, options }, index) {
  return el('fieldset', {},
    rich('legend', `${index + 1}. ${q}`),
    el('p', { class: 'muted' }, lesson),
    ...options.map((option) => el('label', {}, el('input', { type: 'radio', name: id, value: option, required: true }), rich('span', option))));
}

function resultItem({ q, chosen, correct, passed, why }) {
  return el('li', { class: passed ? 'pass' : 'fail' },
    rich('strong', q),
    rich('p', passed ? `Thik: ${correct}` : `Tumi: ${chosen}. Thik uttor: ${correct}.`),
    rich('p', why, { class: 'muted' }));
}

function testSection(test, testedToday, onDone) {
  const section = el('section', { id: 'test' }, el('h2', {}, testedToday ? 'Aro practice' : `${test.length} ta proshno`));
  if (test.length === 0) {
    section.append(el('p', {}, 'Ekhon kono proshno baki nei. Notun lesson shuru korle notun proshno ashbe, ar purono gulo shomoy moto ferot ashbe.'));
    return section;
  }
  const error = el('p', { class: 'error', role: 'alert' });
  const button = el('button', { class: 'primary' }, 'Joma dao');
  const form = el('form', {
    onsubmit: async (event) => {
      event.preventDefault();
      button.disabled = true;
      error.textContent = '';
      try {
        const { results, report } = await api('/teacher/test', { method: 'POST', body: { answers: Object.fromEntries(new FormData(form)) } });
        const wrong = results.filter((r) => !r.passed);
        const discuss = () => ask(`Ami ei proshno gulo bhul korechi. Prothom ta diye shuru kore bujhao:\n${wrong.map((r) => `- ${r.q} (ami bolechi: ${r.chosen})`).join('\n')}`);
        section.replaceChildren(
          el('h2', { tabindex: '-1' }, `${results.length - wrong.length}/${results.length} thik`),
          el('ul', { class: 'checks results' }, ...results.map(resultItem)),
          el('div', { class: 'row' },
            wrong.length > 0 && !ONLINE ? el('button', { class: 'primary', onclick: discuss }, 'Bhul gulo bujhao') : null,
            el('button', { onclick: () => showTeacher(onDone) }, 'Aro proshno')));
        section.querySelector('h2').focus();
        $('#report').replaceWith(reportSection(report));
        onDone(report);
      } catch (failure) {
        error.textContent = failure.message;
        button.disabled = false;
      }
    },
  }, ...test.map(questionField), error, button);
  section.append(el('p', { class: 'muted' }, 'Thik parle proshno-ta deri kore ferot ashe, bhul hole kalke-i.'), form);
  return section;
}

function trackRow({ track, passed, total, right, answered }) {
  return el('tr', {},
    el('th', { scope: 'row' }, track),
    el('td', {}, el('progress', { max: total, value: passed, 'aria-label': `${track} lesson` }), ` ${passed}/${total}`),
    el('td', {}, answered > 0 ? `${right}/${answered}` : 'hoy ni'));
}

function reportSection({ passed, total, streak, activeDays, tests, tracks, weak, mistakes, next }) {
  return el('section', { id: 'report' },
    el('h2', {}, 'Tomar progress'),
    el('p', {}, `${passed}/${total} lesson pass. Ekadhare ${streak} din, mot ${activeDays} din.`),
    next ? el('p', {}, 'Porer kaj: ', lessonLink(next)) : null,
    el('h3', {}, 'Durbol jayga'),
    weak.length > 0
      ? el('ul', {}, ...weak.map((item) => el('li', {}, lessonLink(item), `: ${item.reason}`)))
      : el('p', { class: 'muted' }, tests.length > 0 ? 'Ekhon kichu nei.' : 'Koyek ta test dile ekhane dekha jabe.'),
    mistakes.length > 0 ? el('h3', {}, 'Bhul hoyechilo, abar dekho') : null,
    mistakes.length > 0 ? el('ul', {}, ...mistakes.map(({ q, why }) => rich('li', `**${q}** ${why}`))) : null,
    el('h3', {}, 'Bishoy onujayi'),
    el('div', { class: 'table' }, el('table', {},
      el('thead', {}, el('tr', {}, ...['Bishoy', 'Lesson', 'Test-e thik'].map((name) => el('th', { scope: 'col' }, name)))),
      el('tbody', {}, ...tracks.map(trackRow)))),
    tests.length > 0 ? el('h3', {}, 'Shesh test gulo') : null,
    tests.length > 0 ? el('ul', {}, ...tests.toReversed().map((t) => el('li', {}, `${t.date}: ${t.right}/${t.total}`))) : null);
}

/** onDone receives the new report after a test. */
export async function showTeacher(onDone) {
  const { report, test } = await api('/teacher');
  $('#main').replaceChildren(el('div', { class: 'page teacher prose' },
    el('header', {},
      el('h1', {}, report.testedToday ? 'Ajker test shesh' : 'Ajker test'),
      ONLINE ? null : el('button', { onclick: () => ask('Amar oral test nao. Ek bare ekta proshno koro.') }, 'Oral test')),
    testSection(test, report.testedToday, onDone),
    reportSection(report)));
}
