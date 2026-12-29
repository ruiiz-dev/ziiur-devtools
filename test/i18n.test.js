const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { TEXTS, pickLang, setLang, tr } = require('../src/i18n');
const { createStore } = require('../src/state');
const settings = require('../src/settings');

const src = (name) => fs.readFileSync(path.join(__dirname, '..', 'src', name), 'utf8');

test('every text exists in both languages with the same gaps', () => {
  const gaps = (s) => [...new Set(s.match(/\{\d\}/g) || [])].sort().join();
  for (const [key, pair] of Object.entries(TEXTS)) {
    assert.equal(pair.length, 2, key);
    assert.ok(pair[0].trim() && pair[1].trim(), key);
    assert.equal(gaps(pair[0]), gaps(pair[1]), key);
  }
});

test('the code only asks for texts that exist, and none is left over', () => {
  const code = ['main.js', 'state.js', 'preview.js', 'renderer.js'].map(src).join('\n');
  for (const [, key] of code.matchAll(/\btr\('([^']+)'/g)) assert.ok(TEXTS[key], key);
  for (const key of Object.keys(TEXTS)) {
    assert.ok(code.includes(`'${key}'`) || /^(title|state)\./.test(key), `unused: ${key}`);
  }
  for (const mood of ['thinking', 'working', 'needs-you', 'done']) assert.ok(TEXTS[`title.${mood}`], mood);
  for (const mood of ['thinking', 'working', 'needs-you', 'done', 'quiet', 'idle', 'asking', 'ended']) assert.ok(TEXTS[`state.${mood}`], mood);
});

test('no Spanish text is left outside the list', () => {
  for (const name of ['main.js', 'state.js', 'preview.js', 'renderer.js', 'index.html', 'styles.css']) {
    const left = src(name).split('\n').filter((l) => /[áéíóúñ¿¡]/i.test(l) && !l.includes("'Español'"));
    assert.deepEqual(left, [], name);
  }
});

test('follows Windows unless the owner chose a language', () => {
  assert.equal(pickLang('auto', ['es-CO', 'en-US']), 'es');
  assert.equal(pickLang('auto', ['es-419']), 'es');
  assert.equal(pickLang('auto', ['en-US', 'es-CO']), 'en');
  assert.equal(pickLang('auto', ['fr-FR']), 'en');
  assert.equal(pickLang('auto', []), 'en');
  assert.equal(pickLang('es', ['en-US']), 'es');
  assert.equal(pickLang('en', ['es-CO']), 'en');
});

test('only a known language is remembered', () => {
  const file = path.join(fs.mkdtempSync(path.join(require('os').tmpdir(), 'ziiur-lang-')), 'a.json');
  try {
    settings.save(file, { ...settings.DEFAULTS, language: 'en' });
    assert.equal(settings.load(file).language, 'en');
    for (const bad of ['fr', true, '../x']) {
      fs.writeFileSync(file, JSON.stringify({ language: bad }));
      assert.equal(settings.load(file).language, 'auto');
    }
  } finally {
    fs.rmSync(path.dirname(file), { recursive: true, force: true });
  }
});

test('speaks English and switches with a console at work', () => {
  try {
    setLang('en');
    const s = createStore();
    const base = { session_id: 'a', project: 'x' };
    assert.equal(s.apply({ ...base, hook_event_name: 'PreToolUse', tool_name: 'Edit', tool_input: { file_path: 'C:/a/$&.ts' } }, 1).line, 'Editing $&.ts');
    assert.equal(s.apply({ ...base, hook_event_name: 'PermissionRequest', tool_name: 'Bash' }, 2).line, 'I need your permission to use Bash');
    assert.equal(s.display().title, 'I need you');
    setLang('es');
    assert.equal(s.tick(3).title, 'Te necesito');
    assert.equal(tr('no.existe'), '');
  } finally {
    setLang('es');
  }
});
