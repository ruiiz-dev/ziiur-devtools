// Connects and disconnects Ziiur's hooks in Claude Code and Codex. It only touches the "hooks"
// section of their files, keeps a copy of each file before changing it, and never creates the
// folder of a program that is not installed.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { mergeHooks } = require('../scripts/install-hooks');
const { mergeCodexHooks } = require('../scripts/install-codex-hooks');

// One of Ziiur's own hooks: runs its hook script or its launcher.
const isZiiur = (command) => /ziiur/i.test(command) && /(send\.js|ziiur-hook\.cmd)/i.test(command);

// Takes out only Ziiur's handlers. Anything else in the same entry or event stays.
function stripZiiur(config) {
  const out = JSON.parse(JSON.stringify(config));
  for (const event of Object.keys(out.hooks || {})) {
    out.hooks[event] = (out.hooks[event] || [])
      .map((entry) => ({ ...entry, hooks: (entry.hooks || []).filter((h) => !isZiiur(String(h.command || ''))) }))
      .filter((entry) => entry.hooks.length);
    if (!out.hooks[event].length) delete out.hooks[event];
  }
  return out;
}

const hasZiiur = (config) => Object.values(config?.hooks || {}).some((list) =>
  (list || []).some((entry) => (entry.hooks || []).some((h) => isZiiur(String(h.command || '')))));

function nodeIsInstalled() {
  try {
    return spawnSync('node', ['-v'], { timeout: 3000, windowsHide: true }).status === 0;
  } catch {
    return false;
  }
}

// Without Node, the hook runs on Ziiur's own engine through a small launcher file.
function writeLauncher(file, exe, script) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `@echo off\r\nset ELECTRON_RUN_AS_NODE=1\r\n"${exe}" "${script}" %*\r\n`);
}

function writeJson(file, data) {
  fs.writeFileSync(`${file}.tmp`, `${JSON.stringify(data, null, 2)}\n`);
  fs.renameSync(`${file}.tmp`, file);
}

function createConnector({
  home = os.homedir(),
  codexHome = process.env.CODEX_HOME,
  hookFile,
  execPath = process.execPath,
  dataDir,
  hasNode = nodeIsInstalled,
} = {}) {
  const files = {
    claude: path.join(home, '.claude', 'settings.json'),
    codex: path.join(codexHome || path.join(home, '.codex'), 'hooks.json'),
  };
  const script = hookFile.replace(/\\/g, '/');

  function command(agent) {
    const suffix = agent === 'codex' ? ' codex' : '';
    if (hasNode()) return `node "${script}"${suffix}`;
    const launcher = path.join(dataDir, 'ziiur-hook.cmd');
    writeLauncher(launcher, execPath, script.replace(/\//g, '\\'));
    return `"${launcher.replace(/\\/g, '/')}"${suffix}`;
  }

  function read(file) {
    if (!fs.existsSync(file)) return { raw: '', json: {} };
    const raw = fs.readFileSync(file, 'utf8');
    return { raw, json: raw.trim() ? JSON.parse(raw) : {} };
  }

  function state(agent) {
    const file = files[agent];
    const found = fs.existsSync(path.dirname(file));
    try {
      return { found, connected: found && hasZiiur(read(file).json), problem: '' };
    } catch {
      return { found, connected: false, problem: 'unreadable' };
    }
  }

  return {
    files,
    status: () => ({ claude: state('claude'), codex: state('codex') }),
    // Whether Ziiur already listens to this event in that program.
    hasEvent(agent, event) {
      try {
        const list = read(files[agent]).json?.hooks?.[event] || [];
        return list.some((entry) => (entry.hooks || []).some((h) => isZiiur(String(h.command || ''))));
      } catch {
        return false;
      }
    },
    // { ok: true } or { ok: false, error: 'missing' | 'unreadable' | 'failed' }
    set(agent, on) {
      const file = files[agent];
      if (!file) return { ok: false, error: 'failed' };
      if (!fs.existsSync(path.dirname(file))) return on ? { ok: false, error: 'missing' } : { ok: true };
      if (!on && !fs.existsSync(file)) return { ok: true };
      try {
        const { raw, json } = read(file);
        if (raw) fs.writeFileSync(`${file}.ziiur-bak`, raw);
        const base = stripZiiur(json);
        const after = !on ? base : agent === 'codex' ? mergeCodexHooks(base, command(agent)) : mergeHooks(base, command(agent));
        writeJson(file, after);
        return { ok: true };
      } catch (e) {
        return { ok: false, error: e instanceof SyntaxError ? 'unreadable' : 'failed' };
      }
    },
  };
}

module.exports = { createConnector, stripZiiur, hasZiiur, isZiiur };
