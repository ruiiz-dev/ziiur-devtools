const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const texts = require('../src/i18n');
const { createStore } = require('../src/state');

const { TEXTS } = texts;
const read = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');
const ev = (hook_event_name, extra = {}) => ({ hook_event_name, session_id: 's1', project: 'shop', ...extra });

// ---- The real renderer, run against a small stand-in for the page ----
function loadRenderer() {
  const els = new Map();
  const make = (id) => ({
    id, textContent: '', children: [], hidden: false, dataset: {}, style: {}, className: '',
    classList: { toggle() {}, add() {}, remove() {} },
    addEventListener() {}, setAttribute() {}, append() {}, replaceChildren() {}, animate: () => ({ cancel() {} }),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1, height: 1 }),
  });
  const document = {
    getElementById: (id) => { if (!els.has(id)) els.set(id, make(id)); return els.get(id); },
    createElement: () => make(''),
    body: { className: '', classList: { toggle() {} } },
    documentElement: { classList: { toggle() {} }, addEventListener() {}, lang: '' },
    addEventListener() {},
  };
  const handlers = {};
  const companion = new Proxy({}, { get: (_t, name) => (name.startsWith('on') ? (cb) => { handlers[name] = cb; } : () => {}) });
  texts.setLang('en');
  const timers = [];
  const window = { companion, ZiiurTexts: texts, ZiiurShown: require('../src/shown'), matchMedia: () => ({ matches: true }) };
  const context = vm.createContext({
    window, document, drawRig() {}, Image: function Image() {}, AudioContext: function AudioContext() {},
    setTimeout: (fn, ms) => timers.push({ fn, ms }), clearTimeout() {}, setInterval: () => 0, clearInterval() {},
    requestAnimationFrame() {}, Math, JSON, String, Boolean, Map, Set, Date, console,
  });
  vm.runInContext(read('src', 'renderer.js'), context);
  return { el: (id) => document.getElementById(id), handlers, timers };
}

const display = (extra) => ({ mood: 'working', title: 'Working', line: 'Corre las pruebas', generic: 'Running a command', project: 'shop', others: [], alert: false, waiting: 0, ...extra });

test('with the panel open, a click on a gone console says so in the panel too, and the notice expires', () => {
  const page = loadRenderer();
  page.handlers.onDisplay(display());
  page.handlers.onWent('gone');
  assert.equal(page.el('went').textContent, TEXTS['went.gone'][1]);
  assert.equal(page.el('line').textContent, TEXTS['went.gone'][1]);
  for (const t of page.timers.slice().filter((x) => x.ms === 5000)) t.fn();
  assert.equal(page.el('went').textContent, '');
  assert.equal(page.el('line').textContent, 'Corre las pruebas');
  // The panel hides the bubble; its own notice must stay visible and be announced.
  assert.match(read('src', 'index.html'), /<section id="panel"[\s\S]*<p id="went" role="alert"><\/p>[\s\S]*<\/section>/);
  assert.doesNotMatch(read('src', 'styles.css'), /\.panel-open #went|\.discreet #went/);
});

test('«Show console details» off leaves only the generic line in the bubble, at once and on every event', () => {
  const page = loadRenderer();
  page.handlers.onDisplay(display({ line: 'Borra la base de datos', generic: 'Running a command' }));
  assert.equal(page.el('line').textContent, 'Borra la base de datos');
  page.handlers.onDetails(false);
  assert.equal(page.el('line').textContent, 'Running a command');
  page.handlers.onDisplay(display({ line: 'Searching the web: my private question', generic: 'Searching the web' }));
  assert.equal(page.el('line').textContent, 'Searching the web');
  // A line with no generic version shows nothing, never the detailed one.
  page.handlers.onDisplay(display({ line: 'secret', generic: undefined }));
  assert.equal(page.el('line').textContent, '');
  page.handlers.onDetails(true);
  assert.equal(page.el('line').textContent, 'secret');
});

test('the store gives a generic line with nothing from the conversation or an order', () => {
  const s = createStore();
  const cases = [
    [{ tool_name: 'Bash', detail: 'Borra la base de datos' }, 'Borra la base de datos'],
    [{ tool_name: 'Grep', detail: 'mi consulta privada' }, 'mi consulta privada'],
    [{ tool_name: 'WebSearch', detail: 'mi consulta privada' }, 'mi consulta privada'],
    [{ tool_name: 'Edit', tool_input: { file_path: 'C:\\x\\secreto.txt' } }, 'secreto.txt'],
    [{ tool_name: 'Read', tool_input: { file_path: 'C:\\x\\secreto.txt' } }, 'secreto.txt'],
    [{ tool_name: 'Agent', detail: 'investiga a Fulano' }, 'Fulano'],
  ];
  for (const [extra, secret] of cases) {
    const d = s.apply(ev('PreToolUse', extra), 1);
    assert.ok(d.line.includes(secret), `the detailed line has it: ${d.line}`);
    assert.ok(d.generic && !d.generic.includes(secret), `generic leaks «${secret}»: ${d.generic}`);
  }
  const failed = s.apply(ev('PostToolUseFailure', { tool_name: 'Bash', detail: 'Borra la base de datos' }), 2);
  assert.ok(!failed.generic.includes('Borra'));
  const ask = s.apply(ev('Notification', { notification_type: 'permission_prompt', message: 'Claude needs your permission to use Bash' }), 3);
  assert.equal(ask.generic, ask.line, 'a line that is already generic is kept');
});

// ---- A permission notice names its reason only when it is certain ----
const permission = (s, extra = {}, at = 9) => s.apply(ev('Notification', { notification_type: 'permission_prompt', message: 'Claude needs your permission to use Bash', ...extra }), at);

test('two unfinished Bash calls (the console and a sub-agent): the notice gives no reason', () => {
  const s = createStore();
  s.apply(ev('PreToolUse', { tool_name: 'Bash', detail: 'Corre las pruebas' }), 1);
  s.apply(ev('PreToolUse', { tool_name: 'Bash', detail: 'Borra la base de datos', agent_id: 'sub1' }), 2);
  assert.equal(permission(s).why, '');
});

test('no tool_use_id on the notice: never a reason, even with one single open call of that tool', () => {
  const s = createStore();
  s.apply(ev('PreToolUse', { tool_name: 'Bash', detail: 'Borra la base de datos', agent_id: 'sub1', tool_use_id: 'b' }), 1);
  assert.equal(permission(s).why, '');
  assert.equal(permission(s, { agent_id: 'sub1' }).why, '', 'the agent alone does not prove it');
  // An open call that carries no id cannot be matched either.
  const t = createStore();
  t.apply(ev('PreToolUse', { tool_name: 'Bash', detail: 'Corre las pruebas' }), 1);
  assert.equal(permission(t, { tool_use_id: 'a' }).why, '');
});

test('a finished call is never offered as the reason', () => {
  const s = createStore();
  s.apply(ev('PreToolUse', { tool_name: 'Bash', detail: 'Corre las pruebas', tool_use_id: 'a' }), 1);
  s.apply(ev('PostToolUse', { tool_name: 'Bash', detail: 'Corre las pruebas', tool_use_id: 'a' }), 2);
  assert.equal(permission(s, { tool_use_id: 'a' }).why, '');
});

test('two Bash in parallel: the one that ends does not take the other one\'s reason', () => {
  const s = createStore();
  s.apply(ev('PreToolUse', { tool_name: 'Bash', detail: 'Corre las pruebas', tool_use_id: 'a' }), 1);
  s.apply(ev('PreToolUse', { tool_name: 'Bash', detail: 'Borra la base de datos', tool_use_id: 'b' }), 2);
  s.apply(ev('PostToolUse', { tool_name: 'Bash', detail: 'Borra la base de datos', tool_use_id: 'b' }), 3);
  assert.equal(permission(s, { tool_use_id: 'a' }).why, 'Corre las pruebas');
  assert.equal(permission(s, { tool_use_id: 'b' }).why, '');
});

test('a notice that arrives before its own PreToolUse, with another Bash open, gets no reason', () => {
  const s = createStore();
  s.apply(ev('PreToolUse', { tool_name: 'Bash', detail: 'Corre las pruebas', tool_use_id: 'a' }), 1);
  assert.equal(permission(s, { tool_use_id: 'c' }).why, '');
});

test("the console's own prompt or stop forgets the open orders, so no reason is better than a wrong one", () => {
  const s = createStore();
  s.apply(ev('PreToolUse', { tool_name: 'Bash', detail: 'Borra la base de datos', agent_id: 'sub1', tool_use_id: 'b' }), 1);
  s.apply(ev('UserPromptSubmit', { task: 'otra cosa' }), 2);
  assert.equal(permission(s, { tool_use_id: 'b' }).why, '');
});

test('with tool_use_id the right call is chosen, and a wrong id gives nothing', () => {
  const s = createStore();
  s.apply(ev('PreToolUse', { tool_name: 'Bash', detail: 'Corre las pruebas', tool_use_id: 'a' }), 1);
  s.apply(ev('PreToolUse', { tool_name: 'Bash', detail: 'Borra la base de datos', agent_id: 'sub1', tool_use_id: 'b' }), 2);
  assert.equal(permission(s).why, '');
  assert.equal(permission(s, { tool_use_id: 'a' }).why, 'Corre las pruebas');
  assert.equal(permission(s, { tool_use_id: 'b' }).why, 'Borra la base de datos');
  assert.equal(permission(s, { tool_use_id: 'zzz' }).why, '');
});

test('a permission event that carries its own description shows it (Codex)', () => {
  const s = createStore();
  const d = s.apply(ev('PermissionRequest', { tool_name: 'Bash', detail: 'Instala dependencias' }), 1);
  assert.equal(d.why, 'Instala dependencias');
});

test('the hook sends tool_use_id, only as a plain id', () => {
  const { buildPayload } = require('../hook/send');
  assert.equal(buildPayload({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_use_id: 'toolu_01AbC' }).tool_use_id, 'toolu_01AbC');
  assert.equal(buildPayload({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_use_id: 'a b;<x>' }).tool_use_id, 'abx');
});

// ---- The README says exactly what the hook sends ----
test('the README names the exceptions: search text, the full path of something to review, and GET /state', () => {
  const { buildPayload } = require('../hook/send');
  // What the code does: the full path of something to review is sent, and so is a search pattern.
  const file = path.join(__dirname, 'page.html');
  const sent = buildPayload({ hook_event_name: 'PostToolUse', tool_name: 'Write', cwd: __dirname, tool_input: { file_path: file }, tool_response: {} });
  assert.equal(path.resolve(sent.preview.target), file);
  assert.equal(buildPayload({ hook_event_name: 'PreToolUse', tool_name: 'Grep', tool_input: { pattern: 'mi busqueda' } }).detail, 'mi busqueda');
  for (const [name, must] of [
    ['README.md', [/search pattern or query/, /full path/, /GET http:\/\/127\.0\.0\.1:7777\/state/]],
    ['README.es.md', [/patrón o la consulta de búsqueda/, /ruta completa/, /GET http:\/\/127\.0\.0\.1:7777\/state/]],
  ]) {
    const text = read(name);
    for (const re of must) assert.match(text, re, `${name}: ${re}`);
    assert.doesNotMatch(text, /only the file name \(not its path\) of an edit|de una edición solo el nombre del archivo \(no su ruta\)/, name);
  }
});
