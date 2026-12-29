// Opening with Windows. Entries are recognized by the program they open, not by their name:
// 1.0.0 was registered under Electron's generic name, which other apps may share.
const NAME = 'Ziiur DevTools';

function createStartup({ app, path, args = [] }) {
  const mine = () => (app.getLoginItemSettings({ path, args }).launchItems || []).filter((i) => i.scope !== 'machine');
  const remove = (name) => app.setLoginItemSettings({ openAtLogin: false, path, args, name });
  const add = (enabled) => app.setLoginItemSettings({ openAtLogin: true, enabled, path, args, name: NAME });

  return {
    isOn: () => mine().some((i) => i.enabled),
    set(on) {
      for (const i of mine()) if (!on || i.name !== NAME) remove(i.name);
      if (on) add(true);
    },
    // Moves an old entry to its own name; if the owner had turned it off in Windows, it stays off.
    migrate() {
      const items = mine();
      const old = items.filter((i) => i.name !== NAME);
      if (!old.length) return;
      if (old.length === items.length) add(old.some((i) => i.enabled));
      for (const i of old) remove(i.name);
    },
  };
}

module.exports = { createStartup, NAME };
