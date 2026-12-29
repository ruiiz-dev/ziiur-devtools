// The menu's switches and what was already offered. Nothing about the consoles.
const fs = require('fs');
const { isVersion } = require('./updates');

const DEFAULTS = { muted: false, details: true, gravity: true, focus: false, welcomed: false, offeredStart: false, helpers: false, updates: false, toldVersion: '', language: 'auto' };
const LANGUAGES = ['auto', 'es', 'en'];

// Only the known switches, and only true or false. The language, only one of its three values; the version already announced, only a number.
function clean(data) {
  const out = { ...DEFAULTS };
  for (const key of Object.keys(DEFAULTS)) if (typeof DEFAULTS[key] === 'boolean' && typeof data?.[key] === 'boolean') out[key] = data[key];
  if (LANGUAGES.includes(data?.language)) out.language = data.language;
  if (isVersion(data?.toldVersion)) out.toldVersion = data.toldVersion;
  return out;
}

function load(file) {
  try {
    return clean(JSON.parse(fs.readFileSync(file, 'utf8')));
  } catch {
    return clean();
  }
}

// Written aside and then renamed, so a shutdown in the middle does not leave half a file.
function save(file, prefs) {
  try {
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(clean(prefs)));
    fs.renameSync(`${file}.tmp`, file);
    return true;
  } catch {
    return false;
  }
}

module.exports = { load, save, DEFAULTS };
