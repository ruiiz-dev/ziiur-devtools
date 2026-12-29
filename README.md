# Ziiur DevTools

[Español](README.es.md)

Ziiur is a blue desktop whale for Windows that tells you when Claude Code or Codex need you: a permission, a question or a finished task. Everything happens on your PC.

![Ziiur asking for a permission, finishing a task and listing consoles](docs/screenshot.png)

## How it works

Ziiur DevTools connects to Claude Code and Codex through *hooks*: small notices they send themselves. The hook sends a short summary to `127.0.0.1:7777` and Ziiur DevTools shows it. You turn the connections on or off from the menu (Connections). Before changing a program's settings, Ziiur DevTools saves a copy (`.ziiur-bak`) and only touches the `hooks` section.

The app speaks English and Spanish. It follows the language of Windows, and you can change it in the menu (Idioma / Language).

## Privacy

- No telemetry, no accounts and no automatic updates. The panel has no network permission.
- In `%APPDATA%\ziiur-companion` it only saves its settings (`ajustes.json`) and a technical log of starts, exits and freezes (`registro.log`), with nothing from your consoles.
- It does not read your files or your keys, and it does not show the content of your conversations. From the text the hook sends it only keeps one short line, without code, and hides what looks like a secret (API keys, tokens, passwords, JWTs, addresses with a user and password, private keys). That filter lowers the risk but is not perfect.
- It does not capture the screen. It only checks which window holds the console that reported, so it can take you there.
- Uninstalling removes its hooks from Claude Code and Codex and deletes its settings. Updating touches nothing.
- Sub-agent notices are off by default and are turned on from the menu.

## Known limits

Ziiur DevTools only listens on your own computer (`127.0.0.1`) and rejects requests from web pages and from any name that is not local. Even so:

1. **Any program running on your PC can send events to `127.0.0.1:7777`.** There is no key between the hook and the app. A local program could show fake alerts or fill up the list. It cannot open anything dangerous: whatever a click opens is validated (only pages on your own computer, claude.ai artifacts and files that just display, such as html, images and pdf). A program with access to your user account can already do worse than this.
2. **The hook does not check who holds port 7777.** If another program takes it before Ziiur DevTools, it will receive the events. It will only see what the hook already filters: short text without code or files.

If you need protection from untrusted local programs, do not use Ziiur DevTools on that computer.

## Installation

Download the latest `Ziiur-Setup` installer from [Releases](https://github.com/ruiiz-dev/ziiur-devtools/releases) and run it. Windows will show "unknown publisher" because the installer is not signed yet. Updates are manual.

## From the source code

You need Node.js and Windows.

```
npm install
npm test        # the automated tests
npm start       # opens Ziiur DevTools without installing it
npm run dist    # builds the installer in dist/
```

## License

The code is MIT, and part of it is based on claude-code-companion (MIT). The Ziiur character and its images are not: all rights reserved, see [LICENSE-ARTWORK.md](LICENSE-ARTWORK.md).

Found a problem? See [CONTRIBUTING.md](CONTRIBUTING.md).

Ziiur DevTools is an independent project, not affiliated with Anthropic or OpenAI.
