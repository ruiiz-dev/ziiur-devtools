// What a click may open. Any program on this computer can post events, so nothing is trusted:
// only pages served by this computer, claude.ai artifacts and local files that just display.
const net = require('net');
const path = require('path');
const { tr } = require('./i18n');

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const FILES = new Set(['.html', '.htm', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.pdf']);

// Returns { kind, target, label } or null.
function check(preview, ownPort = 7777) {
  const target = preview && preview.target;
  if (typeof target !== 'string' || !target || target.length > 2000 || /[\x00-\x1f]/.test(target)) return null;
  if (preview.kind === 'url') {
    let url;
    try { url = new URL(target); } catch { return null; }
    if (url.username || url.password) return null;
    if (/^https?:$/.test(url.protocol) && LOCAL_HOSTS.has(url.hostname) && url.port !== String(ownPort)) {
      return { kind: 'url', target: url.href, label: url.host };
    }
    if (url.protocol === 'https:' && url.host === 'claude.ai' && /^\/(code\/)?artifact\/[\w-]+/.test(url.pathname)) {
      return { kind: 'url', target: url.href, label: tr('artifact') };
    }
    return null;
  }
  if (preview.kind === 'file') {
    // A drive letter only: a network path could send the owner's Windows login to another machine.
    // No second colon: that would name a hidden stream inside a file.
    if (!/^[A-Za-z]:[\\/]/.test(target) || target.slice(2).includes(':')) return null;
    const full = path.win32.normalize(target);
    if (!FILES.has(path.win32.extname(full).toLowerCase())) return null;
    return { kind: 'file', target: full, label: path.win32.basename(full).slice(0, 60) };
  }
  return null;
}

// False only for an address on this computer where nothing is listening, such as an example
// the AI merely wrote.
function alive(preview, timeoutMs = 300) {
  const ok = check(preview);
  const url = ok && ok.kind === 'url' ? new URL(ok.target) : null;
  if (!url || !LOCAL_HOSTS.has(url.hostname)) return Promise.resolve(Boolean(ok));
  return new Promise((resolve) => {
    const socket = net.connect({
      host: url.hostname.replace(/^\[|\]$/g, ''),
      port: Number(url.port) || (url.protocol === 'https:' ? 443 : 80),
    });
    const done = (answer) => { socket.destroy(); resolve(answer); };
    socket.setTimeout(timeoutMs, () => done(false));
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });
}

module.exports = { check, alive };
