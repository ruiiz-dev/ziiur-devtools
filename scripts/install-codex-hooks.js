// Adds (or with --uninstall removes) Ziiur's hooks in Codex's hooks.json. Codex does not run
// them until the owner reviews and trusts them with /hooks.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { removeHooks } = require('./install-hooks');

// Codex always waits for SessionEnd and Interrupt, and allows them 3 seconds at most.
const EVENTS = ['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PermissionRequest', 'PostToolUse', 'Stop', 'Interrupt', 'SessionEnd'];
const WAITED = new Set(['Interrupt', 'SessionEnd']);
const COMMAND = `node "${path.join(__dirname, '..', 'hook', 'send.js').replace(/\\/g, '/')}" codex`;

function mergeCodexHooks(config, command) {
  const c = JSON.parse(JSON.stringify(config));
  c.hooks = c.hooks || {};
  for (const e of EVENTS) {
    const list = c.hooks[e] || [];
    if (!list.some((x) => (x.hooks || []).some((h) => h.command === command))) {
      const handler = { type: 'command', command, timeout: WAITED.has(e) ? 3 : 5 };
      if (!WAITED.has(e)) handler.async = true;
      list.push({ hooks: [handler] });
    }
    c.hooks[e] = list;
  }
  return c;
}

if (require.main === module) {
  const dir = process.env.CODEX_HOME || path.join(os.homedir(), '.codex');
  const file = path.join(dir, 'hooks.json');
  const raw = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  const before = raw ? JSON.parse(raw) : {};
  if (raw && !fs.existsSync(`${file}.ziiur-bak`)) fs.writeFileSync(`${file}.ziiur-bak`, raw);
  const uninstall = process.argv.includes('--uninstall');
  const after = uninstall ? removeHooks(before, COMMAND) : mergeCodexHooks(before, COMMAND);
  fs.writeFileSync(file, `${JSON.stringify(after, null, 2)}\n`);
  console.log(`${uninstall ? 'Removed' : 'Installed'} Ziiur hooks for Codex: ${file}`);
}

module.exports = { EVENTS, COMMAND, mergeCodexHooks };
