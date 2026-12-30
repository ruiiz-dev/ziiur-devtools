const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const texts = require('../src/i18n');

// The real renderer against a stand-in page that keeps the tree, so every text that could be seen is found.
function loadRenderer() {
  const els = new Map();
  const make = (id) => ({
    id, textContent: '', children: [], hidden: false, dataset: {}, style: {}, className: '', title: '', attrs: {},
    classList: { toggle() {}, add() {}, remove() {} },
    addEventListener() {}, setAttribute(k, v) { this.attrs[k] = String(v); },
    append(...kids) { this.children.push(...kids); },
    replaceChildren(...kids) { this.children = kids; },
    animate: () => ({ cancel() {} }),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1, height: 1 }),
    get lastChild() { return this.children[this.children.length - 1] || make(''); },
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
  const window = { companion, ZiiurTexts: texts, ZiiurShown: require('../src/shown'), matchMedia: () => ({ matches: true }) };
  const context = vm.createContext({
    window, document, drawRig() {}, Image: function Image() {}, AudioContext: function AudioContext() {},
    setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {},
    requestAnimationFrame() {}, Math, JSON, String, Boolean, Map, Set, Date, console,
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer.js'), 'utf8'), context);
  // Everything a person could read: text, hints, tooltips, labels, of every element reachable from the page.
  const everything = () => {
    const out = [];
    const walk = (e) => {
      out.push(e.textContent, e.title, ...Object.values(e.dataset), ...Object.values(e.attrs));
      e.children.forEach((c) => c && typeof c === 'object' && walk(c));
    };
    els.forEach(walk);
    return out.join('\n');
  };
  return { handlers, everything };
}

const M = (name) => `ZZ${name}QQ`;

test('with «Show console details» off, no text from the hook is visible anywhere, at once and on later events', () => {
  const page = loadRenderer();
  const display = {
    mood: 'needs-you', title: 'Needs you', line: M('line'), generic: 'Running a command', project: 'shop',
    task: M('task'), say: M('say'), why: M('why'), preview: M('previewname'), canSee: true, alert: true, waiting: 1,
    others: [{ mood: 'working', project: 'blog', line: M('otherline'), generic: 'Searching the web', since: 1 }],
  };
  const consoles = [{ id: 'a', project: 'shop', mood: 'working', task: M('ctask'), line: M('cline'), since: 1, canGo: true, helpers: [{ mood: 'working', type: 'Explore', line: M('hline'), since: 1 }] }];
  const news = { missed: 0, items: [
    { id: 1, type: 'preview', project: 'shop', task: M('ntask'), line: M('nline'), label: M('nlabel'), at: 1, canGo: false, read: false },
    { id: 2, type: 'ask', project: 'shop', task: M('ntask2'), line: M('nline2'), label: '', at: 1, canGo: true, read: false },
  ] };
  page.handlers.onDetails(false);
  page.handlers.onDisplay(display);
  page.handlers.onConsoles(consoles);
  page.handlers.onNews(news);
  for (const view of ['consoles', 'news']) {
    page.handlers.onOpenPanel(view);
    const seen = page.everything();
    assert.doesNotMatch(seen, /ZZ\w*QQ/, `details off, panel on ${view}: leaked ${(/ZZ\w*QQ/.exec(seen) || [])[0]}`);
    // What stays: names and states of every console, and the generic line.
    assert.match(seen, /shop/);
    assert.match(seen, /blog/);
    assert.match(seen, /Running a command/);
  }
  // A later event with details still off.
  page.handlers.onDisplay({ ...display, line: M('line2'), task: M('task2'), preview: M('p2') });
  assert.doesNotMatch(page.everything(), /ZZ\w*QQ/);
  // Turning them on shows them again.
  page.handlers.onDetails(true);
  assert.match(page.everything(), /ZZtask2QQ/);
});

test('the README (both languages) states the three exceptions: other consoles stay listed, the port holder gets the path, an edited html is sent', () => {
  const read = (n) => fs.readFileSync(path.join(__dirname, '..', n), 'utf8');
  const { buildPayload } = require('../hook/send');
  // What the code does: editing an existing html sends its full path too.
  const file = path.join(__dirname, 'page.html');
  const edited = buildPayload({ hook_event_name: 'PostToolUse', tool_name: 'Edit', cwd: __dirname, tool_input: { file_path: file }, tool_response: {} });
  assert.equal(path.resolve(edited.preview.target), file);
  for (const [name, must] of [
    ['README.md', [/other consoles still appear in the panel with their name and state/, /including the full path of the previews/, /including an existing html you edit/]],
    ['README.es.md', [/otras consolas siguen saliendo en el panel con su nombre y estado/, /también la ruta completa de las vistas previas/, /también un html que ya existía/]],
  ]) for (const re of must) assert.match(read(name), re, `${name}: ${re}`);
});
