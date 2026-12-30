// Paints what the main process says: pose, bubble and chime. Drag to move, right click for options.
const { tr, setLang } = window.ZiiurTexts;
const { lineFor } = window.ZiiurShown;
const $ = (id) => document.getElementById(id);
const MOODS = ['sleep', 'thinking', 'working', 'needs-you', 'done'];

let muted = false;
let lastAsk = '';
let audio;
let drag = null;
let interactive = false;

const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (v, max) => Math.max(-max, Math.min(max, v));
let mood = 'sleep';
let lastLine = '';
let details = true; // «Show console details»: off, only the generic line is shown
let wentLine = ""; // a notice about a click that did not open the console, until it expires
let nag;
let reaction;
let clicks = [];
let lastAct = '';
let shown = {};
let focusOn = false; // only interrupt when a console needs the owner

MOODS.forEach((m) => (new Image().src = `../assets/${m}.png`)); // no flicker when the pose changes

const t = (...steps) => steps.map((transform) => ({ transform }));
const MOVES = {
  enter: [t('scale(.8,1.15)', 'scale(1.12,.88)', 'scale(.97,1.04)', 'none'), 450],
  jump: [t('none', 'scale(1.12,.86)', 'translateY(-24px) scale(.94,1.08)', 'scale(1.1,.9)', 'none'), 550],
  land: [t('none', 'scale(1.18,.8)', 'scale(.93,1.08)', 'scale(1.04,.96)', 'none'), 420],
  hop: [t('none', 'scale(1.08,.9)', 'translateY(-14px) rotate(-4deg)', 'scale(1.06,.93)', 'none'), 600],
  look: [t('none', 'rotate(-7deg) translateX(-5px)', 'rotate(-7deg) translateX(-5px)', 'rotate(7deg) translateX(5px)', 'rotate(7deg) translateX(5px)', 'none'), 2200],
  stretch: [t('none', 'scale(1.07,.9)', 'scale(.9,1.14)', 'scale(.9,1.14) rotate(2deg)', 'none'), 1500],
  wiggle: [t('none', 'skewX(6deg)', 'skewX(-6deg)', 'skewX(4deg)', 'skewX(-3deg)', 'none'), 800],
  tap: [t('none', 'translateY(-6px) rotate(3deg)', 'none'), 260],
  shake: [t('none', 'rotate(-9deg)', 'rotate(8deg)', 'rotate(-6deg)', 'rotate(4deg)', 'none'), 600],
  dizzy: [t('none', 'rotate(-16deg)', 'rotate(14deg)', 'rotate(-11deg)', 'rotate(8deg)', 'rotate(-4deg)', 'none'), 1300],
};

// Animations started from JS ignore the CSS reduced-motion rule, so check it here.
function react(name) {
  if (calm.matches) return;
  reaction?.cancel();
  const [frames, duration] = MOVES[name];
  reaction = $('react').animate(frames, { duration, easing: 'ease-out' });
}

function burst(symbol, count) {
  if (calm.matches) return;
  for (let i = 0; i < count; i++) {
    const p = document.createElement('span');
    p.textContent = symbol;
    p.style.left = `${20 + Math.random() * 60}%`;
    $('fx').append(p);
    p.animate(
      [
        { opacity: 0, transform: 'translate(0, 10px) scale(.5)' },
        { opacity: 1, offset: 0.2 },
        { opacity: 0, transform: `translate(${(Math.random() - 0.5) * 70}px, -70px) scale(1.2)` },
      ],
      { duration: 900, delay: i * 70, fill: 'both' },
    ).onfinish = () => p.remove();
  }
}

function lean(deg) {
  $('lean').style.transform = deg ? `rotate(${deg}deg)` : '';
}

// A short click plays with Ziiur; three quick ones make it dizzy.
function poke() {
  const now = Date.now();
  clicks = [...clicks.filter((c) => now - c < 1200), now];
  if (clicks.length >= 3) {
    clicks = [];
    react('dizzy');
    burst('✦', 5);
  } else if (mood === 'sleep') {
    react('shake');
    burst('?', 1);
  } else {
    react('jump');
    burst('♥', 3);
  }
}

// Small gestures at random moments, so it does not repeat the same loop all the time.
function idle() {
  const free = !drag && reaction?.playState !== 'running';
  if (free && !focusOn && ['thinking', 'working', 'done'].includes(mood)) {
    const moves = ['hop', 'look', 'stretch', 'wiggle'];
    react(moves[Math.floor(Math.random() * moves.length)]);
  }
  setTimeout(idle, 6000 + Math.random() * 9000);
}
setTimeout(idle, 8000);

function elapsed(since) {
  const seconds = Math.max(0, Math.floor((Date.now() - since) / 1000));
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

// Repainted every second: how long each console has been working or waiting.
function paintTimes() {
  const timed = shown.since && ['thinking', 'working', 'needs-you'].includes(shown.mood);
  const time = timed ? tr(shown.mood === 'needs-you' ? 'time.waiting' : 'time.busy', elapsed(shown.since)) : '';
  $('project').textContent = [shown.project && tr('project', shown.project), time].filter(Boolean).join(' · ');
  [...$('others').children].forEach((item, i) => {
    const o = shown.others[i];
    item.lastChild.textContent = o.mood === 'done' ? tr('time.done') : elapsed(o.since);
  });
}
setInterval(paintTimes, 1000);

function startNag() {
  clearInterval(nag);
  nag = setInterval(() => { react('shake'); burst('!', 2); }, 20000);
}

function animateDisplay(next, line) {
  if (next !== mood) {
    mood = next;
    clearInterval(nag);
    const quiet = focusOn && next !== 'needs-you';
    if (!quiet) react(next === 'done' ? 'jump' : next === 'needs-you' ? 'shake' : 'enter');
    if (next === 'done' && !quiet) burst('✦', 8);
    if (next === 'needs-you') {
      burst('!', 3);
      if (!focusOn) startNag();
    }
    if (next !== 'sleep' && !quiet && !calm.matches) {
      $('bubble').animate(
        [
          { opacity: 0, transform: 'translateY(12px) scale(.85)' },
          { opacity: 1, transform: 'translateY(-3px) scale(1.03)', offset: 0.7 },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 320, easing: 'ease-out' },
      );
    }
  } else if (line !== lastLine && !focusOn) {
    react('tap');
  }
  lastLine = line;
}

function chime() {
  try {
    audio = audio || new AudioContext();
    const t = audio.currentTime;
    [880, 1320].forEach((f, i) => {
      const o = audio.createOscillator();
      const g = audio.createGain();
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + i * 0.15);
      g.gain.exponentialRampToValueAtTime(0.25, t + i * 0.15 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.15 + 0.15);
      o.connect(g).connect(audio.destination);
      o.start(t + i * 0.15);
      o.stop(t + i * 0.15 + 0.16);
    });
  } catch {}
}

// The bubble's line: a notice about a click that did not work, else what the work is, as much as the
// owner allowed. The same notice also goes to the panel, because the panel hides the bubble.
function paintLine() {
  $('line').textContent = wentLine || lineFor(shown, details);
  $('went').textContent = wentLine;
}

// Everything in the bubble that came from the conversation or an order. With «Show console details»
// off none of it is written to the page at all (not just hidden), so nothing can be read or announced.
function paintDetails() {
  const d = shown;
  $('bubble').dataset.hint = d.canGo ? tr('hint.go') : d.canSee ? (details ? tr('hint.see', d.preview) : tr('hint.seeAny')) : '';
  $('task').textContent = details && d.task ? tr('task', d.task) : '';
  $('why').textContent = details && d.why ? tr('ask.why', d.why) : '';
  $('say').textContent = details && d.say ? `“${d.say}”` : '';
  $('others').replaceChildren(
    ...(d.others || []).map((o) => {
      const item = document.createElement('li');
      item.className = o.mood; // colours its dot
      const what = document.createElement('span');
      what.textContent = `${o.project || tr('otherConsole')}: ${lineFor(o, details)}`;
      item.append(what, document.createElement('span'));
      return item;
    }),
  );
}

window.companion.onDisplay((d) => {
  const next = MOODS.includes(d.mood) ? d.mood : 'sleep';
  document.body.className = next;
  document.body.classList.toggle('can-go', Boolean(d.canGo));
  document.body.classList.toggle('can-see', Boolean(d.canSee));
  // Redraw only when the pose changes, so a new task line does not restart the loops.
  if ($('char').dataset.pose !== next) {
    drawRig($('char'), next);
    $('char').dataset.pose = next;
  }
  const act = d.act || '';
  $('char').dataset.act = act;
  const failed = act === 'fail' && (lastAct !== 'fail' || d.line !== lastLine);
  lastAct = act;
  animateDisplay(next, d.line);
  if (failed && !focusOn) {
    react('shake');
    burst('✗', 3);
  }
  shown = { ...d, mood: next, others: d.others || [] };
  $('title').textContent = d.waiting > 1 ? tr('title.sessions', d.title, d.waiting) : d.title;
  paintLine();
  paintDetails();
  paintTimes();
  // Sounds once per new request, not on every repaint.
  const ask = d.alert ? `${d.line}|${d.project}|${d.waiting}` : '';
  if (ask && ask !== lastAsk && !muted) chime();
  lastAsk = ask;
});
// Texts that never change on their own. The rest is painted again with the next message.
window.companion.onLanguage((lang) => {
  setLang(lang);
  document.documentElement.lang = lang;
  $('panel').setAttribute('aria-label', tr('panel.name'));
  $('panel-close').setAttribute('aria-label', tr('panel.close'));
  $('panel-memory').textContent = tr('panel.memory');
  $('news-clear').textContent = tr('panel.clear');
  $('ziiur').title = tr('ziiur.tip');
  painted = '';
  paintPanel();
});
window.companion.onMute((m) => (muted = m));
// On <html>, like "discreet". In focus mode an alert shows and sounds once, without insisting.
window.companion.onFocusMode((on) => {
  focusOn = on;
  document.documentElement.classList.toggle('focus', on);
  clearInterval(nag);
  if (!on && mood === 'needs-you') startNag();
  paintPanel();
});

// The panel: the list of consoles and what happened meanwhile. It takes the bubble's place.
let consoles = [];
let news = [];
let missed = 0;
let view = 'consoles';
let painted = '';

const unread = () => news.filter((n) => !n.read).length;

// News counts as read once the owner leaves that view, so the new ones stay marked while there.
function leaveNews() {
  if (!$('panel').hidden && view === 'news' && unread()) window.companion.readNews();
}

function showPanel(open, next = view) {
  if (!open || next !== 'news') leaveNews();
  view = next;
  $('panel').hidden = !open;
  document.documentElement.classList.toggle('panel-open', open);
  painted = '';
  paintPanel();
}

function newsTitle(n) {
  if (n.type === 'ask') return tr(n.answered ? 'news.answered' : 'news.ask');
  if (n.type === 'done') return tr('news.done');
  if (n.type === 'fail') return n.count > 1 ? tr('news.failN', n.count) : tr('news.fail1');
  return tr('news.preview');
}

function makeRow({ className, name, state, details, enabled, tip, onClick }) {
  const item = document.createElement('li');
  const row = document.createElement('button');
  row.type = 'button';
  row.className = `row ${className}`;
  row.disabled = !enabled;
  row.title = tip;
  const add = (cls, text) => {
    if (!text) return;
    const span = document.createElement('span');
    span.className = cls;
    span.textContent = text;
    row.append(span);
  };
  add('row-name', name);
  add('row-state', `${state}${enabled ? ' →' : ''}`);
  for (const text of details) add('row-detail', text);
  row.addEventListener('click', onClick);
  item.append(row);
  return item;
}

const consoleRow = (c) => makeRow({
  className: c.mood,
  name: c.project || tr('console'),
  state: `${tr(`state.${c.mood}`)} · ${c.when}`,
  details: details ? [c.task && tr('task', c.task), c.mood === 'done' ? '' : c.line] : [],
  enabled: c.canGo,
  tip: tr(c.canGo ? 'row.go' : 'row.lost'),
  onClick: () => window.companion.goTo(c.id),
});

const helperRow = (h) => makeRow({
  className: `helper ${h.mood === 'asking' ? 'needs-you' : h.mood}`,
  name: h.type ? tr('sub.name', h.type) : tr('sub.nameAny'),
  state: `${tr(`state.${h.mood}`)} · ${h.when}`,
  details: details ? [h.mood === 'ended' ? '' : h.line] : [],
  enabled: false,
  tip: tr('row.helper'),
  onClick: () => {},
});

const newsRow = (n) => makeRow({
  className: `news-${n.type}${n.read ? '' : ' unread'}${n.type === 'ask' && !n.answered ? ' needs-you' : ''}`,
  name: `${n.read ? '' : '● '}${n.project || tr('console')}`,
  state: tr('row.ago', newsTitle(n), n.when),
  details: details ? [n.task && tr('task', n.task), n.type === 'preview' ? n.label : n.type === 'done' ? '' : n.line] : [],
  enabled: n.canGo,
  tip: tr(n.type === 'preview' ? 'row.see' : n.canGo ? 'row.go' : 'row.lost'),
  onClick: () => (n.type === 'preview' ? window.companion.openNews(n.id) : window.companion.goTo(n.session)),
});

function paintButton() {
  const waiting = consoles.some((c) => c.mood === 'needs-you');
  const subs = consoles.reduce((n, c) => n + (c.helpers || []).filter((h) => h.mood !== 'ended').length, 0);
  const fresh = unread();
  const button = $('open-panel');
  // In focus mode it only says it is on: what is new waits until the owner turns it off.
  const back = focusOn ? 0 : missed;
  button.hidden = !consoles.length && !news.length && !focusOn;
  button.textContent = focusOn ? `🌙 ☰ ${consoles.length}` : back ? tr('panel.missed', back) : `☰ ${consoles.length}${subs ? ` · ${subs} sub` : ''}${fresh ? ` · ${tr(fresh === 1 ? 'panel.new1' : 'panel.newN', fresh)}` : ''}`;
  button.title = tr(focusOn ? 'panel.focus' : 'panel.name');
  button.classList.toggle('waiting', waiting);
  button.classList.toggle('missed', back > 0 && !waiting);
}

function paintPanel() {
  paintButton();
  if ($('panel').hidden) return;
  const showNews = view === 'news';
  const rows = (showNews ? news : consoles).map((r) => ({ ...r, when: elapsed(showNews ? r.at : r.since), helpers: (r.helpers || []).map((h) => ({ ...h, when: elapsed(h.since) })) }));
  // Only repaints on a change, so a row is not replaced in the middle of a click.
  const key = JSON.stringify([details, view, rows, consoles.length, unread()]);
  if (key === painted) return;
  painted = key;
  $('tab-consoles').textContent = tr('panel.consoles', consoles.length);
  $('tab-news').textContent = unread() ? tr('panel.newsCount', unread()) : tr('panel.news');
  $('tab-consoles').setAttribute('aria-pressed', String(!showNews));
  $('tab-news').setAttribute('aria-pressed', String(showNews));
  $('panel').classList.toggle('show-news', showNews);
  if (!rows.length) {
    const empty = document.createElement('li');
    empty.className = 'empty';
    empty.textContent = tr(showNews ? 'panel.noNews' : 'panel.noConsoles');
    $('panel-list').replaceChildren(empty);
    return;
  }
  $('panel-list').replaceChildren(...(showNews ? rows.map(newsRow) : rows.flatMap((r) => [consoleRow(r), ...r.helpers.map(helperRow)])));
}

window.companion.onConsoles((list) => {
  consoles = list;
  paintPanel();
});
window.companion.onNews((data) => {
  news = data.items;
  missed = data.missed;
  paintPanel();
});
window.companion.onOpenPanel((next) => showPanel(true, next));
$('panel-close').addEventListener('click', () => showPanel(false));
$('tab-consoles').addEventListener('click', () => showPanel(true, 'consoles'));
$('tab-news').addEventListener('click', () => showPanel(true, 'news'));
$('news-clear').addEventListener('click', () => window.companion.clearNews());
// Its own button: pressing it must not start a drag.
$('open-panel').addEventListener('pointerdown', (e) => e.stopPropagation());
$('open-panel').addEventListener('click', () => {
  if (!$('panel').hidden) showPanel(false);
  else showPanel(true, (missed && !focusOn) || !consoles.length ? 'news' : 'consoles');
});
// On <html>, because the mood rewrites the body's class.
window.companion.onDetails((on) => {
  details = on;
  document.documentElement.classList.toggle('discreet', !on);
  // Off, what already shows is replaced by the generic line at once, not at the next event.
  if (shown.mood) {
    paintLine();
    paintDetails();
    paintTimes();
  }
  painted = '';
  paintPanel();
});

function setInteractive(on) {
  if (on === interactive) return;
  interactive = on;
  window.companion.setInteractive(on);
}

document.addEventListener('mousemove', (e) => {
  // The button is already up but its release never arrived (sleep, lock screen): let go.
  if (drag && !(e.buttons & 1)) {
    drag = null;
    lean(0);
    window.companion.drop();
  }
  if (drag) {
    const dx = e.screenX - drag.x;
    const dy = e.screenY - drag.y;
    window.companion.move(dx, dy);
    drag = { x: e.screenX, y: e.screenY, travel: drag.travel + Math.abs(dx) + Math.abs(dy) };
    lean(clamp(-dx * 1.2, 18));
    return;
  }
  setInteractive(Boolean(e.target.closest && e.target.closest('.hit')));
  const r = $('ziiur').getBoundingClientRect();
  lean(clamp((e.clientX - (r.left + r.width / 2)) / 20, 6));
});
document.documentElement.addEventListener('mouseleave', () => { if (!drag) lean(0); });
$('ziiur').addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  drag = { x: e.screenX, y: e.screenY, travel: 0 };
  window.companion.grab();
  $('ziiur').setPointerCapture(e.pointerId);
});
document.addEventListener('pointerup', () => {
  if (!drag) return;
  const clicked = drag.travel < 5;
  drag = null;
  lean(0);
  if (clicked && shown.canGo) goToConsole();
  else if (clicked && shown.canSee) openPreview();
  else if (clicked) poke();
  else react('enter');
  window.companion.drop();
});
window.companion.onLanded(() => react('land'));
// Main took the mouse again: forget what we knew about it.
window.companion.onReset(() => {
  if (drag) lean(0);
  drag = null;
  interactive = false;
});

// While a console waits and its window is known, a click on Ziiur or the alert opens it.
function goToConsole() {
  react('tap');
  window.companion.go();
}
function openPreview() {
  react('tap');
  window.companion.see();
}
$('bubble').addEventListener('click', () => {
  if (shown.canGo) goToConsole();
  else if (shown.canSee) openPreview();
});
let wentTimer;
window.companion.onWent((result) => {
  if (result === 'ok') return;
  react('shake');
  burst('?', 1);
  // Say what happened: a bare «?» does not tell a closed console from a window Windows kept behind.
  // It shows in the bubble and, with the panel open (which hides the bubble), in the panel itself.
  wentLine = result === 'window' ? tr('went.window') : result === 'flash' ? tr('went.flash') : tr('went.gone');
  paintLine();
  clearTimeout(wentTimer);
  wentTimer = setTimeout(() => { wentLine = ''; paintLine(); }, 5000);
});
document.addEventListener('pointercancel', () => { drag = null; lean(0); window.companion.drop(); });
document.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  window.companion.openMenu();
});
