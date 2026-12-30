const test = require('node:test');
const assert = require('node:assert/strict');
const { createUpdates, pick, pageOf, LIST } = require('../src/updates');
const settings = require('../src/settings');

const rel = (tag_name, extra) => ({ tag_name, draft: false, prerelease: true, ...extra });
const answer = (body, ok = true) => async () => ({ ok, json: async () => body });

test('it is off from the start and then asks nothing', async () => {
  assert.equal(settings.DEFAULTS.updates, false);
  let calls = 0;
  const u = createUpdates({ current: '1.0.0', enabled: () => false, onFound: () => assert.fail(), get: async () => { calls++; } });
  assert.equal(await u.check(), null);
  assert.equal(u.tick(), null);
  assert.equal(calls, 0);
});

test('picks the newest version by number, not by text or order', () => {
  assert.equal(pick([rel('v1.0.9'), rel('v1.0.10'), rel('v1.0.2')], '1.0.2'), '1.0.10');
  assert.equal(pick([rel('v1.0.2'), rel('v1.0.1')], '1.0.2'), '');
  assert.equal(pick([rel('v1.0.1')], '1.0.2'), '');
});

test('test versions stop counting once there is a final one, and drafts never count', () => {
  assert.equal(pick([rel('v1.2.0'), rel('v1.1.0', { prerelease: false })], '1.0.2'), '1.1.0');
  assert.equal(pick([rel('v1.2.0'), rel('v1.0.2', { prerelease: false })], '1.0.2'), '');
  assert.equal(pick([rel('v9.0.0', { draft: true })], '1.0.2'), '');
});

test('odd answers are ignored and only a version number reaches the address', () => {
  for (const bad of [null, {}, 'x', [null, {}, rel(5), rel('v2'), rel('v9.9.9/../../x'), rel('v9.9.9-beta')]]) assert.equal(pick(bad, '1.0.2'), '');
  assert.equal(pageOf('1.0.3'), 'https://github.com/ruiiz-dev/ziiur-devtools/releases/tag/v1.0.3');
  for (const bad of ['', '1.0', '1.0.3/x', 'https://example.com', undefined]) assert.equal(pageOf(bad), '');
});

test('asks once a day, only the fixed address, and sends nothing of the owner', async () => {
  let time = 1e12;
  const calls = [];
  const seen = [];
  const u = createUpdates({
    current: '1.0.2', enabled: () => true, onFound: (v) => seen.push(v), now: () => time,
    get: async (url, options) => { calls.push([url, options]); return { ok: true, json: async () => [rel('v1.0.3')] }; },
  });
  assert.equal(await u.tick(), '1.0.3');
  time += 23 * 3600e3;
  assert.equal(u.tick(), null);
  time += 3600e3;
  await u.tick();
  assert.deepEqual(calls.map((c) => c[0]), [LIST, LIST]);
  assert.deepEqual(Object.keys(calls[0][1]).sort(), ['headers', 'signal']);
  assert.deepEqual(calls[0][1].headers, { accept: 'application/vnd.github+json', 'user-agent': 'ziiur-devtools' });
  assert.deepEqual(seen, ['1.0.3', '1.0.3']);
  assert.equal(u.found(), '1.0.3');
});

test('without internet or with an error it stays quiet', async () => {
  const make = (get) => createUpdates({ current: '1.0.2', enabled: () => true, onFound: () => assert.fail(), get });
  assert.equal(await make(async () => { throw new Error('offline'); }).check(), null);
  assert.equal(await make(answer([rel('v2.0.0')], false)).check(), null);
  assert.equal(await make(async () => ({ ok: true, json: async () => { throw new Error('bad'); } })).check(), null);
  assert.equal(await make(answer([rel('v1.0.2')])).check(), '');
});

test('turning it off while it asks shows nothing', async () => {
  let on = true;
  const u = createUpdates({ current: '1.0.2', enabled: () => on, onFound: () => assert.fail(), get: async () => { on = false; return { ok: true, json: async () => [rel('v2.0.0')] }; } });
  assert.equal(await u.check(), null);
  assert.equal(u.found(), '');
});

test('notices carry the id of the installed app', () => {
  const read = (f) => require('fs').readFileSync(require('path').join(__dirname, '..', f), 'utf8');
  assert.ok(read('src/main.js').includes(`setAppUserModelId('${JSON.parse(read('package.json')).build.appId}')`));
});
