// New version notice. Off unless the owner turns it on; it is the only thing here that uses the internet.
// It reads the public list of releases on GitHub and sends nothing about the owner or the consoles.
// It never downloads or installs: it only says there is a version, and a click opens its page.
const LIST = 'https://api.github.com/repos/ruiiz-dev/ziiur-devtools/releases?per_page=20';
const PAGE = 'https://github.com/ruiiz-dev/ziiur-devtools/releases/tag/v';
const VERSION = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;
const DAY = 24 * 60 * 60 * 1000;

const isVersion = (v) => typeof v === 'string' && VERSION.test(v);

function newer(a, b) {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number));
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

// The newest version above the current one. Test versions only count while there is no final one.
function pick(releases, current) {
  if (!Array.isArray(releases) || !isVersion(current)) return '';
  const valid = releases
    .filter((r) => r && r.draft === false && typeof r.tag_name === 'string' && isVersion(r.tag_name.replace(/^v/, '')))
    .map((r) => ({ version: r.tag_name.replace(/^v/, ''), final: r.prerelease === false }));
  const pool = valid.some((r) => r.final) ? valid.filter((r) => r.final) : valid;
  return pool.map((r) => r.version).filter((v) => newer(v, current)).reduce((top, v) => (!top || newer(v, top) ? v : top), '');
}

// Built here from three numbers: nothing from the answer decides which page opens.
const pageOf = (version) => (isVersion(version) ? PAGE + version : '');

function createUpdates({ current, enabled, onFound, get = fetch, now = Date.now }) {
  let last = 0;
  let found = '';

  // Resolves to the new version, '' if there is none, or null if it could not ask or was turned off.
  async function check() {
    if (!enabled()) return null;
    last = now();
    try {
      const res = await get(LIST, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'ziiur-devtools' }, signal: AbortSignal.timeout(10000) });
      if (!res.ok) return null;
      const version = pick(await res.json(), current);
      if (!enabled()) return null;
      found = version;
      if (version) onFound(version);
      return version;
    } catch {
      return null;
    }
  }

  return {
    check,
    // Called often; it asks at most once a day.
    tick: () => (enabled() && now() - last >= DAY ? check() : null),
    found: () => (enabled() && found) || '',
  };
}

module.exports = { createUpdates, pick, pageOf, isVersion, LIST };
