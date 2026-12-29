// A small local diary of starts, exits and freezes, to find out why Ziiur closed. Only fixed event
// names and technical details: never anything about the consoles, nor error messages, which could
// carry a path or a text.
const fs = require('fs');

const MAX = 100 * 1024;
const CLOSED = 'cierre';

function createLog(file, now = () => new Date()) {
  function write(event, detail = '') {
    try {
      const extra = String(detail).replace(/\s+/g, ' ').slice(0, 200);
      fs.appendFileSync(file, `${now().toISOString()} ${event}${extra ? ` ${extra}` : ''}\n`);
    } catch {}
  }
  return {
    write,
    // Says whether the previous run ended without closing, and keeps only the recent half when big.
    // An update ends Ziiur by force: if the app was installed after the last note, that is why.
    start(version, installedAt = 0) {
      let old = '';
      try {
        old = fs.readFileSync(file, 'utf8');
        if (old.length > MAX) fs.writeFileSync(file, old.slice(-MAX / 2).replace(/^[^\n]*\n/, ''));
      } catch {}
      const last = old.trimEnd().split('\n').pop();
      const abrupt = Boolean(last) && last.split(' ')[1] !== CLOSED;
      const updated = abrupt && installedAt > Date.parse(last.split(' ')[0]);
      if (updated) write('actualizacion', 'se instalo otra vez');
      else if (abrupt) write('cierre-inesperado', 'la vez anterior no se cerro de forma normal');
      write('inicio', version);
      return abrupt && !updated;
    },
    close(reason) { write(CLOSED, reason); },
  };
}

// The kind of error and where in the code, without its message or its folders.
function describe(error) {
  const frames = String(error?.stack || '').split('\n').filter((l) => /^\s+at /.test(l)).join('\n');
  const spots = frames.match(/[^\\/\s(]+\.js:\d+/g) || [];
  return [error?.name || 'Error', error?.code, ...spots.slice(0, 3)].filter(Boolean).join(' ');
}

module.exports = { createLog, describe };
