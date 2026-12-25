# 安装说明

[English](install.md) | [繁體中文](install.zh-Hant.md) | 简体中文

## 1. 检查你的 Mac

- macOS。已在 Apple 晶片的 Mac 测试过。
- [Node.js](https://nodejs.org) 22 或以上。用 `node --version` 检查。
- Git。如果运行 `git --version` 时提示安装命令列工具，请接受。

## 2. 准备 AI

最少要有以下其中一种。AgentTower 启动时会自动找到它们。

| 种类 | 例子 | 要做什么 |
|---|---|---|
| 开源 agent | OpenCode、Goose、Qwen Code、Kimi Code、Cline、Kilo Code、Mistral Vibe、Gemini CLI | 安装并登录 |
| 其他 agent | Antigravity、Cursor、Grok CLI、GitHub Copilot | 安装并用自己的账户登录 |
| 本机模型 | Ollama、LM Studio、Jan、llama.cpp、vLLM 内的模型 | 开启它的本机服务器。模型要支援工具（tools） |
| Codex | | 安装 Codex，用 API key 登录 |
| Claude | | 安装 Claude Code，在终端设置 `ANTHROPIC_API_KEY` |

也可以之后才安装：AgentTower 的 **人事部 → 管理 AI** 会列出未安装的 agent 和官方安装页。

Codex 和 Claude 要用 API key，按用量收费。Codex 改用 API key 登录后，你在这部 Mac 其他地方使用的 Codex 也会一起转用。

## 3. 下载 AgentTower

```bash
git clone https://github.com/fatfat128/AgentTower.git
```

建议用 `git clone`，不要下载 ZIP，因为 macOS 会阻止你按两下打开从浏览器下载的程序档。如果已经下载 ZIP，请用下面的终端方法启动。

## 4. 启动

按两下 `AgentTower.command`。先会打开一个终端窗口，再自动用浏览器打开 http://127.0.0.1:4786 。请保持终端窗口开启，关上它，大楼就会停止。

也可以在终端启动：

```bash
node AgentTower/app/building.mjs
```

使用 API key 的话，请在已设置 key 的终端内启动。

## 5. 第一次使用

1. 按 **加新部门**，改名，写下它负责什么。
2. 进入部门，按总经理，再按 **设置**，选择它用哪个 AI。
3. 按 **请新员工**，先请一两个。
4. 跟总经理说你想做什么。

其余功能见[使用说明](guide.zh-Hans.md)。

## 更新

```bash
git -C AgentTower pull
```

更新前先停止 AgentTower，更新后再启动。你的资料会保留。

## 移除

停止 AgentTower，再删除整个文件夹。`data/`（对话和会议记录）和 `work/`（成果）会一起删除，想保留的请先复制出来。如果部门连接了 git 项目，请先在每个原本的项目运行 `git worktree remove 副本路径`。你安装的 agent 是独立的，不受影响。

## 遇到问题

| 见到什么 | 怎样做 |
|---|---|
| 提示需要 Node.js 22 或以上 | 到 nodejs.org 安装最新的 LTS 版本 |
| 终端提示已经开启 | 另一份正在运行。使用那一份，或关上它的终端窗口 |
| 4786 埠被其他程序占用 | 换一个埠启动：`OFFICE_PORT=4800 node app/building.mjs` |
| 清单内没有某个 agent | 先确定它的指令在终端能运行，再按 **人事部 → 管理 AI → 已安装，重新寻找** |
| 提示 agent 尚未登录 | 在终端运行画面显示的指令，登录后再试 |
| 本机模型忘记指示 | 在模型程序把 context length 调到 32000 或以上。Ollama 的默认值可能太短 |
