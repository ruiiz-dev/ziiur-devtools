# Contributing

English and Spanish are both welcome. / Puedes escribir en español o en inglés.

## Reporting a problem

Open an issue and tell us:

1. What happened and what you expected.
2. When it happens: always, sometimes, or after something specific (sleep, a monitor change, several consoles).
3. Your Windows version, the Ziiur DevTools version (shown in the menu) and whether you use Claude Code, Codex or both.
4. If it closed or froze: the time, and the last lines of `%APPDATA%\ziiur-companion\registro.log`. That log only has technical events, but read it before sharing it.

Never paste keys, tokens or your `settings.json`.

For a security problem, do not open a public issue: use "Report a vulnerability" in the Security tab.

## Changing the code

```
npm install
npm test
npm start
```

- Every visible text goes in `src/i18n.js`, in both languages. A test checks it.
- Nothing may leave the computer: no telemetry and no network calls, except the optional new version notice in `src/updates.js`.
- Add a test for what you fix.

Code contributions are under the MIT license. The character's images are not: see `LICENSE-ARTWORK.md`.
