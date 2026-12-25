# AgentTower

[English](README.md) | [繁體中文](README.zh-Hant.md) | 简体中文

给 AI agent 工作的一栋办公大楼，用网页操作，在你自己的 Mac 上运行。每个项目开一个部门，请你平时已在使用的 AI agent 和本机模型做员工，在同一处管理全部工作。

![AgentTower 大楼：三个部门、大会议室和秘书](docs/images/tower.zh-Hans.jpg)

## 可以做什么

- **部门**：每层是一间独立办公室，有自己的总经理、员工、守则和文件夹。你跟总经理说想做什么，由它派工、检查，再向你汇报。
- **混合使用 AI**：每个员工可以用不同的 AI：OpenCode、Goose、Qwen Code、Kimi Code、Cline、Gemini CLI、Antigravity、Cursor、Grok CLI、GitHub Copilot、Codex、Claude，或 Ollama、LM Studio、Jan 内的本机模型。
- **大会议室和秘书**：各部门总经理汇报、互相回应、商议跟进。你按下同意之前，不会交下任何工作。每次会议都有记录。
- **集中批准**：agent 要求批准时，你会看到完整要求，再按「只准这次」或「不准」。
- **看成果、运行成果**：打开成品，或按 ▶ 在没有网络的沙盒内运行。
- **导入进行中的项目**：把你正在用其他 agent 做的 git 项目带进来。员工在独立的副本和分支工作，不会改动你原本的文件。
- **型号和力度**：可以逐个员工选择，或把力度设为自动，让简单工作少用额度。
- **三种语言**：English、繁體中文、简体中文，随时切换。

| | |
|---|---|
| ![部门办公室](docs/images/office.zh-Hans.jpg) | ![大会议室总结，等待同意](docs/images/boardroom.zh-Hans.jpg) |

## 安装

需要一部 Mac、[Node.js](https://nodejs.org) 22 或以上，以及最少一个[支援的 AI](docs/install.zh-Hans.md#2-准备-ai)。不用另外安装软件包。

```bash
git clone https://github.com/fatfat128/AgentTower.git
```

然后在文件夹内按两下 `AgentTower.command`，或运行：

```bash
node AgentTower/app/building.mjs
```

再打开 http://127.0.0.1:4786 。详细步骤见[安装说明](docs/install.zh-Hans.md)，用法见[使用说明](docs/guide.zh-Hans.md)。

## 隐私

- AgentTower 没有账户、没有使用统计，也没有自己的服务器。网页只有你自己的电脑能打开。
- 对话、会议记录和设置留在 `data/`，成果留在 `work/`。Git 会忽略这两个文件夹。
- 你的要求会传给你为该员工选择的 AI。使用云端 AI，内容会按该公司的条款传给它；使用本机模型，内容留在你的电脑。
- API key 只从环境变数读取，不会保存。

AI agent 是在你电脑上运行的程序，你准许的事它都做得到。开始之前，请先看 [AgentTower 保护什么、不保护什么](SECURITY.md)（英文）。

## 限制

- 只支援 macOS，因为 ▶ 使用 macOS 内置的沙盒。
- 最多 10 个部门，每个部门最多 12 个员工。
- 这是业余项目。AI 会出错，使用成果前请先检查。

## 参与开发

用 `npm test` 运行测试。测试使用假 agent，不用 AI 账户，也不会用到额度。程序原文和注解是英文；`app/public/words.js` 存放每一句的中文，漏了一句测试就会失败。

## 授权

[MIT](LICENSE)。大楼、房间和机械人图画由 AI 绘图工具制作，以同一授权发布。

AgentTower 是独立项目，与文中提到的 AI 产品的公司没有关系，也未获它们认可；产品名称属于各自的拥有人。
