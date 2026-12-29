// Where the window goes after Ziiur is dropped or thrown. Plain numbers, so it can be tested.
const GRAVITY = 2600; // px per second squared
const MAX_SPEED = 2200;
const BOUNCE_OVER = 260; // a softer landing than this stays on the floor

const limit = (v) => Math.max(-MAX_SPEED, Math.min(MAX_SPEED, v));

// Speed of the last tenth of a second of dragging. Holding still before letting go gives zero.
function throwVelocity(samples, now) {
  const recent = samples.filter((p) => now - p.t <= 100);
  if (recent.length < 2) return { vx: 0, vy: 0 };
  const a = recent[0];
  const b = recent[recent.length - 1];
  const seconds = Math.max(b.t - a.t, 16) / 1000;
  return { vx: limit((b.x - a.x) / seconds), vy: limit((b.y - a.y) / seconds) };
}

function step(s, bounds, dt) {
  let { x, y, vx, vy } = s;
  let hit = 0;
  let done = false;
  vy += GRAVITY * dt;
  x += vx * dt;
  y += vy * dt;
  if (x < bounds.left || x > bounds.right) {
    x = Math.max(bounds.left, Math.min(bounds.right, x));
    vx *= -0.55;
  }
  if (y < bounds.top && vy < 0) {
    y = bounds.top;
    vy *= -0.3;
  }
  if (y >= bounds.floor) {
    y = bounds.floor;
    if (vy > BOUNCE_OVER) {
      hit = vy;
      vy *= -0.36;
      vx *= 0.7;
    } else {
      vy = 0;
      vx *= Math.pow(0.002, dt);
      done = Math.abs(vx) < 25;
    }
  }
  return { x, y, vx, vy, hit, done };
}

module.exports = { step, throwVelocity };
