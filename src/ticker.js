// Plays Ziiur's endless CSS loops at a low frame rate. Left alone they repaint a transparent
// window at the screen's full rate, which kept a whole CPU core busy. styles.css pauses them and
// this moves them forward by hand. Short reactions (jumps, bubble) still run smoothly.
const FPS = { sleep: 4, thinking: 12, working: 12, 'needs-you': 15, done: 12 };

function startTicker() {
  const roots = [document.getElementById('char'), document.getElementById('zzz')];
  let last = performance.now();
  const beat = () => {
    const now = performance.now();
    const dt = Math.min(now - last, 500); // after a pause, go on from where it was
    last = now;
    for (const root of roots) {
      for (const a of root.getAnimations({ subtree: true })) {
        if (a instanceof CSSAnimation) a.currentTime = (a.currentTime || 0) + dt;
      }
    }
    setTimeout(beat, 1000 / (FPS[document.body.classList[0]] || 12));
  };
  beat();
}
startTicker();
