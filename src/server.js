// Local-only HTTP endpoint that hook/send.js posts Claude Code events to.
const http = require('http');
const { alive } = require('./preview');

const MAX_BODY = 64 * 1024;

function startServer({ store, onDisplay, locate = async () => false, port = 7777, host = '127.0.0.1' }) {
  const server = http.createServer((req, res) => {
    // A web page can point its own name at this computer (DNS rebinding) and then read us as if
    // it were local. Its requests carry its own name in Host, so only our own names pass.
    const name = String(req.headers.host || '').replace(/:\d+$/, '').toLowerCase();
    if (!['127.0.0.1', 'localhost', '[::1]'].includes(name)) {
      res.writeHead(403);
      return res.end();
    }
    // Browsers always send Origin on writes and Sec-Fetch-Site on everything; this server is only for
    // local programs, so before any route answers (GET /state included) it refuses a request with an
    // Origin, and one whose Sec-Fetch-Site is anything but «same-origin» or «none». «none» is what a
    // browser sends when a person types the address by hand: that is the person, not a web page.
    if (req.headers.origin || (req.headers['sec-fetch-site'] !== undefined && !['same-origin', 'none'].includes(String(req.headers['sec-fetch-site']).toLowerCase()))) {
      res.writeHead(403);
      return res.end();
    }
    if (req.method === 'GET' && req.url === '/state') {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify(store.display()));
    }
    if (req.method !== 'POST' || req.url !== '/event') {
      res.writeHead(404);
      return res.end();
    }
    if (!String(req.headers['content-type'] || '').startsWith('application/json')) {
      res.writeHead(415);
      return res.end();
    }
    let size = 0;
    const chunks = [];
    let tooBig = false;
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) tooBig = true;
      else chunks.push(c);
    });
    req.on('end', async () => {
      if (tooBig) {
        res.writeHead(413);
        return res.end();
      }
      let evt;
      try {
        evt = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch {
        res.writeHead(400);
        return res.end();
      }
      if (!evt || typeof evt !== 'object') {
        res.writeHead(400);
        return res.end();
      }
      if (evt.preview && !(await alive(evt.preview))) delete evt.preview;
      const before = store.display();
      const after = store.apply(evt, Date.now());
      if (after !== before) onDisplay(after);
      // Answer after looking: the hook waits for this, so its parent processes are still there.
      if (await locate(evt).catch(() => false)) onDisplay(store.display());
      res.writeHead(204);
      res.end();
    });
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.off('error', reject);
      resolve(server);
    });
  });
}

module.exports = { startServer };
