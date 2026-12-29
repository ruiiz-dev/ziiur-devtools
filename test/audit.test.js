const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const { startServer } = require('../src/server');
const { createStore } = require('../src/state');

function get(port, host) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: '/state', headers: { host } }, (res) => { res.resume(); resolve(res.statusCode); }).on('error', reject);
  });
}

test('only answers to this computer\'s own names (blocks DNS rebinding)', async () => {
  const server = await startServer({ store: createStore(), onDisplay() {}, port: 0 });
  const { port } = server.address();
  assert.equal(await get(port, '127.0.0.1:' + port), 200);
  assert.equal(await get(port, 'localhost:' + port), 200);
  assert.equal(await get(port, 'evil.example.com:' + port), 403);
  assert.equal(await get(port, '127.0.0.1.evil.com'), 403);
  server.close();
});

test('the hook hides keys, tokens and passwords before sending', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'hook', 'send.js'), 'utf8');
  const secrets = src.match(/const SECRETS = \[[\s\S]*?\n\];/)[0];
  const clip = src.match(/function clip[\s\S]*?\n}\n/)[0];
  const run = new Function(secrets + clip + 'return clip;')();
  const bad = ['AKIAIOSFODNN7EXAMPLE', 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghij', 'postgres://user:pass@host/db', 'Authorization: Basic dXNlcjpwYXNz', '-----BEGIN PRIVATE KEY-----', 'clave es hunter2', 'password hunter2', 'sk-ant-api03-abcdefghijk1234', 'token: abc123'];
  const secretPart = ['AKIAIOSFODNN7EXAMPLE', 'eyJhbGci', 'pass@host', 'dXNlcjpwYXNz', 'PRIVATE KEY', 'hunter2', 'hunter2', 'abcdefghijk1234', 'abc123'];
  bad.forEach((text, i) => assert.ok(!run('mira ' + text + ' listo', 300).includes(secretPart[i]), text));
  assert.equal(run('Terminé de editar la función de login', 300), 'Terminé de editar la función de login');
});
