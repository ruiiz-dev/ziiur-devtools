// Cuts each flat pose into moving layers. Coordinates are in image pixels (all poses are 440 tall).
// part: shape = what moves, pivot = joint, hole = area removed from the still drawing underneath.
// A hole is smaller than its shape near the joint, so the overlap hides the seam. Without a hole the
// part just moves over the drawing, which only works for very small movements.
const tail = (shape, hole, pivot) => ({ name: 'tail', shape, hole, pivot });
const THINKER = {
  width: 330,
  eye: [181, 70, 11, 6],
  parts: [
    tail('0,262 130,262 134,320 132,350 128,372 122,392 80,396 0,362', '0,262 121,262 121,325 118,392 80,396 0,362', [125, 350]),
    { name: 'chin', shape: '209,112 218,106 234,108 247,118 250,136 244,150 230,146 216,132 209,122', pivot: [244, 150] },
  ],
};

const RIG = {
  sleep: THINKER,
  thinking: THINKER,
  working: {
    width: 330,
    eye: [174, 62, 10, 5.5],
    parts: [
      tail('0,260 112,260 112,322 122,336 120,362 115,386 80,390 0,360','0,260 110,260 110,325 108,390 80,390 0,360', [114, 345]),
      { name: 'hand-a', shape: '141,209 160,204 188,203 212,212 224,231 214,240 192,240 176,232 160,230 144,227', pivot: [142, 218] },
      { name: 'hand-b', shape: '245,196 262,186 283,189 297,205 295,222 283,231 269,229 263,217 247,214', pivot: [250, 192] },
    ],
  },
  'needs-you': {
    width: 397,
    eye: [190, 66, 11, 6],
    parts: [
      tail('0,262 141,262 143,300 147,330 145,360 139,390 80,396 0,362', '0,262 133,262 133,330 130,392 80,396 0,362', [140, 345]),
      {
        name: 'point',
        shape: '270,136 290,119 320,106 345,86 372,70 397,62 397,136 352,150 322,170 292,181 272,184 264,160',
        hole: '292,118 320,106 345,86 372,70 397,62 397,136 352,150 322,170 292,181',
        pivot: [274, 162],
      },
    ],
  },
  done: {
    width: 330,
    eye: [165, 74, 11, 5.5],
    parts: [
      tail('0,270 124,270 129,300 130,325 126,350 120,382 112,398 70,396 0,366', '0,270 114,270 116,325 110,398 70,396 0,366', [120, 345]),
      {
        name: 'fist-a',
        shape: '48,0 102,0 103,28 84,47 85,100 72,114 42,110 34,82 50,45',
        hole: '48,0 102,0 103,28 84,47 84,92 36,92 50,45',
        pivot: [60, 108],
      },
      {
        name: 'fist-b',
        shape: '253,16 308,16 306,60 299,98 293,114 256,114 251,97 262,66 253,48',
        hole: '253,16 308,16 306,60 299,94 255,94 262,66 253,48',
        pivot: [274, 110],
      },
    ],
  },
};

function svgEl(name, attrs = {}, parent) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  if (parent) parent.append(el);
  return el;
}

// What it is doing, held next to it. styles.css shows the one that matches data-act.
function props(svg) {
  const prop = (name) => svgEl('g', { class: `prop ${name}` }, svg);
  const line = (d, parent, width = 5, stroke = '#f4f5f3') =>
    svgEl('path', { d, fill: 'none', stroke, 'stroke-width': width, 'stroke-linecap': 'round' }, parent);

  const lens = prop('lens');
  line('M290 166L316 196', lens, 15, '#111413');
  line('M291 167L314 193', lens, 7, '#ff5a00');
  svgEl('circle', { cx: 268, cy: 142, r: 33, fill: 'rgba(150,210,255,.35)', stroke: '#111413', 'stroke-width': 13 }, lens);
  svgEl('circle', { cx: 268, cy: 142, r: 33, fill: 'none', stroke: '#f4f5f3', 'stroke-width': 6 }, lens);
  line('M250 133Q255 121 268 118', lens, 4);

  const term = prop('term');
  svgEl('rect', { x: 228, y: 106, width: 98, height: 70, rx: 8, fill: '#111413', stroke: '#f4f5f3', 'stroke-width': 4 }, term);
  line('M228 123H326', term, 3);
  line('M241 137L255 148L241 159', term, 6, '#5dff9b');
  svgEl('rect', { x: 263, y: 155, width: 24, height: 6, fill: '#5dff9b', class: 'cursor' }, term);

  const globe = prop('globe');
  svgEl('circle', { cx: 274, cy: 142, r: 36, fill: '#12304a', stroke: '#f4f5f3', 'stroke-width': 5 }, globe);
  line('M238 142H310M274 106Q240 142 274 178M274 106Q308 142 274 178M274 106V178', globe, 3, '#8fd0ff');

  const helper = prop('helper');
  const gear = svgEl('text', { x: 272, y: 168, class: 'gear', 'text-anchor': 'middle' }, helper);
  gear.textContent = '⚙';

  const fail = prop('fail');
  svgEl('path', { d: 'M236 38Q252 62 250 72A14 14 0 0 1 222 72Q220 62 236 38Z', fill: '#8fd0ff', stroke: '#111413', 'stroke-width': 4 }, fail);
}

// Drawn typing frames: a 4 x 2 sheet of 384 x 512 cells. Scaled and offset so the character keeps
// the size and floor line of working.png. styles.css plays it and decides when it replaces the rig.
function sprite(svg, base) {
  const cell = { x: 2, y: -7, width: 363, height: 484 };
  const frame = svgEl('svg', { ...cell, viewBox: '0 0 384 512', class: 'sprite' }, svg);
  const sheet = svgEl('image', { width: 1536, height: 1024 }, frame);
  // The rig stays if the sheet cannot be loaded.
  sheet.addEventListener('load', () => svg.classList.add('sprited'));
  sheet.setAttribute('href', `${base}working-sheet.png`);
}

// Little extras drawn on top: keys lighting up and code flying out, or thought dots.
function extras(svg, mood) {
  if (mood === 'working') {
    props(svg);
    [[152, 251], [236, 236], [178, 255], [262, 233], [205, 241], [190, 247], [248, 245]].forEach(([x, y], i) => {
      const key = svgEl('rect', { x, y, width: 15, height: 5, rx: 2, class: 'key', transform: `rotate(-9 ${x} ${y})` }, svg);
      key.style.animationDelay = `${(i * 0.17) % 0.7}s`;
    });
    ['</>', '{ }', '01', ';'].forEach((text, i) => {
      const code = svgEl('text', { x: [250, 285, 215, 300][i], y: 205, class: 'code' }, svg);
      code.textContent = text;
      code.style.animationDelay = `${i * 0.55}s`;
    });
  }
  if (mood === 'thinking') {
    [[266, 70, 5], [286, 50, 8], [310, 24, 12]].forEach(([cx, cy, r], i) => {
      const dot = svgEl('circle', { cx, cy, r, class: 'thought' }, svg);
      dot.style.animationDelay = `${i * 0.35}s`;
      dot.style.transformOrigin = `${cx}px ${cy}px`;
    });
  }
}

function drawRig(svg, mood, base = '../assets/') {
  const pose = RIG[mood];
  const image = { href: `${base}${mood}.png`, width: pose.width, height: 440 };
  svg.replaceChildren();
  svg.setAttribute('viewBox', `0 0 ${pose.width} 440`);
  svg.setAttribute('width', pose.width);
  svg.setAttribute('height', 440);

  const defs = svgEl('defs', {}, svg);
  const mask = svgEl('mask', { id: 'still', maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: pose.width, height: 440 }, defs);
  svgEl('rect', { width: pose.width, height: 440, fill: '#fff' }, mask);
  for (const p of pose.parts) {
    if (p.hole) svgEl('polygon', { points: p.hole, fill: '#000' }, mask);
    svgEl('polygon', { points: p.shape }, svgEl('clipPath', { id: `clip-${p.name}` }, defs));
  }

  svg.classList.remove('sprited');
  const body = svgEl('g', { class: 'rig' }, svg);
  svgEl('image', { ...image, mask: 'url(#still)' }, body);
  for (const p of pose.parts) {
    const g = svgEl('g', { class: `part ${p.name}` }, body);
    g.style.transformOrigin = `${p.pivot[0]}px ${p.pivot[1]}px`;
    svgEl('image', { ...image, 'clip-path': `url(#clip-${p.name})` }, g);
  }

  const [cx, cy, rx, ry] = pose.eye;
  const lid = svgEl('g', { class: 'lid' }, body);
  lid.style.transformOrigin = `${cx}px ${cy - ry}px`;
  svgEl('ellipse', { cx, cy, rx, ry, fill: '#2b302f' }, lid);
  svgEl('path', { d: `M${cx - rx} ${cy}Q${cx} ${cy + ry * 1.3} ${cx + rx} ${cy}`, fill: 'none', stroke: '#0d100f', 'stroke-width': 2 }, lid);

  if (mood === 'working') sprite(svg, base);

  extras(svg, mood);
}
