const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createGrip } = require('../src/grip');
const { createLog, describe } = require('../src/log');

test('a drag is lost only when the pointer leaves without its moves', () => {
  const g = createGrip();
  assert.equal(g.lost({ x: 900, y: 900 }, 9999), false); // nobody holds it
  g.touch({ x: 100, y: 100 }, 0);
  assert.equal(g.lost({ x: 105, y: 100 }, 60000), false); // held still for a long time
  assert.equal(g.lost({ x: 500, y: 100 }, 200), false); // a fast drag, its move is on the way
  assert.equal(g.lost({ x: 500, y: 100 }, 1000), true);
  g.touch({ x: 500, y: 100 }, 1000);
  assert.equal(g.lost({ x: 505, y: 100 }, 5000), false);
  g.release();
  assert.equal(g.lost({ x: 900, y: 900 }, 9999), false);
});

test('the log tells a normal exit from an abrupt one', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ziiur-log-'));
  const file = path.join(dir, 'registro.log');
  try {
    assert.equal(createLog(file).start('1'), false); // first run ever
    assert.equal(createLog(file).start('1'), true); // the first one never closed
    createLog(file).close('menu Salir');
    assert.equal(createLog(file).start('1'), false);
    assert.equal(createLog(file).start('1', Date.now() - 60000), true); // installed long before
    assert.equal(createLog(file).start('1', Date.now() + 1000), false); // ended by an update
    assert.match(fs.readFileSync(file, 'utf8'), / actualizacion /);
    fs.writeFileSync(file, 'x y\n'.repeat(60000));
    createLog(file).start('1');
    assert.ok(fs.statSync(file).size < 60 * 1024);
    createLog(path.join(dir, 'no', 'existe.log')).start('1'); // cannot write: carries on
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('an error is noted without its message', () => {
  const text = describe(new TypeError('clave secreta C:\\privado\\a.js:1'));
  assert.match(text, /^TypeError robust\.test\.js:\d+/);
  assert.ok(!text.includes('secreta') && !text.includes('a.js:1 '));
});
