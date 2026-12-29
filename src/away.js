// Notices when the owner comes back. It only gets how long the keyboard and mouse have been
// still, never what was typed or clicked.
const AWAY_S = 5 * 60;

function createAway(afterSeconds = AWAY_S) {
  let leftAt = 0; // when the current absence started
  let last = 0; // the start of the latest absence that ended
  return {
    step(idleSeconds, now, locked = false) {
      if (locked || idleSeconds >= afterSeconds) {
        if (!leftAt) leftAt = now - idleSeconds * 1000;
      } else if (leftAt) {
        last = leftAt;
        leftAt = 0;
      }
      return last;
    },
  };
}

module.exports = { createAway, AWAY_S };
