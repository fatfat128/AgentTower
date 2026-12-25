# 安裝說明

[English](install.md) | 繁體中文 | [简体中文](install.zh-Hans.md)

## 1. 檢查你的 Mac

- macOS。已在 Apple 晶片的 Mac 測試過。
- [Node.js](https://nodejs.org) 22 或以上。用 `node --version` 檢查。
- Git。如果執行 `git --version` 時提示安裝命令列工具，請接受。

## 2. 準備 AI

最少要有以下其中一種。AgentTower 啟動時會自動找到它們。

| 種類 | 例子 | 要做甚麼 |
|---|---|---|
| 開源 agent | OpenCode、Goose、Qwen Code、Kimi Code、Cline、Kilo Code、Mistral Vibe、Gemini CLI | 安裝並登入 |
| 其他 agent | Antigravity、Cursor、Grok CLI、GitHub Copilot | 安裝並用自己的帳戶登入 |
| 本機模型 | Ollama、LM Studio、Jan、llama.cpp、vLLM 內的模型 | 開啟它的本機伺服器。模型要支援工具（tools） |
| Codex | | 安裝 Codex，用 API key 登入 |
| Claude | | 安裝 Claude Code，在終端機設定 `ANTHROPIC_API_KEY` |

也可以之後才安裝：AgentTower 的 **人事部 → 管理 AI** 會列出未安裝的 agent 和官方安裝頁。

Codex 和 Claude 要用 API key，按用量收費。Codex 改用 API key 登入後，你在這部 Mac 其他地方使用的 Codex 也會一起轉用。

## 3. 下載 AgentTower

```bash
git clone https://github.com/fatfat128/AgentTower.git
```

建議用 `git clone`，不要下載 ZIP，因為 macOS 會阻止你按兩下打開從瀏覽器下載的程式檔。如果已經下載 ZIP，請用下面的終端機方法啟動。

## 4. 啟動

按兩下 `AgentTower.command`。先會打開一個終端機視窗，再自動用瀏覽器打開 http://127.0.0.1:4786 。請保持終端機視窗開啟，關上它，大樓就會停止。

也可以在終端機啟動：

```bash
node AgentTower/app/building.mjs
```

使用 API key 的話，請在已設定 key 的終端機內啟動。

## 5. 第一次使用

1. 按 **加新部門**，改名，寫下它負責甚麼。
2. 進入部門，按總經理，再按 **設定**，選擇它用哪個 AI。
3. 按 **請新員工**，先請一兩個。
4. 跟總經理說你想做甚麼。

其餘功能見[使用說明](guide.zh-Hant.md)。

## 更新

```bash
git -C AgentTower pull
```

更新前先停止 AgentTower，更新後再啟動。你的資料會保留。

## 移除

停止 AgentTower，再刪除整個資料夾。`data/`（對話和會議記錄）和 `work/`（成果）會一起刪除，想保留的請先複製出來。如果部門連接了 git 項目，請先在每個原本的項目執行 `git worktree remove 副本路徑`。你安裝的 agent 是獨立的，不受影響。

## 遇到問題

| 見到甚麼 | 怎樣做 |
|---|---|
| 提示需要 Node.js 22 或以上 | 到 nodejs.org 安裝最新的 LTS 版本 |
| 終端機提示已經開啟 | 另一份正在執行。使用那一份，或關上它的終端機視窗 |
| 4786 埠被其他程式佔用 | 換一個埠啟動：`OFFICE_PORT=4800 node app/building.mjs` |
| 清單內沒有某個 agent | 先確定它的指令在終端機能執行，再按 **人事部 → 管理 AI → 已安裝，重新尋找** |
| 提示 agent 尚未登入 | 在終端機執行畫面顯示的指令，登入後再試 |
| 本機模型忘記指示 | 在模型程式把 context length 調到 32000 或以上。Ollama 的預設值可能太短 |
