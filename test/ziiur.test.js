const test = require('node:test');
const assert = require('node:assert');
const { createStore, DONE_FOR_MS, SILENT_MS } = require('../src/state');
const { buildPayload, lastSaid } = require('../hook/send');
const { mergeHooks, removeHooks } = require('../scripts/install-hooks');
const { mergeCodexHooks } = require('../scripts/install-codex-hooks');

const ev = (hook_event_name, extra = {}) => ({ hook_event_name, session_id: 's1', project: 'shop', ...extra });
const ask = ev('Notification', { notification_type: 'permission_prompt', message: 'Claude needs your permission to use Bash' });

test('sleeps until there is work, and again after finishing', () => {
  const s = createStore();
  assert.equal(s.display().mood, 'sleep');
  assert.equal(s.apply(ev('SessionStart'), 0).mood, 'sleep');
  assert.equal(s.apply(ev('UserPromptSubmit'), 1).mood, 'thinking');
  assert.equal(s.apply(ev('PreToolUse', { tool_name: 'Edit', tool_input: { file_path: 'a.ts' } }), 2).line, 'Editando a.ts');
  assert.equal(s.apply(ev('Stop'), 3).mood, 'done');
  assert.equal(s.tick(3 + DONE_FOR_MS).mood, 'sleep');
});

test('says which permission it needs and keeps asking while the owner is away', () => {
  const s = createStore();
  const d = s.apply(ask, 0);
  assert.equal(d.line, 'Necesito tu permiso para usar Bash');
  assert.equal(d.alert, true);
  assert.equal(s.tick(SILENT_MS * 6).mood, 'needs-you');
});

test('a background helper does not hide a pending request', () => {
  const s = createStore();
  s.apply(ask, 0);
  assert.equal(s.apply(ev('PreToolUse', { agent_id: 'a1', tool_name: 'Read' }), 1).mood, 'needs-you');
  assert.equal(s.apply(ev('PostToolUse', { agent_id: 'a1', tool_name: 'Read' }), 2).mood, 'needs-you');
  assert.equal(s.apply(ev('PostToolUse', { agent_id: 'a2', tool_name: 'Bash' }), 3).mood, 'working');
});

test('another busy session does not hide a pending request', () => {
  const s = createStore();
  s.apply(ask, 0);
  assert.equal(s.apply(ev('PreToolUse', { session_id: 's2', tool_name: 'Read' }), 1).mood, 'needs-you');
});

test('idle reminders do not ring', () => {
  const s = createStore();
  assert.equal(s.apply(ev('Notification', { notification_type: 'idle_prompt', message: 'Claude is waiting for your input' }), 0).mood, 'sleep');
});

test('the hook sends no prompt, command, content or full path', () => {
  const body = JSON.stringify(buildPayload({
    hook_event_name: 'PreToolUse', cwd: 'C:/Users/x/secret-root/shop', prompt: 'PRIVATE',
    tool_input: { command: 'PRIVATE', content: 'PRIVATE', file_path: 'C:/Users/x/secret-root/a.ts' },
    tool_response: 'PRIVATE',
  }));
  assert.doesNotMatch(body, /PRIVATE|secret-root/);
});

test('installing keeps other settings and replaces the old popup', () => {
  const before = { permissions: { allow: ['Read'] }, hooks: { Notification: [{ hooks: [{ command: 'x ziiur-aviso.ps1' }] }], UserPromptSubmit: [{ hooks: [{ command: 'guard' }] }] } };
  const after = mergeHooks(before, 'node send.js');
  assert.deepEqual(after.permissions, before.permissions);
  assert.equal(after.hooks.Notification.length, 1);
  assert.equal(after.hooks.UserPromptSubmit.length, 2);
  assert.deepEqual(removeHooks(after, 'node send.js').hooks, { UserPromptSubmit: before.hooks.UserPromptSubmit });
});

test('says what each console is doing and what Claude said', () => {
  const s = createStore();
  s.apply(ev('UserPromptSubmit', { task: 'Arregla el login' }), 0);
  s.apply(ev('PreToolUse', { tool_name: 'Bash', detail: 'Corre las pruebas', say: 'Voy a probarlo' }), 1);
  const d = s.apply(ev('PreToolUse', { session_id: 's2', project: 'nihil', tool_name: 'Read', tool_input: { file_path: 'a.ts' } }), 2);
  assert.equal(d.line, 'Leyendo a.ts');
  assert.deepEqual(d.others, [{ mood: 'working', project: 'shop', line: 'Corre las pruebas', generic: 'Ejecutando un comando', since: 0 }]);
  const back = s.apply(ev('PostToolUse', { tool_name: 'Bash' }), 3);
  assert.equal(back.task, 'Arregla el login');
  assert.equal(back.say, 'Voy a probarlo');
});

test('what it shows is short and hides anything that looks like a key', () => {
  const body = buildPayload({ hook_event_name: 'UserPromptSubmit', prompt: 'usa token=abc123 y sk-ant-abcdefgh12345 ' + 'x '.repeat(200) });
  assert.doesNotMatch(body.task, /abc123|sk-ant/);
  assert.ok(body.task.length <= 90);
});

test('reads what Claude said in this turn only', () => {
  const fs = require('fs');
  const file = require('path').join(require('os').tmpdir(), 'ziiur-' + process.pid + '.jsonl');
  const line = (type, content) => JSON.stringify({ type, message: { content } });
  const old = [line('assistant', [{ type: 'text', text: 'viejo' }]), line('user', 'nuevo pedido')];
  fs.writeFileSync(file, old.join('\n'));
  assert.equal(lastSaid(file), '');
  fs.writeFileSync(file, [...old, line('assistant', [{ type: 'text', text: 'Reviso el código' }]), line('user', [{ type: 'tool_result' }])].join('\n'));
  assert.equal(lastSaid(file), 'Reviso el código');
  fs.unlinkSync(file);
});

test('acts out the kind of work and notices a failure, not an interruption', () => {
  const s = createStore();
  assert.equal(s.apply(ev('PreToolUse', { tool_name: 'Grep' }), 0).act, 'read');
  assert.equal(s.apply(ev('PreToolUse', { tool_name: 'Bash', detail: 'Corre las pruebas' }), 1).act, 'run');
  const failed = s.apply(ev('PostToolUseFailure', { tool_name: 'Bash', detail: 'Corre las pruebas' }), 2);
  assert.equal(failed.act, 'fail');
  assert.equal(failed.line, 'Falló: Corre las pruebas');
  assert.equal(s.apply(ev('PostToolUseFailure', { tool_name: 'Read', is_interrupt: true }), 3), failed);
});

test('the clock restarts only when the console changes between working and waiting', () => {
  const s = createStore();
  s.apply(ev('UserPromptSubmit'), 10);
  assert.equal(s.apply(ev('PreToolUse', { tool_name: 'Read' }), 20).since, 10);
  assert.equal(s.apply(ask, 30).since, 30);
  assert.equal(s.apply(ev('PostToolUse', { tool_name: 'Bash' }), 40).since, 40);
});

test('the error text of a failure is never sent', () => {
  const body = JSON.stringify(buildPayload({ hook_event_name: 'PostToolUseFailure', tool_name: 'Bash', error: 'PRIVATE' }));
  assert.doesNotMatch(body, /PRIVATE/);
});

test('a dropped Ziiur lands on the floor and stays inside the walls', () => {
  const { step, throwVelocity } = require('../src/physics');
  const bounds = { left: 0, right: 500, top: -250, floor: 600 };
  let s = { x: 400, y: 0, vx: 2200, vy: -900 };
  let hits = 0;
  for (let i = 0; i < 600 && !s.done; i++) {
    s = step(s, bounds, 0.016);
    if (s.hit) hits++;
    assert.ok(s.x >= 0 && s.x <= 500 && s.y <= 600);
  }
  assert.equal(s.done, true);
  assert.equal(s.y, 600);
  assert.ok(hits >= 1);
  assert.deepEqual(throwVelocity([{ x: 0, y: 0, t: 0 }, { x: 90, y: 0, t: 50 }], 500), { vx: 0, vy: 0 });
});

test('shows a Codex console, when it asks for permission and when it is interrupted', () => {
  const s = createStore();
  const codex = (name, extra) => buildPayload({ hook_event_name: name, session_id: 'c1', cwd: 'C:/x/nihil', ...extra }, 'codex');
  const asked = s.apply(codex('PermissionRequest', { tool_name: 'Bash', tool_input: { command: 'PRIVATE' } }), 0);
  assert.equal(asked.mood, 'needs-you');
  assert.equal(asked.project, 'nihil · Codex');
  assert.equal(s.apply(codex('PostToolUse', { tool_name: 'Bash' }), 1).mood, 'working');
  assert.equal(s.apply(codex('Interrupt'), 2).mood, 'sleep');
});

test('a Codex patch shows only the file name', () => {
  const body = buildPayload({ hook_event_name: 'PreToolUse', tool_name: 'apply_patch', tool_input: { command: '*** Begin Patch\n*** Update File: secret-root/a.ts\n+PRIVATE\n*** End Patch' } }, 'codex');
  assert.equal(body.tool_name, 'Edit');
  assert.deepEqual(body.tool_input, { file_path: 'a.ts' });
  assert.doesNotMatch(JSON.stringify(body), /PRIVATE|secret-root/);
});

test('reads what Codex said in this turn only', () => {
  const fs = require('fs');
  const file = require('path').join(require('os').tmpdir(), 'ziiur-codex-' + process.pid + '.jsonl');
  const line = (role, type, text) => JSON.stringify({ type: 'response_item', payload: { type: 'message', role, content: [{ type, text }] } });
  const old = [line('assistant', 'output_text', 'viejo'), line('user', 'input_text', 'nuevo')];
  fs.writeFileSync(file, old.join('\n'));
  assert.equal(lastSaid(file), '');
  fs.writeFileSync(file, [...old, line('assistant', 'output_text', 'Reviso el código'), JSON.stringify({ type: 'response_item', payload: { type: 'custom_tool_call_output' } })].join('\n'));
  assert.equal(lastSaid(file), 'Reviso el código');
  fs.unlinkSync(file);
});

test('the Codex hooks never block Codex except for the two it always waits for', () => {
  const { hooks } = mergeCodexHooks({}, 'node send.js codex');
  assert.equal(hooks.PermissionRequest[0].hooks[0].async, true);
  assert.equal(hooks.SessionEnd[0].hooks[0].async, undefined);
  assert.ok(hooks.SessionEnd[0].hooks[0].timeout <= 3);
  assert.equal(mergeCodexHooks({ hooks }, 'node send.js codex').hooks.Stop.length, 1);
});

test('knows which console is behind the alert', () => {
  const s = createStore();
  s.apply(ev('UserPromptSubmit'), 0);
  assert.equal(s.asking(), null);
  s.apply(ev('PermissionRequest', { session_id: 'a', tool_name: 'Bash' }), 1);
  s.apply(ev('PermissionRequest', { session_id: 'b', tool_name: 'Bash' }), 2);
  assert.equal(s.asking(), 'b');
  s.apply(ev('SessionEnd', { session_id: 'b' }), 3);
  assert.equal(s.asking(), 'a');
});

test('remembers the window of a console and opens only that one', async () => {
  const { createWindows } = require('../src/windows');
  const { PassThrough } = require('stream');
  const stdin = new PassThrough();
  const stdout = new PassThrough();
  const asked = [];
  stdin.on('data', (chunk) => {
    const [verb, id, number] = String(chunk).trim().split(' ');
    asked.push(verb + ' ' + number);
    stdout.write(id + (verb === 'find' ? ' 500:600\n' : ' ok\n'));
  });
  const w = createWindows({ start: () => ({ stdin, stdout, on() {}, kill() {} }) });
  assert.equal(await w.locate({ session_id: 'a', pid: 42 }), false); // helper not ready yet
  stdout.write('ready\n');
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(await w.locate({ session_id: 'a', pid: '42; calc' }), false);
  assert.equal(await w.locate({ session_id: 'a', pid: 42 }), true);
  assert.equal(await w.focus('other'), null);
  assert.equal(await w.focus('a'), 'ok');
  assert.deepEqual(asked, ['find 42', 'focus 500:600']);
  await w.locate({ session_id: 'a', hook_event_name: 'SessionEnd' });
  assert.equal(w.has('a'), false);
});

test('replaces a window helper that dies', async () => {
  const { createWindows } = require('../src/windows');
  const { PassThrough } = require('stream');
  const { EventEmitter } = require('events');
  const made = [];
  const start = () => {
    const child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), kill() {} });
    made.push(child);
    return child;
  };
  const w = createWindows({ start, retryMs: 5 });
  made[0].emit('exit');
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(made.length, 2);
  w.stop();
  made[1].emit('exit');
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(made.length, 2);
});

test('only offers previews that are safe to open', () => {
  const { check } = require('../src/preview');
  const url = (target) => check({ kind: 'url', target });
  const file = (target) => check({ kind: 'file', target });
  assert.equal(url('http://localhost:3000/a?b=1').label, 'localhost:3000');
  assert.equal(url('https://claude.ai/artifact/abc-123').label, 'artifact de claude.ai');
  for (const bad of ['http://example.com', 'http://localhost.example.com', 'http://localhost@example.com', 'http://127.0.0.1:7777/state', 'file:///C:/a.html', 'javascript:alert(1)', 'https://claude.ai/settings', 'http://claude.ai/artifact/a']) {
    assert.equal(url(bad), null, bad);
  }
  assert.equal(file('C:\\work\\index.html').label, 'index.html');
  for (const bad of ['\\\\server\\share\\a.html', '//server/share/a.html', 'a.html', 'C:\\a.exe', 'C:\\a.html.bat', 'C:\\a.exe:b.html', 'C:\\a.svg']) {
    assert.equal(file(bad), null, bad);
  }
});

test('finds something to review in what the hook sees', () => {
  const found = (input) => buildPayload(input).preview;
  assert.deepEqual(found({ hook_event_name: 'Stop', last_assistant_message: 'Abre **http://localhost:5173/**. El estado: http://127.0.0.1:7777/state' }), { kind: 'url', target: 'http://localhost:5173/' });
  assert.deepEqual(found({ hook_event_name: 'PostToolUse', tool_name: 'Artifact', tool_input: {}, tool_response: { url: 'https://claude.ai/code/artifact/ab-12' } }), { kind: 'url', target: 'https://claude.ai/code/artifact/ab-12' });
  assert.equal(found({ hook_event_name: 'PostToolUse', tool_name: 'Artifact', tool_input: { action: 'list' }, tool_response: 'https://claude.ai/artifact/ab' }), undefined);
  assert.equal(found({ hook_event_name: 'PostToolUse', tool_name: 'Write', cwd: 'C:\\work', tool_input: { file_path: 'C:\\work\\page.html' } }).kind, 'file');
  assert.equal(found({ hook_event_name: 'PostToolUse', tool_name: 'Write', tool_input: { file_path: 'C:\\work\\app.js' } }), undefined);
  assert.equal(found({ hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: {}, tool_response: 'http://localhost:3000' }), undefined);
});

test('keeps a preview for a while, behind permission alerts', () => {
  const { PREVIEW_MS } = require('../src/state');
  const s = createStore();
  const preview = { kind: 'url', target: 'http://localhost:3000' };
  s.apply(ev('Stop', { preview }), 0);
  assert.equal(s.display().preview, 'localhost:3000');
  assert.ok(!JSON.stringify(s.display()).includes('http://'));
  s.tick(60000);
  assert.equal(s.display().title, 'Para revisar');
  s.apply(ev('PermissionRequest', { session_id: 'b', tool_name: 'Bash' }), 61000);
  assert.equal(s.display().preview, '');
  s.apply(ev('SessionEnd', { session_id: 'b' }), 62000);
  s.tick(PREVIEW_MS);
  assert.equal(s.display().mood, 'sleep');
  s.apply(ev('Stop', { preview }), 0);
  s.apply(ev('UserPromptSubmit'), 1);
  assert.equal(s.display().preview, '');
});

test('finds new images and documents made by commands, not old ones', () => {
  const fs = require('fs');
  const path = require('path');
  const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'ziiur-'));
  const make = (name, ageMs = 0) => {
    const full = path.join(dir, name);
    fs.writeFileSync(full, 'x');
    const when = new Date(Date.now() - ageMs);
    fs.utimesSync(full, when, when);
    return full;
  };
  const image = make('mi captura.png');
  const pdf = make('informe.pdf');
  make('viejo.png', 60 * 60 * 1000);
  const ran = (command, stdout = '') => buildPayload({ hook_event_name: 'PostToolUse', tool_name: 'Bash', cwd: dir, tool_input: { command }, tool_response: { stdout } }).preview;
  assert.equal(ran('shot --out "mi captura.png"').target, image);
  assert.equal(ran('node make.js', 'Guardado en ' + pdf + '.').target, pdf);
  assert.equal(ran('ls', 'viejo.png'), undefined);
  assert.equal(ran('shot --out falta.png'), undefined);
  assert.equal(ran('curl https://example.com/a.png //servidor/x/a.png'), undefined);
  assert.equal(buildPayload({ hook_event_name: 'Stop', cwd: dir, last_assistant_message: 'Revisa **informe.pdf**.' }).preview.target, pdf);
  assert.ok(!JSON.stringify(buildPayload({ hook_event_name: 'PostToolUse', tool_name: 'Bash', cwd: dir, tool_input: { command: 'secreto informe.pdf' } })).includes('secreto'));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('does not offer a local address where nothing listens', async () => {
  const { alive } = require('../src/preview');
  const server = require('net').createServer((s) => s.destroy());
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const preview = { kind: 'url', target: 'http://127.0.0.1:' + server.address().port + '/' };
  assert.equal(await alive(preview), true);
  await new Promise((r) => server.close(r));
  assert.equal(await alive(preview), false);
});

test('lists every console until it closes, those waiting first', () => {
  const { SILENT_MS, DONE_FOR_MS } = require('../src/state');
  const s = createStore();
  for (const id of ['a', 'b', 'c', 'd', 'e']) s.apply(ev('SessionStart', { session_id: id, project: id }), 0);
  s.apply(ev('Stop', { session_id: 'b' }), 1);
  s.apply(ev('UserPromptSubmit', { session_id: 'c' }), 2);
  s.apply(ev('PermissionRequest', { session_id: 'd', tool_name: 'Bash' }), 3);
  assert.deepEqual(s.roster(4).map((c) => c.id + ':' + c.mood).slice(0, 3), ['d:needs-you', 'c:thinking', 'b:done']);
  assert.equal(s.roster(4).length, 5);
  s.tick(DONE_FOR_MS + 10);
  assert.equal(s.roster(DONE_FOR_MS + 10).length, 5);
  assert.equal(s.roster(SILENT_MS + 10).find((c) => c.id === 'c').mood, 'quiet');
  assert.ok(!('others' in s.roster(5)[0]) && !JSON.stringify(s.display()).includes('"id"'));
  s.apply(ev('SessionEnd', { session_id: 'a' }), 5);
  s.forget('d');
  assert.deepEqual(s.roster(6).map((c) => c.id).sort(), ['b', 'c', 'e']);
  assert.equal(s.asking(), null);
});

test('notices a console whose tab is gone', async () => {
  const { createWindows } = require('../src/windows');
  const { PassThrough } = require('stream');
  const stdin = new PassThrough();
  const stdout = new PassThrough();
  stdin.on('data', (chunk) => stdout.write(String(chunk).trim().split(' ')[1] + ' 500:600\n'));
  let open = true;
  const w = createWindows({ start: () => ({ stdin, stdout, on() {}, kill() {} }), alive: (pid) => pid === 600 && open, settleMs: 0 });
  stdout.write('ready\n');
  await new Promise((r) => setTimeout(r, 20));
  await w.locate({ session_id: 'a', pid: 42 });
  assert.equal(w.closed('a'), false);
  assert.equal(w.closed('unknown'), false);
  open = false;
  assert.equal(w.closed('a'), true);
  w.stop();
  // A process that was never seen to last is not taken as proof that the tab closed.
  const brief = createWindows({ start: () => ({ stdin, stdout, on() {}, kill() {} }), alive: () => false });
  stdout.write('ready\n');
  await new Promise((r) => setTimeout(r, 20));
  await brief.locate({ session_id: 'b', pid: 43 });
  assert.equal(brief.closed('b'), false);
  brief.stop();
});

test('keeps what happened meanwhile, without repeating or leaking addresses', () => {
  const { PREVIEW_MS } = require('../src/state');
  const s = createStore();
  const on = (name, extra = {}, at = 1) => s.apply(ev(name, { session_id: 'a', project: 'web', ...extra }), at);
  on('UserPromptSubmit', { task: 'carrito' });
  on('PermissionRequest', { tool_name: 'Bash' }, 2);
  on('Notification', { notification_type: 'permission_prompt' }, 3);
  assert.deepEqual(s.news().map((n) => n.type + ':' + n.answered), ['ask:false']);
  on('PostToolUse', { tool_name: 'Bash' }, 4);
  assert.equal(s.news()[0].answered, true);
  on('PostToolUseFailure', { tool_name: 'Bash' }, 5);
  on('PostToolUseFailure', { tool_name: 'Read' }, 6);
  on('PostToolUseFailure', { tool_name: 'Read', is_interrupt: true }, 7);
  assert.equal(s.news()[0].type + s.news()[0].count, 'fail2');
  const page = { kind: 'file', target: 'C:\\proyecto\\informe.pdf' };
  on('Stop', { preview: page }, 8);
  on('Stop', { preview: page }, 9);
  assert.deepEqual(s.news().map((n) => n.type), ['preview', 'done', 'fail', 'ask']);
  assert.ok(!JSON.stringify(s.news()).includes('proyecto'));
  // A preview stays pending after the offer on the bubble expires, until it is opened.
  s.tick(PREVIEW_MS + 100);
  assert.equal(s.preview(), null);
  const kept = s.news().find((n) => n.type === 'preview');
  assert.equal(s.newsItem(kept.id).target, page.target);
  s.reviewed(page.target);
  assert.ok(!s.news().some((n) => n.type === 'preview'));
  s.readNews();
  assert.ok(s.news().every((n) => n.read));
  on('SessionEnd', {}, 10);
  assert.equal(s.news().length, 3);
  s.clearNews();
  assert.deepEqual(s.news(), []);
  for (let i = 0; i < 80; i++) { on('UserPromptSubmit', {}, 20 + i); on('Stop', {}, 20 + i); }
  assert.equal(s.news().length, 50);
});

test('knows when the owner came back', () => {
  const { createAway } = require('../src/away');
  const away = createAway(300);
  assert.equal(away.step(10, 1000000), 0);
  assert.equal(away.step(300, 2000000), 0);
  assert.equal(away.step(600, 2300000), 0);
  assert.equal(away.step(1, 2400000), 1700000);
  assert.equal(away.step(2, 2500000), 1700000);
  away.step(0, 3000000, true);
  assert.equal(away.step(0, 3100000, false), 3000000);
});

test('remembers only the menu switches, and survives a damaged file', () => {
  const fs = require('fs');
  const path = require('path');
  const settings = require('../src/settings');
  const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'ziiur-'));
  const file = path.join(dir, 'ajustes.json');
  assert.deepEqual(settings.load(file), settings.DEFAULTS);
  assert.equal(settings.save(file, { ...settings.DEFAULTS, focus: true, muted: true, task: 'secreto' }), true);
  assert.deepEqual(settings.load(file), { muted: true, details: true, gravity: true, focus: true, welcomed: false, offeredStart: false, helpers: false, updates: false, toldVersion: '', language: 'auto' });
  assert.ok(!fs.readFileSync(file, 'utf8').includes('secreto'));
  fs.writeFileSync(file, '{"muted":"si","gravity":false');
  assert.deepEqual(settings.load(file), settings.DEFAULTS);
  fs.writeFileSync(file, '{"muted":"si","gravity":false}');
  assert.deepEqual(settings.load(file), { ...settings.DEFAULTS, gravity: false });
  assert.equal(settings.save(path.join(dir, 'no', 'existe.json'), settings.DEFAULTS), false);
  fs.rmSync(dir, { recursive: true, force: true });
});
