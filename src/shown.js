// What the bubble may show about the work. With «Show console details» off, only the generic line:
// nothing that came from the conversation or from an order (a command's description, a search, a file).
// A line with no generic version shows nothing, never the detailed one.
(() => {
  function lineFor(display, details) {
    return details ? String(display.line || '') : String(display.generic ?? '');
  }

  const api = { lineFor };
  if (typeof module !== 'undefined') module.exports = api;
  else globalThis.ZiiurShown = api;
})();
