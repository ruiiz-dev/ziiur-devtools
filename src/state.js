// Turns Claude Code hook events into what Ziiur shows. Adapted from claude-code-companion (MIT).
const { check } = require('./preview');
const { tr } = require('./i18n');

const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
const READ_TOOLS = new Set(['Read', 'Grep', 'Glob', 'LS']);
const SHELL_TOOLS = new Set(['Bash', 'PowerShell']);
const NEEDS_YOU_TYPES = new Set(['permission_prompt', 'elicitation_dialog', 'elicitation_url_dialog', 'agent_needs_input']);

const DONE_FOR_MS = 30 * 1000; // celebrates, then goes to sleep
const PREVIEW_MS = 5 * 60 * 1000; // how long something stays offered for review
const SILENT_MS = 10 * 60 * 1000; // a working session with no events is asleep
const WAITING_MS = 12 * 60 * 60 * 1000; // the owner may be away: keep asking
const NEWS_MAX = 50;
const HELPER_DONE_MS = 20 * 1000; // a finished sub-agent stays in the list a moment

// mcp__claude_ai_my-tools__get_ticket -> "my-tools"
function toolLabel(tool) {
  if (!tool.startsWith('mcp__')) return tool;
  return (tool.split('__')[1] || tr('aTool')).replace(/^claude_ai_/, '');
}

// Never includes command text or file contents. «generic» also leaves out every text that comes from the
// conversation or from an order (a file name, a command's description, a search): it is what «Show
// console details» off may still show.
function describe(evt, generic = false) {
  const tool = String(evt.tool_name || '');
  if (EDIT_TOOLS.has(tool)) {
    const p = generic ? '' : String((evt.tool_input && (evt.tool_input.file_path || evt.tool_input.notebook_path)) || '');
    const name = p.split(/[\\/]/).pop();
    return name ? tr('do.edit', name) : tr('do.editAny');
  }
  const detail = generic ? '' : String(evt.detail || '');
  if (tool === 'Read') {
    const name = generic ? '' : String((evt.tool_input && evt.tool_input.file_path) || '').split(/[\\/]/).pop();
    return name ? tr('do.read', name) : tr('do.readAny');
  }
  if (READ_TOOLS.has(tool)) return detail ? tr('do.search', detail) : tr('do.readAny');
  if (SHELL_TOOLS.has(tool)) return detail || tr('do.shell');
  if (tool === 'Agent') return detail ? tr('do.helper', detail) : tr('do.helperAny');
  if (tool === 'WebSearch') return detail ? tr('do.web', detail) : tr('do.webAny');
  if (tool.startsWith('mcp__')) return tr('do.mcp', toolLabel(tool));
  return tool ? tr('do.tool', tool) : tr('do.any');
}

// What kind of work it is, so Ziiur can act it out.
function actOf(tool) {
  if (EDIT_TOOLS.has(tool)) return 'edit';
  if (READ_TOOLS.has(tool)) return 'read';
  if (SHELL_TOOLS.has(tool)) return 'run';
  if (tool === 'WebSearch' || tool === 'WebFetch') return 'web';
  if (tool === 'Agent') return 'helper';
  return 'other';
}

// A session keeps its clock while it stays in the same group.
const groupOf = (mood) => (mood === 'thinking' || mood === 'working' ? 'busy' : mood);

function toStep(evt) {
  switch (evt.hook_event_name) {
    case 'SessionStart':
      return { mood: 'sleep', line: '' };
    case 'UserPromptSubmit':
      return { mood: 'thinking', line: tr('do.prompt') };
    case 'PreToolUse':
      if (evt.tool_name === 'AskUserQuestion') {
        return { mood: 'needs-you', line: tr('ask.question'), waitingFor: 'AskUserQuestion' };
      }
      return { mood: 'working', line: describe(evt), generic: describe(evt, true), act: actOf(String(evt.tool_name || '')) };
    case 'PostToolUse':
      return { mood: 'working', line: describe(evt), generic: describe(evt, true), act: actOf(String(evt.tool_name || '')) };
    case 'PostToolUseFailure':
      return evt.is_interrupt ? null : { mood: 'working', line: tr('do.failed', describe(evt)), generic: tr('do.failed', describe(evt, true)), act: 'fail' };
    case 'Notification': {
      const message = String(evt.message || '');
      const asked = /permission to use (.+?)\.?$/i.exec(message);
      const blocked = evt.notification_type ? NEEDS_YOU_TYPES.has(evt.notification_type) : Boolean(asked);
      if (!blocked) return null;
      if (asked) return { mood: 'needs-you', line: tr('ask.tool', toolLabel(asked[1])), waitingFor: asked[1] };
      if (evt.notification_type === 'permission_prompt') return { mood: 'needs-you', line: tr('ask.any') };
      return { mood: 'needs-you', line: tr('ask.answer') };
    }
    // Codex says it directly. Ziiur only watches: the owner still answers in Codex.
    case 'PermissionRequest': {
      const tool = String(evt.tool_name || '');
      return { mood: 'needs-you', line: tool ? tr('ask.tool', toolLabel(tool)) : tr('ask.any'), waitingFor: tool };
    }
    case 'Interrupt':
      return { mood: 'sleep', line: '' };
    case 'Stop':
      return { mood: 'done', line: tr('do.done') };
    default:
      return null;
  }
}

// While a session waits for the owner, helpers running in the background keep sending tool
// events. Only the answered tool, or the main conversation moving on, ends the wait.
function stillWaiting(session, evt) {
  if (!session || session.mood !== 'needs-you') return false;
  if (!/^(PreToolUse|PostToolUse|PostToolUseFailure)$/.test(evt.hook_event_name)) return false;
  if (!evt.agent_id) return false;
  return !(evt.hook_event_name !== 'PreToolUse' && evt.tool_name === session.waitingFor);
}

const ASLEEP = { mood: 'sleep', title: '', line: '', generic: '', project: '', task: '', say: '', why: '', act: '', since: 0, others: [], alert: false, waiting: 0, preview: '' };

function createStore() {
  const sessions = new Map();
  let current = ASLEEP;
  // Every console that has reported and not closed, for the list. Not part of display().
  const consoles = new Map();
  let seen = null; // the latest preview; its address never reaches the window
  // What happened, oldest first. Kept in memory only: it is gone when Ziiur closes.
  let news = [];
  let newsId = 0;
  // The tool calls that started and have not finished, per console, with the short description the hook
  // sent, so a permission notice (which carries none) can say what the tool is for. Memory only.
  const openCalls = new Map(); // session id -> [{ id, agent, tool, detail }]
  const OPEN_MAX = 40;

  function trackCall(id, evt) {
    const name = evt.hook_event_name;
    if (/^(UserPromptSubmit|Stop|Interrupt|SessionStart)$/.test(name) && !evt.agent_id) {
      openCalls.delete(id);
      return;
    }
    if (!/^(PreToolUse|PostToolUse|PostToolUseFailure)$/.test(name) || evt.tool_name === 'AskUserQuestion') return;
    const list = openCalls.get(id) || [];
    const call = { id: String(evt.tool_use_id || ''), agent: String(evt.agent_id || ''), tool: String(evt.tool_name || ''), detail: String(evt.detail || '') };
    if (name === 'PreToolUse') list.push(call);
    else {
      // The one that finished: by its id when the hook sent it, else the oldest of that agent and tool.
      const at = list.findIndex((c) => (call.id && c.id ? c.id === call.id : c.agent === call.agent && c.tool === call.tool));
      if (at >= 0) list.splice(at, 1);
    }
    openCalls.set(id, list.slice(-OPEN_MAX));
  }

  // The reason shown with a permission notice only when it is certain: the notice and an unfinished call
  // share the same tool_use_id. Counting, order or «the only one open» prove nothing (another order can
  // have ended, been forgotten with the console's prompt, or not started yet), so without the id there
  // is no reason: the notice says the tool and nothing more.
  function reasonFor(id, evt, tool) {
    const wanted = String(evt.tool_use_id || '');
    if (!wanted) return '';
    const same = (openCalls.get(id) || []).filter((c) => c.id === wanted && c.tool === tool);
    // Two open calls with the same id: it is not certain which one asks, so there is no reason.
    return same.length === 1 ? same[0].detail : '';
  }
  const failing = new Map(); // session id -> its entry for failures in this request
  // Sub-agents, only while the owner wants to see them. Memory only, never the request they got.
  const helpers = new Map(); // "session:agent" -> { session, type, line, pending, mood, since, at }
  let showHelpers = false;
  const helperName = (h) => (h.type ? tr('sub.name', h.type) : tr('sub.nameAny'));

  function trackHelper(id, evt, now) {
    const key = `${id}:${evt.agent_id}`;
    const h = helpers.get(key) || { session: id, type: '', line: tr('sub.start'), pending: '', mood: 'working', since: now, at: now };
    if (evt.agent_type) h.type = String(evt.agent_type).slice(0, 30);
    const name = evt.hook_event_name;
    if (name === 'SubagentStop') Object.assign(h, { mood: 'ended', line: tr('sub.end'), pending: '' });
    else if (/^(PreToolUse|PostToolUse|PostToolUseFailure)$/.test(name) && h.mood !== 'ended') {
      h.line = describe(evt);
      h.pending = name === 'PreToolUse' ? String(evt.tool_name || '') : '';
      if (h.mood === 'asking' && name !== 'PreToolUse') h.mood = 'working';
    }
    h.at = now;
    helpers.set(key, h);
  }

  function dropHelpers(id) {
    for (const [key, h] of helpers) if (h.session === id) helpers.delete(key);
  }

  // The alert says which sub-agent is asking when it can be told: the one whose tool is the
  // one waiting for permission. If it cannot be told, the alert stays as it was.
  function attribute(id, evt, step, now) {
    let h = null;
    if (evt.agent_id) h = helpers.get(`${id}:${evt.agent_id}`);
    else {
      const want = String(step.waitingFor || '').toLowerCase();
      const found = [...helpers.values()].filter((x) => x.session === id && x.mood === 'working' && want && x.pending.toLowerCase() === want);
      if (found.length === 1) [h] = found;
    }
    if (!h) return;
    h.mood = 'asking';
    h.at = now;
    step.line = step.waitingFor === 'AskUserQuestion'
      ? tr('sub.question', helperName(h))
      : step.waitingFor ? tr('sub.tool', helperName(h), toolLabel(step.waitingFor)) : tr('sub.any', helperName(h));
  }

  function note(type, session, now, data) {
    const entry = { id: ++newsId, type, session, project: '', task: '', line: '', label: '', count: 1, answered: false, read: false, ...data, at: now };
    news = [...news, entry].slice(-NEWS_MAX);
    return entry;
  }

  // A request that is no longer waiting: answered, or its console is gone.
  function settle(session) {
    for (const n of news) if (n.type === 'ask' && n.session === session) n.answered = true;
  }

  // Only real changes: a console that is still waiting or still done adds nothing.
  function chronicle(id, evt, step, before, now) {
    const c = consoles.get(id);
    const data = { project: c.project, task: c.task, line: step.line };
    if (evt.hook_event_name === 'UserPromptSubmit') failing.delete(id);
    if (step.mood === 'needs-you') {
      if (before !== 'needs-you') note('ask', id, now, data);
      return;
    }
    if (before === 'needs-you') settle(id);
    if (step.mood === 'done' && before !== 'done') {
      failing.delete(id);
      note('done', id, now, data);
    } else if (step.act === 'fail') {
      const earlier = failing.get(id);
      if (earlier && news.includes(earlier)) {
        news = [...news.filter((n) => n !== earlier), earlier];
        Object.assign(earlier, { line: step.line, count: earlier.count + 1, read: false, at: now });
      } else failing.set(id, note('fail', id, now, data));
    }
  }

  function offer(id, evt, offered, now) {
    seen = { ...offered, session: id, at: now };
    news = news.filter((n) => !(n.type === 'preview' && n.target === offered.target));
    note('preview', id, now, {
      project: [evt.project, evt.agent === 'codex' && 'Codex'].filter(Boolean).join(' · '),
      label: offered.label,
      kind: offered.kind,
      target: offered.target,
    });
  }

  // An opened preview is no longer pending anywhere.
  function opened(target) {
    news = news.filter((n) => !(n.type === 'preview' && n.target === target));
    if (seen?.target === target) seen = null;
  }

  function pick() {
    const all = [...sessions.values()];
    const waiting = all.filter((s) => s.mood === 'needs-you');
    const busy = all.filter((s) => s.mood === 'thinking' || s.mood === 'working');
    const done = all.filter((s) => s.mood === 'done');
    const pool = waiting.length ? waiting : busy.length ? busy : done;
    if (!pool.length) return seen ? { ...ASLEEP, mood: 'done', title: tr('title.review'), preview: seen.label } : ASLEEP;
    const s = pool.reduce((a, b) => (b.at >= a.at ? b : a));
    return {
      mood: s.mood,
      title: tr(`title.${s.mood}`),
      line: s.line,
      // The same line without anything that came from the conversation or an order.
      generic: s.generic ?? '',
      project: s.project,
      task: s.task,
      say: s.say,
      why: s.why || '',
      act: s.act || '',
      since: s.since,
      // The other consoles, those waiting for the owner first.
      others: all
        .filter((o) => o !== s)
        .sort((a, b) => (b.mood === 'needs-you') - (a.mood === 'needs-you') || b.at - a.at)
        .slice(0, 3)
        .map((o) => ({ mood: o.mood, project: o.project, line: o.line, generic: o.generic ?? '', since: o.since })),
      alert: s.mood === 'needs-you',
      waiting: waiting.length,
      preview: seen && s.mood !== 'needs-you' ? seen.label : '',
    };
  }

  function expire(now) {
    if (seen && now - seen.at >= PREVIEW_MS) seen = null;
    for (const [key, h] of helpers) {
      const limit = h.mood === 'ended' ? HELPER_DONE_MS : h.mood === 'asking' ? WAITING_MS : SILENT_MS;
      if (now - h.at >= limit) helpers.delete(key);
    }
    for (const [id, s] of sessions) {
      const limit = s.mood === 'needs-you' ? WAITING_MS : s.mood === 'done' ? DONE_FOR_MS : SILENT_MS;
      if (now - s.at >= limit) sessions.delete(id);
    }
  }

  // Keeps the same object while nothing visible changed, so callers can compare by reference.
  function refresh() {
    const next = pick();
    if (JSON.stringify(next) !== JSON.stringify(current)) current = next;
    return current;
  }

  function remember(id, evt, step, now) {
    const before = consoles.get(id) || {};
    const mood = step.mood === 'sleep' ? 'idle' : step.mood;
    consoles.set(id, {
      mood,
      line: step.line,
      project: [evt.project, evt.agent === 'codex' && 'Codex'].filter(Boolean).join(' · '),
      task: String(evt.task || before.task || ''),
      since: before.mood && groupOf(before.mood) === groupOf(mood) ? before.since : now,
      at: now,
    });
  }

  return {
    // Those waiting for the owner first. A busy one that went quiet says so.
    roster(now) {
      for (const [id, c] of consoles) if (now - c.at >= WAITING_MS) consoles.delete(id);
      const rank = { 'needs-you': 0, thinking: 1, working: 1, done: 2, quiet: 3, idle: 4 };
      return [...consoles]
        .map(([id, c]) => {
          const quiet = groupOf(c.mood) === 'busy' && now - c.at >= SILENT_MS;
          const subs = [...helpers.values()].filter((h) => h.session === id).sort((a, b) => b.since - a.since)
            .map(({ type, line, mood, since }) => ({ type, line, mood, since }));
          return { id, mood: quiet ? 'quiet' : c.mood, project: c.project, task: c.task, line: quiet ? '' : c.line, since: quiet ? c.at : c.since, helpers: subs, at: c.at };
        })
        .sort((a, b) => rank[a.mood] - rank[b.mood] || b.at - a.at)
        .map(({ at, ...c }) => c);
    },
    // Turned on or off by the owner. Off, nothing about sub-agents is kept.
    setHelpers(on) {
      showHelpers = Boolean(on);
      if (!showHelpers) helpers.clear();
      return refresh();
    },
    // Newest first. Addresses and paths stay here.
    news() {
      return news.map(({ target, kind, ...n }) => n).reverse();
    },
    newsItem(id) {
      return news.find((n) => n.id === id) || null;
    },
    readNews() {
      for (const n of news) n.read = true;
    },
    clearNews() {
      news = [];
      failing.clear();
      seen = null;
      return refresh();
    },
    reviewed(target) {
      opened(target);
      return refresh();
    },
    // A console that closed without saying goodbye.
    forget(id) {
      settle(id);
      dropHelpers(id);
      sessions.delete(id);
      consoles.delete(id);
      openCalls.delete(id);
      return refresh();
    },
    apply(evt, now) {
      const id = String(evt.session_id || 'unknown');
      if (evt.hook_event_name === 'UserPromptSubmit' && seen?.session === id) seen = null;
      if (showHelpers && evt.agent_id) trackHelper(id, evt, now);
      const offered = check(evt.preview);
      if (offered) offer(id, evt, offered, now);
      if (evt.hook_event_name === 'SessionEnd') {
        settle(id);
        dropHelpers(id);
        failing.delete(id);
        sessions.delete(id);
        consoles.delete(id);
        openCalls.delete(id);
      } else {
        trackCall(id, evt);
        const step = toStep(evt);
        if (step?.mood === 'needs-you' && step.waitingFor && step.waitingFor !== 'AskUserQuestion') {
          // Codex sends the description with the request; Claude's notice only has the tool's name.
          step.why = String(evt.detail || reasonFor(id, evt, step.waitingFor));
        }
        if (!step || stillWaiting(sessions.get(id), evt)) return refresh();
        if (showHelpers) {
          if (step.mood === 'needs-you') attribute(id, evt, step, now);
          else if (!evt.agent_id) {
            if (step.mood === 'done' || step.mood === 'sleep' || evt.hook_event_name === 'UserPromptSubmit') dropHelpers(id);
            else for (const h of helpers.values()) if (h.session === id && h.mood === 'asking') h.mood = 'working';
          }
        }
        step.generic ??= step.line; // lines that are already generic (a state, a tool's name)
        const moodBefore = consoles.get(id)?.mood;
        remember(id, evt, step, now);
        chronicle(id, evt, step, moodBefore, now);
        if (step.mood === 'sleep') sessions.delete(id);
        else {
          const before = sessions.get(id) || {};
          const fresh = evt.hook_event_name === 'UserPromptSubmit';
          sessions.set(id, {
            ...step,
            project: [evt.project, evt.agent === 'codex' && 'Codex'].filter(Boolean).join(' · '),
            task: String(evt.task || before.task || ''),
            say: String(evt.say || (fresh ? '' : before.say) || ''),
            since: !fresh && groupOf(before.mood) === groupOf(step.mood) ? before.since : now,
            at: now,
          });
        }
      }
      expire(now);
      return refresh();
    },
    tick(now) {
      expire(now);
      return refresh();
    },
    preview() {
      return seen;
    },
    display() {
      return current;
    },
    // The session behind the alert on screen, or null when nobody is waiting for the owner.
    asking() {
      let found = null;
      let at = -Infinity;
      for (const [id, s] of sessions) {
        if (s.mood === 'needs-you' && s.at >= at) [found, at] = [id, s.at];
      }
      return found;
    },
  };
}

module.exports = { createStore, describe, toStep, PREVIEW_MS, DONE_FOR_MS, SILENT_MS, WAITING_MS };
