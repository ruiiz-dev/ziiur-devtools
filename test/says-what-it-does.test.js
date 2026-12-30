const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { TEXTS } = require('../src/i18n');
const { createStore } = require('../src/state');
const settings = require('../src/settings');

const read = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');
const ev = (hook_event_name, extra = {}) => ({ hook_event_name, session_id: 's1', project: 'shop', ...extra });

test('the README says what it reads and shows, as long as it is on by default', () => {
  // The promise and the code must say the same: if the default changes, this reminds to change the README.
  assert.equal(settings.DEFAULTS.details, true);
  for (const [file, must] of [
    ['README.md', [/does not read your project files/, /90 characters/, /170/, /127\.0\.0\.1:7777/, /Show console details/]],
    ['README.es.md', [/No lee los archivos de tu proyecto/, /90 caracteres/, /170/, /127\.0\.0\.1:7777/, /Mostrar detalles de las consolas/]],
  ]) {
    const text = read(file);
    for (const re of must) assert.match(text, re, `${file}: ${re}`);
    assert.doesNotMatch(text, /does not show the content of your conversations|no muestra el contenido de tus conversaciones|It does not read your files |No lee tus archivos ni/, file);
  }
  // The menu entry the README names exists, in both languages.
  assert.equal(TEXTS['menu.details'][1], 'Show console details');
  assert.equal(TEXTS['menu.details'][0], 'Mostrar detalles de las consolas');
});

test('a permission notice says what the tool is for when the hook sent it', () => {
  const s = createStore();
  s.apply(ev('PreToolUse', { tool_name: 'Bash', detail: 'Corre las pruebas', tool_use_id: 'a' }), 1);
  const asked = s.apply(ev('Notification', { notification_type: 'permission_prompt', message: 'Claude needs your permission to use Bash', tool_use_id: 'a' }), 2);
  assert.equal(asked.mood, 'needs-you');
  assert.equal(asked.why, 'Corre las pruebas');
});

test('a permission notice has no reason when none was sent, or when it was for another tool', () => {
  const s = createStore();
  const bare = s.apply(ev('Notification', { notification_type: 'permission_prompt', message: 'Claude needs your permission to use Bash' }), 1);
  assert.equal(bare.why, '');
  const t = createStore();
  t.apply(ev('PreToolUse', { tool_name: 'Read', detail: 'Mira el archivo' }), 1);
  assert.equal(t.apply(ev('Notification', { notification_type: 'permission_prompt', message: 'Claude needs your permission to use Bash' }), 2).why, '');
});

test('a Codex permission request carries its own description', () => {
  const s = createStore();
  assert.equal(s.apply(ev('PermissionRequest', { tool_name: 'Bash', detail: 'Instala paquetes' }), 1).why, 'Instala paquetes');
});

test('«Show console details» off hides the reason like the rest of the details', () => {
  assert.match(read('src', 'styles.css'), /\.discreet #why/);
  assert.match(read('src', 'index.html'), /id="why"/);
});

test('a click on a notice whose console is gone says what happened, for every result', () => {
  const code = read('src', 'renderer.js');
  for (const key of ['went.gone', 'went.window', 'went.flash']) {
    assert.ok(TEXTS[key] && TEXTS[key][0].trim() && TEXTS[key][1].trim(), key);
    assert.ok(code.includes(`'${key}'`), `renderer does not show ${key}`);
  }
  assert.doesNotMatch(code.slice(code.indexOf('onWent')), /^[^}]*burst\('\?', 1\);\s*\}\);/, 'a bare «?» is all there is');
});
