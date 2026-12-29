// Remembers, in memory only, which window holds each console, so a click can go there.
const path = require('path');
const { spawn } = require('child_process');
const readline = require('readline');

function startHelper() {
  return spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-File', path.join(__dirname, 'winhelper.ps1')], {
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'ignore'],
  });
}

function running(pid) {
  try {
    process.kill(pid, 0); // only asks whether it exists
    return true;
  } catch (e) {
    return e.code !== 'ESRCH';
  }
}

// Until the helper says it is ready (it takes some seconds), every request answers right away
// with nothing, and the next event of that console tries again.
function createWindows({ start = startHelper, timeoutMs = 700, retryMs = 5000, alive = running, settleMs = 15000 } = {}) {
  const owners = new Map(); // session id -> window process id
  const pending = new Map();
  const found = new Map(); // session id -> when its window was found
  const lasting = new Set(); // sessions whose process has outlived a hook
  let ready = false;
  let next = 0;
  let helper = null;
  let stopped = false;
  let retry = null;

  // A helper that dies or stops answering is replaced.
  function lost(dead) {
    if (stopped || retry || dead !== helper) return;
    ready = false;
    retry = setTimeout(() => { retry = null; launch(); }, retryMs);
    retry.unref?.();
  }

  function launch() {
    try {
      const child = start();
      helper = child;
      child.on('error', () => lost(child));
      child.on('exit', () => lost(child));
      child.stdin.on('error', () => lost(child));
      readline.createInterface({ input: child.stdout }).on('line', (line) => {
        if (line === 'ready') { ready = true; return; }
        const [id, answer] = line.split(' ');
        pending.get(id)?.(answer);
      });
    } catch {}
  }
  launch();

  function ask(verb, number, wait = timeoutMs) {
    if (!ready) return Promise.resolve(null);
    const id = String(++next);
    return new Promise((resolve) => {
      const timer = setTimeout(() => done(null), wait);
      const done = (answer) => {
        clearTimeout(timer);
        pending.delete(id);
        resolve(answer);
      };
      pending.set(id, done);
      helper.stdin.write(`${verb} ${id} ${number}\n`);
    });
  }

  return {
    // Must run while the hook that sent the event is still alive: its parents lead to the window.
    async locate(evt) {
      const session = String(evt.session_id || 'unknown');
      if (evt.hook_event_name === 'SessionEnd') { owners.delete(session); return false; }
      const pid = Number(evt.pid);
      if (owners.has(session) || !Number.isInteger(pid) || pid <= 0) return false;
      const owner = await ask('find', pid);
      if (!/^[1-9]\d*:\d+$/.test(owner || '')) return false;
      owners.set(session, owner);
      found.set(session, Date.now());
      lasting.delete(session);
      return true;
    },
    has: (session) => owners.has(session),
    // True when the process that held this console (its tab) is gone.
    closed(session) {
      const pid = Number(String(owners.get(session) || '').split(':')[1]);
      if (!(pid > 0)) return false;
      if (!alive(pid)) return lasting.has(session);
      // A process that dies at once says nothing about the tab: only a lasting one counts.
      if (Date.now() - found.get(session) >= settleMs) lasting.add(session);
      return false;
    },
    forget: (session) => owners.delete(session),
    count: () => owners.size,
    // 'ok', 'window' (open, but not its tab), 'flash' (Windows kept it behind), 'gone', or null
    // when there is nothing to open.
    async focus(session) {
      if (!owners.has(session)) return null;
      const wasReady = ready;
      const answer = await ask('focus', owners.get(session), 4000); // picking a tab is slower
      if (wasReady && answer === null) { // stuck: end it and start another
        const dead = helper;
        dead.kill();
        lost(dead);
      }
      if (answer === 'gone') owners.delete(session);
      return answer;
    },
    stop() {
      stopped = true;
      ready = false;
      clearTimeout(retry);
      helper?.kill();
    },
  };
}

module.exports = { createWindows };
