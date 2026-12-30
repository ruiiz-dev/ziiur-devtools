<p align="center"><img src="docs/icon.svg" width="112" alt="Ziiur DevTools icon"></p>
<h1 align="center">Ziiur DevTools</h1>
<p align="center"><b>Know when Claude Code or Codex need you, without watching the console.</b></p>
<p align="center"><a href="https://github.com/ruiiz-dev/ziiur-devtools/releases">Download for Windows</a> · <a href="README.es.md">Español</a></p>

Ziiur is a blue whale that lives in the corner of your desktop. It tells you when Claude Code or Codex ask for permission, have a question or finish a task. Everything happens on your PC.

![Ziiur asking for a permission, finishing a task and listing consoles](docs/screenshot.png)

## What it does

- **Alerts you** when a console needs a permission or an answer, and when it finishes.
- **Takes you there:** click the alert to go to the console that is waiting.
- **Shows all your consoles** in one list, with what each one is doing.
- **Keeps what you missed** while you were away.
- **Focus mode** for when you only want to know that you are needed.

## Installation

You need 64-bit Windows 10 or 11 (tested on Windows 11), and Claude Code or Codex.

1. Download the latest `Ziiur-Setup` installer from [Releases](https://github.com/ruiiz-dev/ziiur-devtools/releases) and run it.
2. Windows will show "unknown publisher" because the installer is not signed yet. To continue, choose **More info** and **Run anyway**.
3. When Ziiur asks, choose to connect it to Claude Code or Codex. You can change this later in the menu (Connections).

This is a test version. Updates are manual: run the new installer and your settings are kept. To remove it, uninstall it from Windows Settings.

## How it works

Ziiur DevTools connects to Claude Code and Codex through *hooks*: small notices they send themselves. The hook sends a short summary to `127.0.0.1:7777` and Ziiur DevTools shows it. You turn the connections on or off from the menu (Connections). Before changing a program's settings, Ziiur DevTools saves a copy (`.ziiur-bak`) and only touches the `hooks` section.

The app speaks English and Spanish. It follows the language of Windows, and you can change it in the menu (Idioma / Language).

## Privacy

- No telemetry, no accounts and no automatic updates. The panel has no network permission.
- The new version notice is off by default. If you turn it on in the menu, Ziiur asks GitHub once a day for the list of versions. It sends nothing about you or your consoles, though GitHub sees your IP address, as on any visit. It never downloads or installs anything.
- In `%APPDATA%\ziiur-companion` it only saves its settings (`ajustes.json`) and a technical log of starts, exits and freezes (`registro.log`), with nothing from your consoles.
- **What it reads and shows.** It does not read your project files or your keys. But the hook does read some of your conversation, and by default Ziiur shows it: the start of your request (up to 90 characters), the short description a tool gives (up to 80) and the last thing Claude said (up to 170). Claude Code sends that last message itself; otherwise the hook reads the end of the console's conversation file on your PC to find it. Code blocks are removed and what looks like a secret (API keys, tokens, passwords, JWTs, addresses with a user and password, private keys, email addresses) is hidden. That filter lowers the risk but is not perfect. Commands, file contents and tool results are never sent. The exception is what a tool is given to search for: the search pattern or query (up to 80 characters), which counts as the tool's short description. The file name of an edit or a read is shown, never its path. The one case where a full path or address is sent is something you can open to review (a page, image, PDF or file you just created or edited, including an existing html you edit): `hook/send.js` sends its full path to Ziiur on your PC, which checks it again, keeps it in memory and shows only its name.
- **It stays on your PC.** All of that goes only to `127.0.0.1:7777`, is kept in memory and is gone when Ziiur closes: it is never written to disk or to the log, and nothing is sent anywhere. The only network call is the optional new version notice, which carries none of it.
- **How to turn it off.** In the menu, turn off **Show console details**: the request, what Claude said, and what a permission is for are hidden from the bubble and the panel, and the bubble keeps only a generic line («Running a command», «Editing a file»), with no file name, description or search. The other consoles still appear in the panel with their name and state; only their detail is hidden. No preview file name is shown either. The hook still hands them to Ziiur on your PC; to stop that, disconnect the program in the menu (Connections).
- It does not capture the screen. It only checks which window holds the console that reported, so it can take you there.
- Uninstalling removes its hooks from Claude Code and Codex and deletes its settings. Updating touches nothing.
- Sub-agent notices are off by default and are turned on from the menu.

## Known limits

Ziiur DevTools only listens on your own computer (`127.0.0.1`) and rejects requests from web pages and from any name that is not local. Even so:

1. **Any program running on your PC can send events to `127.0.0.1:7777`.** There is no key between the hook and the app. A local program could show fake alerts or fill up the list. It cannot open anything dangerous: whatever a click opens is validated (only pages on your own computer, claude.ai artifacts and files that just display, such as html, images and pdf). A program with access to your user account can already do worse than this.
2. **`GET http://127.0.0.1:7777/state` answers with what the bubble shows, to any program on your PC.** That includes the start of your request, what Claude said and what a permission is for, and it is not hidden by «Show console details». It needs no key, like the events in point 1. The server refuses, with a 403 before answering any route, every request that carries an `Origin` header (that is, any web page in a browser), every request whose `Sec-Fetch-Site` header is anything other than `same-origin` or `none`, and every request whose `Host` is not `127.0.0.1`, `localhost` or `[::1]` (DNS rebinding). `none` is what a browser sends when a person types the address by hand, so that is allowed. A local program that sends none of these can still read it.
3. **The hook does not check who holds port 7777.** If another program takes it before Ziiur DevTools, it will receive the events, including the full path of the previews. Apart from that path it will only see what the hook already filters: short text without code or files.

If you need protection from untrusted local programs, do not use Ziiur DevTools on that computer.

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
