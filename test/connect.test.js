const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createConnector, stripZiiur } = require('../src/connect');

function setup({ claude = true, codex = true, node = true } = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ziiur-home-'));
  if (claude) fs.mkdirSync(path.join(home, '.claude'));
  if (codex) fs.mkdirSync(path.join(home, '.codex'));
  const c = createConnector({ home, codexHome: path.join(home, '.codex'), hookFile: 'C:/apps/ziiur/hook/send.js', dataDir: path.join(home, 'data'), execPath: 'C:/apps/ziiur/Ziiur.exe', hasNode: () => node });
  return { home, c };
}

test('connects and removes only its own hooks, keeping a copy and the rest of the file', () => {
  const { home, c } = setup();
  const file = c.files.claude;
  const mine = { permissions: { allow: ['Bash(ls)'] }, hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo otro' }] }] } };
  fs.writeFileSync(file, JSON.stringify(mine));
  assert.deepEqual(c.set('claude', true), { ok: true });
  assert.equal(c.status().claude.connected, true);
  assert.equal(JSON.parse(fs.readFileSync(file + '.ziiur-bak', 'utf8')).hooks.Stop.length, 1);
  assert.equal(c.set('claude', true).ok, true); // twice does not duplicate
  const on = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(on.hooks.Stop.filter((e) => e.hooks.some((h) => /ziiur/.test(h.command))).length, 1);
  assert.deepEqual(on.permissions, mine.permissions);
  assert.deepEqual(c.set('claude', false), { ok: true });
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { permissions: mine.permissions, hooks: mine.hooks });
  fs.rmSync(home, { recursive: true, force: true });
});

test('does not create folders for programs that are not installed, nor touch a broken file', () => {
  const { home, c } = setup({ codex: false });
  assert.deepEqual(c.set('codex', true), { ok: false, error: 'missing' });
  assert.equal(fs.existsSync(path.join(home, '.codex')), false);
  assert.equal(c.status().codex.found, false);
  fs.writeFileSync(c.files.claude, '{ roto');
  assert.deepEqual(c.set('claude', true), { ok: false, error: 'unreadable' });
  assert.equal(fs.readFileSync(c.files.claude, 'utf8'), '{ roto');
  fs.rmSync(home, { recursive: true, force: true });
});

test('without Node it uses a launcher on Ziiur\'s own engine, and removal finds it', () => {
  const { home, c } = setup({ node: false });
  assert.equal(c.set('codex', true).ok, true);
  const text = fs.readFileSync(c.files.codex, 'utf8');
  assert.match(text, /ziiur-hook\.cmd\\" codex/);
  const launcher = fs.readFileSync(path.join(home, 'data', 'ziiur-hook.cmd'), 'utf8');
  assert.match(launcher, /ELECTRON_RUN_AS_NODE=1/);
  assert.match(launcher, /Ziiur\.exe/);
  assert.equal(c.status().codex.connected, true);
  assert.equal(c.set('codex', false).ok, true);
  assert.equal(c.status().codex.connected, false);
  assert.equal(stripZiiur({ hooks: { Stop: [{ hooks: [{ command: 'node "x/other.js"' }] }] } }).hooks.Stop.length, 1);
  fs.rmSync(home, { recursive: true, force: true });
});
