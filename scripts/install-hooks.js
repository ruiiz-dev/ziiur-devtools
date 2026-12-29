// Adds (or with --uninstall removes) Ziiur's hooks in ~/.claude/settings.json. Touches only
// "hooks": permission rules stay as they are. Adapted from claude-code-companion (MIT).
const fs = require('fs');
const os = require('os');
const path = require('path');

const EVENTS = ['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'PostToolUseFailure', 'Notification', 'Stop', 'SessionEnd', 'SubagentStart', 'SubagentStop'];
const COMMAND = `node "${path.join(__dirname, '..', 'hook', 'send.js').replace(/\\/g, '/')}"`;
// The earlier one-off popup, replaced by Ziiur so the owner is not warned twice.
const REPLACED = 'ziiur-aviso.ps1';

const has = (entry, test) => (entry.hooks || []).some((h) => test(String(h.command || '')));

function mergeHooks(settings, command) {
  const s = JSON.parse(JSON.stringify(settings));
  s.hooks = s.hooks || {};
  for (const e of EVENTS) {
    const list = (s.hooks[e] || []).filter((x) => !has(x, (c) => c.includes(REPLACED)));
    if (!list.some((x) => has(x, (c) => c === command))) {
      const entry = { hooks: [{ type: 'command', command, timeout: 5, async: true }] };
      if (e.includes('ToolUse')) entry.matcher = '*';
      list.push(entry);
    }
    s.hooks[e] = list;
  }
  return s;
}

function removeHooks(settings, command) {
  const s = JSON.parse(JSON.stringify(settings));
  for (const e of Object.keys(s.hooks || {})) {
    s.hooks[e] = s.hooks[e].filter((x) => !has(x, (c) => c === command));
    if (!s.hooks[e].length) delete s.hooks[e];
  }
  return s;
}

if (require.main === module) {
  const file = path.join(os.homedir(), '.claude', 'settings.json');
  const raw = fs.readFileSync(file, 'utf8');
  const before = JSON.parse(raw);
  fs.writeFileSync(`${file}.ziiur-bak`, raw);
  const uninstall = process.argv.includes('--uninstall');
  const after = uninstall ? removeHooks(before, COMMAND) : mergeHooks(before, COMMAND);
  fs.writeFileSync(file, `${JSON.stringify(after, null, 2)}\n`);
  console.log(`${uninstall ? 'Removed' : 'Installed'} Ziiur hooks`);
}

module.exports = { EVENTS, COMMAND, mergeHooks, removeHooks };
