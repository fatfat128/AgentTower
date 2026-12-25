# AgentTower

English | [繁體中文](README.zh-Hant.md) | [简体中文](README.zh-Hans.md)

An office building for your AI agents, in a web page that runs on your own Mac. Give each project its own department, staff it with the AI agents and local models you already use, and run everything from one place.

![The AgentTower building, with three departments, a boardroom and a secretary](docs/images/tower.en.jpg)

## What it does

- **Departments.** Each floor is a separate office with its own manager, staff, rules and folder. You talk to the manager; the manager assigns the work, checks it and reports back.
- **Mix AIs.** Every staff member can use a different one: OpenCode, Goose, Qwen Code, Kimi Code, Cline, Gemini CLI, Antigravity, Cursor, Grok CLI, GitHub Copilot, Codex, Claude, or a local model in Ollama, LM Studio or Jan.
- **Boardroom and secretary.** Managers from several departments report, respond to each other and agree on follow-ups. Nothing is handed out until you press the button. Every meeting is kept as minutes.
- **Approvals in one place.** When an agent asks for permission, you see the full request and press Allow once or Deny.
- **See and run the output.** Open what was made, or press ▶ to run it in a sandbox with no internet.
- **Bring in work already under way.** Import a git project you have been working on with another agent. Staff work on a separate copy and branch, so your original files are not touched.
- **Model and effort.** Choose them for each person, or leave effort on Auto so light jobs use less of your quota.
- **Three languages.** English, 繁體中文 and 简体中文, switched at any time.

| | |
|---|---|
| ![A department office](docs/images/office.en.jpg) | ![A boardroom summary waiting for approval](docs/images/boardroom.en.jpg) |

## Install

You need a Mac, [Node.js](https://nodejs.org) 22 or newer, and at least one [supported AI](docs/install.md#2-prepare-an-ai). There are no other packages to install.

```bash
git clone https://github.com/fatfat128/AgentTower.git
```

Then double-click `AgentTower.command` in the folder, or run:

```bash
node AgentTower/app/building.mjs
```

and open http://127.0.0.1:4786. Full steps are in the [installation guide](docs/install.md); how to use it is in the [user guide](docs/guide.md).

## Privacy

- AgentTower has no account, no analytics and no server of its own. The page is only reachable from your own computer.
- Conversations, minutes and settings stay in `data/`, and output stays in `work/`. Git ignores both folders.
- What you ask is sent to the AI you chose for that person. With a cloud AI, that company receives it under its own terms. With a local model, it stays on your computer.
- API keys are read from environment variables and never saved.

AI agents run as programs on your computer and can do what you allow them to do. Please read [what AgentTower does and does not protect](SECURITY.md) before you start.

## Limits

- macOS only. The sandbox behind ▶ Run is part of macOS.
- Up to 10 departments, and up to 12 staff in each.
- This is a hobby project. AIs make mistakes, so check the work before you rely on it.

## Contributing

Run the tests with `npm test`. They use stand-in agents, so they need no AI account and use no quota. Source text and comments are in English; `app/public/words.js` holds the Chinese for every sentence, and the tests fail if one is missing.

## License

[MIT](LICENSE). The building, rooms and robots were made with an AI image tool and are covered by the same license.

AgentTower is an independent project. It is not affiliated with or endorsed by the makers of the AI products named here; those names belong to their owners.
