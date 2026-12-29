// Notices a drag whose release never arrived. While Ziiur is held, every pointer move reaches
// main as a "move". If the pointer went elsewhere and no move came with it, nobody is holding it.
const FAR = 40; // px
const QUIET_MS = 1000;

function createGrip() {
  let at = null; // where the pointer was when the page last spoke
  let when = 0;
  return {
    touch(point, now) { at = point; when = now; },
    release() { at = null; },
    lost(point, now) {
      return Boolean(at) && now - when >= QUIET_MS && Math.hypot(point.x - at.x, point.y - at.y) > FAR;
    },
  };
}

module.exports = { createGrip };
