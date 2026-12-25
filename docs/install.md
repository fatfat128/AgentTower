# Installation guide

English | [繁體中文](install.zh-Hant.md) | [简体中文](install.zh-Hans.md)

## 1. Check your Mac

- macOS. It has been tested on Apple silicon.
- [Node.js](https://nodejs.org) 22 or newer. Check with `node --version`.
- Git. If `git --version` offers to install the command line tools, accept.

## 2. Prepare an AI

You need at least one of these. AgentTower finds them by itself when it starts.

| Kind | Examples | What to do |
|---|---|---|
| Open-source agents | OpenCode, Goose, Qwen Code, Kimi Code, Cline, Kilo Code, Mistral Vibe, Gemini CLI | Install it and sign in |
| Other agents | Antigravity, Cursor, Grok CLI, GitHub Copilot | Install it and sign in with your own account |
| Local models | Models in Ollama, LM Studio, Jan, llama.cpp or vLLM | Start its local server. The model must support tools |
| Codex | | Install Codex and sign in with an API key |
| Claude | | Install Claude Code and set `ANTHROPIC_API_KEY` in your terminal |

You can also install an agent later: **HR → Manage AI** in AgentTower lists the ones you do not have, with links to their official install pages.

Codex and Claude are used with API keys, which are billed by usage. Signing Codex in with an API key also switches the Codex you use elsewhere on this Mac.

## 3. Download AgentTower

```bash
git clone https://github.com/fatfat128/AgentTower.git
```

We recommend `git clone` over the ZIP download, because macOS blocks double-clicking a script that came from a browser download. If you did use the ZIP, start it from the terminal as shown below.

## 4. Start it

Double-click `AgentTower.command`. A terminal window opens, then your browser goes to http://127.0.0.1:4786. Keep the terminal window open; closing it stops the building.

Or start it from a terminal:

```bash
node AgentTower/app/building.mjs
```

If you use an API key, start AgentTower from a terminal where the key is set.

## 5. First steps

1. Press **Add department**. Give it a name and say what it is responsible for.
2. Open the department, click the manager, then **Settings**, and choose its AI.
3. Press **Hire staff** and add one or two people.
4. Tell the manager what you want done.

The [user guide](guide.md) explains the rest.

## Update

```bash
git -C AgentTower pull
```

Stop AgentTower first and start it again afterwards. Your data is kept.

## Remove

Stop AgentTower and delete its folder. That also deletes `data/` (conversations and minutes) and `work/` (output), so copy out anything you want to keep. If you linked git projects to departments, first run `git worktree remove <copy>` in each original project. The agents you installed are separate and stay as they are.

## If something goes wrong

| What you see | What to do |
|---|---|
| "needs Node.js 22 or newer" | Install the current LTS version from nodejs.org |
| The terminal says it is already running | Another copy is running. Use that one, or close its terminal window |
| Port 4786 is used by another program | Start with another port: `OFFICE_PORT=4800 node app/building.mjs` |
| An agent is missing from the list | Check that its command works in a terminal, then press **HR → Manage AI → Installed, look again** |
| An agent "is not signed in" | Run the command shown on screen in a terminal, sign in, and try again |
| A local model forgets its instructions | Raise the context length to 32,000 or more in the model app. The Ollama default can be too short |
