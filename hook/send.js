// Claude Code hook: tells Ziiur what is happening, on this computer only (127.0.0.1).
// Must never slow or break Claude: silent, bounded to ~1 s, always exits 0.
// Adapted from claude-code-companion (MIT).
const fs = require('fs');
const http = require('http');
const path = require('path');

const TAIL_BYTES = 256 * 1024;
const SECRETS = [
  /\b(?:sk|pk|rk|ghp|gho|ghs|github_pat|xox[abp])[-_][A-Za-z0-9_-]{8,}/g,
  /\bBearer\s+\S+/gi,
  /\b(?:password|passwd|pwd|contraseña|clave|token|secret|api[_-]?key)\s*[:=]\s*\S+/gi,
  /\b(?:password|passwd|contraseña|clave|token|secret)\s+(?:es|is|:)?\s*\S+/gi,
  /\b(?:AKIA|ASIA)[A-Z0-9]{12,}/g,
  /\beyJ[\w-]{5,}\.[\w-]{5,}\.?[\w-]*/g,
  /\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@]+:[^\s@]+@\S+/gi,
  /\b(?:Basic|Bearer|Token)\s+[A-Za-z0-9+/=._-]{8,}/g,
  /-----BEGIN [A-Z ]*(?:PRIVATE KEY|CERTIFICATE)-----[\s\S]*?(?:-----END [A-Z ]*-----|$)/g,
  /[\w.+-]+@[\w-]+\.[\w.-]+/g,
  /\b[A-Za-z0-9_+=-]{32,}/g,
];

// One short readable line: no code blocks, no markdown, nothing that looks like a key.
// `names` keeps long plain names (a tool, a file) that the catch-all long-token rule would hide, but
// still removes every other kind of secret and clips the length.
function clip(value, max, names = false) {
  let text = String(value || '').slice(0, 4000)
    .replace(/```[\s\S]*?(```|$)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*`#>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  for (const pattern of names ? SECRETS.slice(0, -1) : SECRETS) text = text.replace(pattern, '•••');
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

// An id or a name that Ziiur uses as a key: the same secret filter and a length limit.
const ident = (value, max = 80) => clip(value, max, true).replace(/\s+/g, '_');

// The last thing Claude wrote in this turn, read from the end of the console's local transcript.
function lastSaid(file) {
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    const { size } = fs.fstatSync(fd);
    const buf = Buffer.alloc(Math.min(size, TAIL_BYTES));
    fs.readSync(fd, buf, 0, buf.length, size - buf.length);
    const lines = buf.toString('utf8').split('\n');
    for (let i = lines.length - 1; i >= 0; i--) {
      let entry;
      try { entry = JSON.parse(lines[i]); } catch { continue; }
      // Claude Code keeps {type, message}; Codex keeps {type: 'response_item', payload: message}.
      const codex = entry.type === 'response_item' && entry.payload && entry.payload.type === 'message';
      const message = codex ? entry.payload : entry.message;
      if (entry.isSidechain || !message) continue;
      const who = codex ? message.role : entry.type;
      const blocks = Array.isArray(message.content) ? message.content : [];
      // Stop at the owner's message, so an older turn is never shown as current.
      if (who === 'user' && !blocks.some((b) => b.type === 'tool_result')) return '';
      if (who !== 'assistant') continue;
      const said = blocks.filter((b) => b.type === 'text' || b.type === 'output_text').map((b) => b.text).join(' ').trim();
      if (said) return said;
    }
  } catch {
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
  return '';
}

const LOCAL_URL = /https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?(?:\/[^\s"'<>()[\]{}\\|*]*)?/gi;
const ARTIFACT_URL = /https:\/\/claude\.ai\/(?:code\/)?artifact\/[\w-]+/gi;
const SHOWABLE = /\.(html?|png|jpe?g|gif|webp|pdf)$/i;
const BROWSER_TOOL = /^mcp__(Claude_Browser|claude-in-chrome)__(navigate|preview_start|tabs_create)/;

function lastUrl(text, patterns) {
  let found = null;
  let at = -1;
  for (const pattern of patterns) {
    for (const m of String(text || '').matchAll(pattern)) {
      const url = m[0].replace(/[.,;:!?]+$/, '').replace(new RegExp(String.fromCharCode(96) + '+$'), '');
      if (/:7777(\/|$)/.test(url)) continue; // Ziiur itself
      if (m.index > at) [found, at] = [url, m.index];
    }
  }
  return found ? { kind: 'url', target: found } : undefined;
}

const COMMAND_MS = 2 * 60 * 1000; // a file a command just made
const TURN_MS = 10 * 60 * 1000; // a file the final answer talks about
// A quoted path (it may have spaces) or a bare one.
const QUOTE = String.fromCharCode(96);
const PATH_IN_TEXT = new RegExp(
  '["\'' + QUOTE + ']([^"\'' + QUOTE + '\\r\\n]{1,300}?\\.(?:html?|png|jpe?g|gif|webp|pdf))["\'' + QUOTE + ']' +
  '|([^\\s"\'' + QUOTE + '<>|*?=(),;\\[\\]]{1,300}\\.(?:html?|png|jpe?g|gif|webp|pdf))(?![\\w-]|\\.\\w)', 'gi');

// The newest file named in the text that really exists and changed a moment ago, so old files
// that are only read or listed are not offered.
function freshFile(text, cwd, maxAge) {
  const names = [...String(text || '').slice(-20000).matchAll(PATH_IN_TEXT)].map((m) => m[1] || m[2]).slice(-30);
  let best;
  let newest = 0;
  for (let name of names) {
    name = name.replace(/^\/([a-z])\//i, '$1:/'); // Git Bash: /c/Users
    if (/^[\\/]{2}/.test(name) || /[\\/]node_modules[\\/]/.test(name)) continue; // never touch the network
    const full = path.resolve(String(cwd || '.'), name);
    try {
      const info = fs.statSync(full);
      if (info.isFile() && Date.now() - info.mtimeMs <= maxAge && info.mtimeMs >= newest) {
        newest = info.mtimeMs;
        best = { kind: 'file', target: full };
      }
    } catch {}
  }
  return best;
}

// Something the owner can open to review. The one case where a full address or path is sent,
// only to Ziiur on this computer, which checks it again and keeps it in memory. Commands and
// their output are searched here for a new file's path; their text is never sent.
function findPreview(input, said) {
  const ti = input.tool_input || {};
  const tool = String(input.tool_name || '');
  if (input.hook_event_name === 'Stop') return lastUrl(said, [LOCAL_URL, ARTIFACT_URL]) || freshFile(said, input.cwd, TURN_MS);
  if (input.hook_event_name !== 'PostToolUse') return undefined;
  if (tool === 'Artifact') {
    const action = ti.action || 'publish';
    return action === 'publish' || action === 'open' ? lastUrl(JSON.stringify(input.tool_response), [ARTIFACT_URL]) : undefined;
  }
  if (BROWSER_TOOL.test(tool)) return lastUrl(ti.url, [LOCAL_URL]);
  if (tool === 'Bash' || tool === 'PowerShell') {
    const output = input.tool_response && (input.tool_response.stdout || input.tool_response.output);
    return freshFile(`${ti.command || ''}\n${output || ''}`, input.cwd, COMMAND_MS);
  }
  let file = /^(Write|Edit|MultiEdit)$/.test(tool) ? ti.file_path : '';
  if (tool === 'apply_patch') file = (/^\*\*\* Add File: (.+)$/m.exec(String(ti.command || '')) || [])[1];
  file = String(file || '').trim();
  if (!SHOWABLE.test(file) || /[\\/]node_modules[\\/]/.test(file)) return undefined;
  return { kind: 'file', target: path.resolve(String(input.cwd || '.'), file) };
}

// Only what Ziiur shows: the start of the request, the tool's own description and what Claude
// said. Never commands, file contents or tool results (a preview's address or path is the one
// thing taken from them). It stays on this computer.
function buildPayload(input, agent) {
  const ti = input.tool_input || {};
  const toolInput = {};
  if (ti.file_path) toolInput.file_path = clip(path.basename(String(ti.file_path)), 120, true);
  if (ti.notebook_path) toolInput.notebook_path = clip(path.basename(String(ti.notebook_path)), 120, true);
  // Codex edits files with a patch. Only the first file's name leaves the patch.
  let toolName = input.tool_name;
  if (toolName === 'apply_patch') {
    toolName = 'Edit';
    const file = /^\*\*\* (?:Add|Update|Delete) File: (.+)$/m.exec(String(ti.command || ''));
    if (file) toolInput.file_path = clip(path.basename(file[1].trim()), 120, true);
  }
  const event = input.hook_event_name;
  const prompt = event === 'UserPromptSubmit' ? String(input.prompt || '').trim() : '';
  let say = '';
  let full = '';
  if (!input.agent_id && event !== 'UserPromptSubmit' && event !== 'SessionStart') {
    full = (event === 'Stop' && input.last_assistant_message) || (input.transcript_path ? lastSaid(input.transcript_path) : '');
    say = full;
  }
  return {
    hook_event_name: event === undefined ? undefined : ident(event, 40),
    // Only whether a failure was an interruption. The error text is never sent.
    is_interrupt: input.is_interrupt === true,
    // Messages that start with a tag are automatic notices, not the owner's request.
    task: prompt.startsWith('<') ? '' : clip(prompt, 90),
    detail: clip(ti.description || ti.pattern || ti.query, 80),
    say: clip(say, 170),
    preview: input.agent_id ? undefined : findPreview(input, full),
    session_id: input.session_id === undefined ? undefined : ident(input.session_id),
    agent_id: input.agent_id === undefined ? undefined : ident(input.agent_id),
    tool_use_id: ident(String(input.tool_use_id || '').replace(/[^\w-]/g, '')) || undefined,
    agent_type: clip(input.agent_type, 30),
    tool_name: toolName === undefined ? undefined : ident(toolName),
    agent: agent === 'codex' ? 'codex' : undefined,
    pid: process.pid, // its parents lead to the console's window
    tool_input: toolInput,
    notification_type: input.notification_type === undefined ? undefined : ident(input.notification_type, 40),
    message: input.message === undefined ? undefined : clip(input.message, 200, true),
    project: input.cwd ? clip(path.basename(String(input.cwd)), 80, true) : '',
  };
}

function main() {
  setTimeout(() => process.exit(0), 1200).unref();
  const chunks = [];
  process.stdin.on('data', (c) => chunks.push(c));
  process.stdin.on('error', () => process.exit(0));
  process.stdin.on('end', () => {
    let input;
    try {
      input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      process.exit(0);
    }
    const body = JSON.stringify(buildPayload(input || {}, process.argv[2]));
    const req = http.request(
      {
        host: '127.0.0.1',
        port: 7777,
        path: '/event',
        method: 'POST',
        headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) },
      },
      (res) => {
        res.resume();
        res.on('end', () => process.exit(0));
      },
    );
    req.setTimeout(1000, () => req.destroy());
    req.on('error', () => process.exit(0));
    req.end(body);
  });
}

if (require.main === module) main();

module.exports = { buildPayload, clip, lastSaid };
