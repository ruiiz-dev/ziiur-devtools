const test = require('node:test');
const assert = require('node:assert');
const { createStartup, NAME } = require('../src/startup');

const EXE = 'C:\\apps\\Ziiur.exe';
const OLD = 'electron.app.Electron';
function fakeApp(entries) {
  const run = new Map(entries.map((e) => [e.name, { path: EXE, args: [], scope: 'user', enabled: true, ...e }]));
  return {
    run,
    getLoginItemSettings: ({ path }) => ({ launchItems: [...run.values()].filter((i) => i.path === path) }),
    setLoginItemSettings: ({ openAtLogin, enabled = true, path, args, name }) => {
      if (openAtLogin) run.set(name, { name, path, args, scope: 'user', enabled }); else run.delete(name);
    },
  };
}
const make = (...entries) => { const app = fakeApp(entries); return [app.run, createStartup({ app, path: EXE })]; };

test('the old startup entry moves to its own name', () => {
  const [run, s] = make({ name: OLD });
  s.migrate();
  assert.deepEqual([...run.keys()], [NAME]);
  assert.equal(s.isOn(), true);
});

test('an entry turned off in Windows stays off after moving', () => {
  const [run, s] = make({ name: OLD, enabled: false });
  s.migrate();
  assert.deepEqual([...run.keys()], [NAME]);
  assert.equal(s.isOn(), false);
});

test('nothing is added when it did not start with Windows, and other apps are left alone', () => {
  const [run, s] = make({ name: OLD, path: 'C:\\other\\App.exe' });
  s.migrate();
  s.set(false);
  assert.deepEqual([...run.keys()], [OLD]);
  assert.equal(s.isOn(), false);
});

test('turning it off removes every entry of Ziiur, and turning it on leaves one', () => {
  const [run, s] = make({ name: OLD }, { name: NAME, enabled: false });
  s.set(true);
  assert.deepEqual([...run.keys()], [NAME]);
  assert.equal(s.isOn(), true);
  s.set(false);
  assert.equal(run.size, 0);
});
