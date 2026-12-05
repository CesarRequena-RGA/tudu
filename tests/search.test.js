import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addComment, addSubtask, addTask, createDefaultData, ensureOption } from '../src/model.js';
import { addNote } from '../src/notes.js';
import { isEmptyQuery, matchesSearch, normalize, parseQuery, rankItems, scoreItem, snippets } from '../src/search.js';

const today = '2026-12-05'; // a Saturday

function fixture() {
  const data = createDefaultData();
  const client = ensureOption(data, 'project', 'Client X');
  const home = ensureOption(data, 'project', 'Home');
  const ana = ensureOption(data, 'owner', 'Ana');
  const cesar = ensureOption(data, 'owner', 'César');
  const tasks = {
    budget: addTask(data, { title: 'Send budget', description: 'Ask about the cotización', values: { project: client.id, owner: ana.id, importance: 'high', deadline: '2026-12-08' } }),
    meeting: addTask(data, { title: 'Reunión de kickoff', values: { project: client.id, owner: cesar.id, deadline: '2026-12-01' } }),
    milk: addTask(data, { title: 'Buy milk', values: { project: home.id } }),
    budgetDraft: addTask(data, { title: 'Budget draft v2', values: {} }),
  };
  addSubtask(tasks.milk, 'Oat or almond');
  addComment(tasks.milk, 'Store was out of oat');
  return { data, client, home, ana, cesar, tasks };
}

const match = (data, item, text) => scoreItem(item, parseQuery(text, today), data);

test('normalize drops case and accents', () => {
  assert.equal(normalize('Reunión CÉSAR'), 'reunion cesar');
  assert.equal(normalize(undefined), '');
});

test('parseQuery reads words, phrases, exclusions and shortcuts', () => {
  const q = parseQuery('Budget "kick off" -draft -"old one" #Client_X @Ana !high ^week', today);
  assert.deepEqual(q.terms, ['budget', 'kick off']);
  assert.deepEqual(q.excluded, ['draft', 'old one']);
  assert.deepEqual(q.projects, ['client x']);
  assert.deepEqual(q.owners, ['ana']);
  assert.deepEqual(q.importance, ['high']);
  assert.deepEqual(q.deadline, { from: '2026-12-05', to: '2026-12-12' });
  assert.ok(isEmptyQuery(parseQuery('   ', today)));
});

test('shortcuts that are not filters stay as words', () => {
  const q = parseQuery('Done! !wow ^soon', today);
  assert.deepEqual(q.terms, ['done!', '!wow', '^soon']);
  assert.equal(q.deadline, null);
});

test('deadline words', () => {
  assert.deepEqual(parseQuery('^today', today).deadline, { from: today, to: today });
  assert.deepEqual(parseQuery('^mon', today).deadline, { from: '2026-12-07', to: '2026-12-07' });
  assert.deepEqual(parseQuery('^overdue', today).deadline, { to: '2026-12-04' });
  assert.deepEqual(parseQuery('^none', today).deadline, { none: true });
});

test('words ignore case and accents, all must match, anywhere', () => {
  const { data, tasks } = fixture();
  assert.notEqual(match(data, tasks.meeting, 'reunion'), null);
  assert.notEqual(match(data, tasks.meeting, 'REUNIÓN kickoff'), null);
  assert.equal(match(data, tasks.meeting, 'reunion budget'), null);
  assert.notEqual(match(data, tasks.budget, 'cotizacion'), null, 'description');
  assert.notEqual(match(data, tasks.milk, 'almond'), null, 'subtask');
  assert.notEqual(match(data, tasks.milk, 'store'), null, 'comment');
  assert.notEqual(match(data, tasks.meeting, 'cesar'), null, 'option label without accent');
});

test('phrases and exclusions', () => {
  const { data, tasks } = fixture();
  assert.notEqual(match(data, tasks.budget, '"send budget"'), null);
  assert.equal(match(data, tasks.budget, '"budget send"'), null);
  assert.equal(match(data, tasks.budgetDraft, 'budget -draft'), null);
  assert.notEqual(match(data, tasks.budget, 'budget -draft'), null);
});

test('#project @owner !importance ^deadline filter', () => {
  const { data, tasks } = fixture();
  assert.notEqual(match(data, tasks.budget, '#client_x @ana !1'), null);
  assert.equal(match(data, tasks.budget, '#home'), null);
  assert.equal(match(data, tasks.budget, '!low'), null);
  assert.equal(match(data, tasks.milk, '#unknown'), null, 'unknown tag matches nothing');
  assert.notEqual(match(data, tasks.meeting, '@cesar'), null);
  assert.notEqual(match(data, tasks.budget, '^week'), null);
  assert.equal(match(data, tasks.meeting, '^week'), null);
  assert.notEqual(match(data, tasks.meeting, '^overdue'), null);
  assert.notEqual(match(data, tasks.milk, '^none'), null);
  assert.equal(match(data, tasks.budget, '^none'), null);
  assert.notEqual(match(data, tasks.budget, '^2026-12-08'), null);
});

test('ranking: title above field values above other text; ties keep the given order', () => {
  const data = createDefaultData();
  const proj = ensureOption(data, 'project', 'Budget');
  const inText = addTask(data, { title: 'Call bank', description: 'about the budget' });
  const inValue = addTask(data, { title: 'Plan Q1', values: { project: proj.id } });
  const inTitle = addTask(data, { title: 'Budget review' });
  const inTitle2 = addTask(data, { title: 'Budget sheet' });
  const ranked = rankItems([inText, inValue, inTitle2, inTitle], parseQuery('budget', today), data).map((r) => r.item.title);
  assert.deepEqual(ranked, ['Budget sheet', 'Budget review', 'Plan Q1', 'Call bank']);
});

test('notes are searched by body', () => {
  const { data, client } = fixture();
  const note = addNote(data, { title: 'Kickoff', values: { project: client.id } });
  note.body = '## Decisions\n- Presupuesto aprobado';
  assert.notEqual(match(data, note, 'presupuesto #client_x'), null);
  assert.equal(match(data, note, 'presupuesto #home'), null);
});

test('matchesSearch: empty text matches everything; the app search finds accents and shortcuts', () => {
  const { data, tasks } = fixture();
  assert.ok(matchesSearch(tasks.milk, '  ', data, today));
  assert.ok(matchesSearch(tasks.meeting, 'reunion', data, today));
  assert.ok(!matchesSearch(tasks.milk, 'reunion', data, today));
  assert.ok(matchesSearch(tasks.budget, '#Client_X', data, today));
});

test('snippets: the matching line with a line of context, no repeats, at most 3', () => {
  const text = 'Intro\n\nWe agreed on the budget.\nNext steps below\n- budget for Q2\n\nOther\nBudget again\nmore\nbudget four';
  const result = snippets(text, parseQuery('budget', today));
  assert.equal(result.length, 3);
  assert.equal(result[0], 'Intro\nWe agreed on the budget.\nNext steps below');
  assert.equal(result[1], '- budget for Q2\nOther', 'context line already shown is not repeated');
  assert.equal(result[2], 'Budget again\nmore');
  assert.deepEqual(snippets(text, parseQuery('#home', today)), [], 'no words, no snippets');
});

test('snippets: long lines are cut around the match', () => {
  const line = `${'a'.repeat(300)} presupuesto ${'b'.repeat(300)}`;
  const [snippet] = snippets(line, parseQuery('presupuesto', today), { width: 100 });
  assert.ok(snippet.startsWith('…') && snippet.endsWith('…'));
  assert.ok(snippet.includes('presupuesto'));
  assert.ok(snippet.length <= 102);
});
