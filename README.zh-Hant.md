# AgentTower

[English](README.md) | 繁體中文 | [简体中文](README.zh-Hans.md)

給 AI agent 工作的一棟辦公大樓，用網頁操作，在你自己的 Mac 上執行。每個項目開一個部門，請你平時已在使用的 AI agent 和本機模型做員工，在同一處管理全部工作。

![AgentTower 大樓：三個部門、大會議室和秘書](docs/images/tower.zh-Hant.jpg)

## 可以做甚麼

- **部門**：每層是一間獨立辦公室，有自己的總經理、員工、守則和資料夾。你跟總經理說想做甚麼，由它派工、檢查，再向你匯報。
- **混合使用 AI**：每個員工可以用不同的 AI：OpenCode、Goose、Qwen Code、Kimi Code、Cline、Gemini CLI、Antigravity、Cursor、Grok CLI、GitHub Copilot、Codex、Claude，或 Ollama、LM Studio、Jan 內的本機模型。
- **大會議室和秘書**：各部門總經理匯報、互相回應、商議跟進。你按下同意之前，不會交下任何工作。每次會議都有記錄。
- **集中批准**：agent 要求批准時，你會看到完整要求，再按「只准這次」或「不准」。
- **看成果、執行成果**：打開成品，或按 ▶ 在沒有網絡的沙盒內執行。
- **匯入進行中的項目**：把你正在用其他 agent 做的 git 項目帶進來。員工在獨立的副本和分支工作，不會改動你原本的檔案。
- **型號和力度**：可以逐個員工選擇，或把力度設為自動，讓簡單工作少用額度。
- **三種語言**：English、繁體中文、简体中文，隨時切換。

| | |
|---|---|
| ![部門辦公室](docs/images/office.zh-Hant.jpg) | ![大會議室總結，等待同意](docs/images/boardroom.zh-Hant.jpg) |

## 安裝

需要一部 Mac、[Node.js](https://nodejs.org) 22 或以上，以及最少一個[支援的 AI](docs/install.zh-Hant.md#2-準備-ai)。不用另外安裝套件。

```bash
git clone https://github.com/fatfat128/AgentTower.git
```

然後在資料夾內按兩下 `AgentTower.command`，或執行：

```bash
node AgentTower/app/building.mjs
```

再打開 http://127.0.0.1:4786 。詳細步驟見[安裝說明](docs/install.zh-Hant.md)，用法見[使用說明](docs/guide.zh-Hant.md)。

## 私隱

- AgentTower 沒有帳戶、沒有使用統計，也沒有自己的伺服器。網頁只有你自己的電腦能打開。
- 對話、會議記錄和設定留在 `data/`，成果留在 `work/`。Git 會忽略這兩個資料夾。
- 你的要求會傳給你為該員工選擇的 AI。使用雲端 AI，內容會按該公司的條款傳給它；使用本機模型，內容留在你的電腦。
- API key 只從環境變數讀取，不會儲存。

AI agent 是在你電腦上執行的程式，你准許的事它都做得到。開始之前，請先看 [AgentTower 保護甚麼、不保護甚麼](SECURITY.md)（英文）。

## 限制

- 只支援 macOS，因為 ▶ 使用 macOS 內置的沙盒。
- 最多 10 個部門，每個部門最多 12 個員工。
- 這是業餘項目。AI 會出錯，使用成果前請先檢查。

## 參與開發

用 `npm test` 執行測試。測試使用假 agent，不用 AI 帳戶，也不會用到額度。程式原文和註解是英文；`app/public/words.js` 存放每一句的中文，漏了一句測試就會失敗。

## 授權

[MIT](LICENSE)。大樓、房間和機械人圖畫由 AI 繪圖工具製作，以同一授權發布。

AgentTower 是獨立項目，與文中提到的 AI 產品的公司沒有關係，亦未獲它們認可；產品名稱屬於各自的擁有人。
