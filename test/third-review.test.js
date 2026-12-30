const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const http = require('http');
const { startServer } = require('../src/server');
const { createStore } = require('../src/state');
const { buildPayload } = require('../hook/send');

const read = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');

function ask(port, route, headers) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: route, headers }, (res) => { res.resume(); resolve(res.statusCode); }).on('error', reject);
  });
}

test('a browser (any request with an Origin) is rejected on every route, GET /state included', async () => {
  const server = await startServer({ store: createStore(), onDisplay() {}, port: 0 });
  const { port } = server.address();
  try {
  const chrome = { host: `127.0.0.1:${port}`, origin: 'https://evil.example.com', 'user-agent': 'Mozilla/5.0 Chrome/120', 'sec-fetch-site': 'cross-site' };
  assert.equal(await ask(port, '/state', chrome), 403, 'GET /state with a foreign Origin');
  assert.equal(await ask(port, '/state', { ...chrome, origin: `http://127.0.0.1:${port}` }), 403, 'even an Origin that looks local');
  assert.equal(await ask(port, '/nothing', chrome), 403, 'an unknown route');
  // The program that reads it on this PC (no Origin) still works.
  assert.equal(await ask(port, '/state', { host: `127.0.0.1:${port}` }), 200);
  assert.equal(await ask(port, '/state', { host: 'evil.example.com' }), 403);
  } finally { server.close(); }
});

test('a request with no Origin but a Sec-Fetch-Site other than same-origin or none is rejected on every route', async () => {
  const server = await startServer({ store: createStore(), onDisplay() {}, port: 0 });
  const { port } = server.address();
  try {
    const own = { host: `127.0.0.1:${port}` };
    for (const site of ['cross-site', 'same-site', 'Cross-Site', 'x', '']) {
      assert.equal(await ask(port, '/state', { ...own, 'sec-fetch-site': site }), 403, `GET /state with Sec-Fetch-Site «${site}»`);
      assert.equal(await ask(port, '/nothing', { ...own, 'sec-fetch-site': site }), 403, `an unknown route with «${site}»`);
    }
    // «none» is a person typing the address by hand; «same-origin» is this very address. Both are allowed and nothing else is.
    for (const site of ['none', 'same-origin']) assert.equal(await ask(port, '/state', { ...own, 'sec-fetch-site': site }), 200, site);
    assert.equal(await ask(port, '/state', own), 200, 'a program with no browser headers');
  } finally { server.close(); }
});

test('the server answers the Origin check once, before any route (no second, unreachable check)', () => {
  const src = read('src', 'server.js');
  assert.equal(src.split('headers.origin').length - 1, 1);
});

test('the README says exactly what the server rejects, in both languages', () => {
  const en = read('README.md');
  const es = read('README.es.md');
  assert.match(en, /every request that carries an `Origin` header/);
  assert.match(en, /every request whose `Sec-Fetch-Site` header is anything other than `same-origin` or `none`/);
  assert.match(en, /`none` is what a browser sends when a person types the address by hand, so that is allowed/);
  assert.match(en, /every request whose `Host` is not `127\.0\.0\.1`, `localhost` or `\[::1\]`/);
  assert.match(es, /toda petición que lleve el encabezado `Origin`/);
  assert.match(es, /toda petición cuyo encabezado `Sec-Fetch-Site` sea distinto de `same-origin` o `none`/);
  assert.match(es, /`none` es lo que envía un navegador cuando una persona escribe la dirección a mano, así que eso se permite/);
  assert.match(es, /toda cuyo `Host` no sea `127\.0\.0\.1`, `localhost` o `\[::1\]`/);
});

const SECRET = 'sk-abcdefghijklmnop1234';
const LONG = 'x'.repeat(300);
test('every text field of the hook payload leaves clipped and without secrets', () => {
  const fields = {
    tool_name: 'mcp__a-' + SECRET + LONG,
    session_id: 's-' + SECRET + LONG,
    agent_id: 'a-' + SECRET + LONG,
    agent_type: SECRET + LONG,
    notification_type: SECRET + LONG,
    message: 'Claude needs your permission to use Bash ' + SECRET + ' ' + LONG,
    cwd: path.join('C:', 'Users', SECRET + LONG),
    tool_use_id: SECRET + LONG,
  };
  const input = {
    hook_event_name: 'Notification', ...fields,
    prompt: SECRET + LONG,
    tool_input: { file_path: path.join('x', SECRET + LONG + '.js'), notebook_path: path.join('x', SECRET + LONG + '.ipynb'), description: SECRET + LONG, pattern: SECRET + LONG, query: SECRET + LONG, command: SECRET + LONG },
  };
  for (const event of ['Notification', 'PreToolUse', 'UserPromptSubmit', 'Stop']) {
    const sent = buildPayload({ ...input, hook_event_name: event, last_assistant_message: SECRET + LONG });
    const walk = (value, where) => {
      if (value && typeof value === 'object') return Object.entries(value).forEach(([k, v]) => walk(v, `${where}.${k}`));
      // The one documented exception: the address or path of something to review goes, whole, only to Ziiur on this PC.
      if (typeof value !== 'string' || where === 'payload.preview') return;
      assert.ok(!value.includes(SECRET), `${event} ${where} carries a secret`);
      assert.ok(value.length <= 200, `${event} ${where} is ${value.length} characters`);
    };
    walk(sent, 'payload');
  }
});

test('a hostile hook_event_name leaves clipped and without secrets, and the real ones are unchanged', () => {
  const sent = buildPayload({ hook_event_name: 'Evil-' + SECRET + LONG, session_id: 's1' });
  assert.ok(!sent.hook_event_name.includes(SECRET));
  assert.ok(sent.hook_event_name.length <= 40);
  for (const name of ['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'PostToolUseFailure', 'Notification', 'Stop', 'SessionEnd', 'SubagentStop', 'PermissionRequest']) assert.equal(buildPayload({ hook_event_name: name }).hook_event_name, name);
});

test('a repeated tool_use_id on two open calls shows no reason (it is not certain which one asks)', () => {
  const s = createStore();
  const ev = (name, extra) => ({ hook_event_name: name, session_id: 's1', project: 'shop', ...extra });
  s.apply(ev('PreToolUse', { tool_name: 'Bash', detail: 'Corre las pruebas', tool_use_id: 'a' }), 1);
  s.apply(ev('PreToolUse', { tool_name: 'Bash', detail: 'Borra la base de datos', tool_use_id: 'a' }), 2);
  s.apply(ev('Notification', { notification_type: 'permission_prompt', message: 'Claude needs your permission to use Bash', tool_use_id: 'a' }), 3);
  const shown = JSON.stringify(s.display());
  assert.ok(!shown.includes('Corre las pruebas') || !shown.includes('Borra'), 'both?');
  assert.equal(s.display().why, '');
});

test('the README says the file name of a read is shown too, as the code does', () => {
  const s = createStore();
  s.apply({ hook_event_name: 'PreToolUse', session_id: 's1', project: 'shop', tool_name: 'Read', tool_input: { file_path: 'a/b/secret-plan.md' } }, 1);
  assert.match(JSON.stringify(s.display()), /secret-plan\.md/);
  assert.match(read('README.md'), /file name of an edit or a read/);
  assert.match(read('README.es.md'), /archivo de una edición o de una lectura se muestra el nombre/);
});
