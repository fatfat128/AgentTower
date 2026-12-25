# User guide

English | [繁體中文](guide.zh-Hant.md) | [简体中文](guide.zh-Hans.md)

New here? Start with the [installation guide](install.md).

## The building

Each floor is a department. The nameplate shows what it is doing and turns red when someone needs you. **All work** lists every job in every department.

- **Add department**: up to 10. Rules are optional; staff read them before they work.
- **Close this department**: this only hides it. Files, conversations and project copies are kept.
- **Language**: switch at any time at the top. The page, the AI replies and the minutes change together. What was already said, and what you typed, stays as it was.

## Working with a department

![A department office](images/office.en.jpg)

1. Click the manager, press **Settings** and choose its AI. A capable model works best here, because it plans, assigns and checks.
2. Press **Hire staff**. Give each person a name, a role, an AI and a look. Several people can use the same AI, but they share its quota.
3. Tell the manager what you want. It assigns the work, checks what comes back, returns weak work up to twice, and then reports to you.

You can also talk to one person directly, press **Assign** to give them a job yourself, stop or retry a job, hand it to someone else, or ask for a second opinion with **Get a review**.

## Approvals

When an agent asks before doing something, its nameplate turns red. Click it to read the full request, then press **Allow once** or **Deny**. Nobody in the building can approve for you.

How often you are asked depends on the AI:

| AI | Writing files in its working folder | Running commands |
|---|---|---|
| Local models | Always asks | Always asks. An approved command runs directly on your computer |
| Claude | Always asks | Always asks |
| Codex | Does not ask | Runs inside its own limits; asks before going outside them or online |
| Other agents | The agent decides | The agent decides |

If an agent is set to approve automatically in its own settings, AgentTower cannot change that. It warns you when it can tell.

## Output

![Running a finished page](images/output.en.jpg)

**See output** shows the files a job produced. **▶ Run** opens a web page or runs a script on a temporary copy, inside a sandbox with no internet and no access to your other files. Everything is also in the `work/` folder.

## The boardroom and the secretary

![A boardroom summary](images/boardroom.en.jpg)

Tell the secretary what you want in one sentence. It drafts a topic, picks the departments and writes a question for each. The meeting starts when you press **Hold meeting**: managers report, respond to each other, and the secretary writes the summary. Follow-ups go to the departments only after you press **Agree and hand out**. When they are finished, the secretary reports back once.

- You can hold a meeting without the secretary: pick at least two departments and a topic, and one of the managers writes the summary.
- You can add a comment during the meeting, or end it at any time.
- **Minutes** keeps every meeting: who attended, what was said, the summary, what you agreed to and how each follow-up went. You can download them as text.
- Each department uses its AI once per round, and the summary uses one more. A meeting of three departments takes about seven calls. What is said is sent to the AI of every department in the room, so leave a department out if its AI company should not see it.

## Your own projects

A department can work on a git project on your computer. AgentTower makes a new branch (`office/…`) and a separate copy for staff, and leaves your original files alone. Staff do not commit; you look at the changes and decide.

**Add department → Import a project in progress** lists projects you worked on in the last 90 days with Claude Code, Codex, Cursor, Antigravity or Grok CLI. Choose one and the form is filled in for you.

- It searches only when you press the button. It reads folder names and dates, not your conversations, and the list is not saved.
- You can bring uncommitted changes along. Files that look like passwords or keys, such as `.env` and `*.pem`, are left out, and you are told which.
- Earlier conversations are not carried over. The manager works out where things stand from the files and commit history.
- If the other agent is still open, it keeps editing the original. The two copies do not sync.

## Model and effort

Click a person, then **Settings**. The choices come from the AI itself; if it does not offer any, its own setting is used and the page says so.

With effort on **Auto (by difficulty)**, the manager marks each job light, normal or hard, and that becomes low, medium or high effort. Work that is sent back goes up one level, to the limit you set. Auto changes effort only, not the model; to use a different model for difficult work, set **For hard jobs, use**. Higher effort uses more quota.

## HR

- **AI usage** shows how much of each quota is used and when it resets, for AIs that report it, such as Antigravity. API keys are billed by usage, and local models have no limit. For the rest the page says the figure is not available, and marks the AI as soon as someone runs out.
- **Manage AI** turns an AI on or off for the whole building. Turning it off does not uninstall it or sign you out. If staff still use it, move them to another AI first.

## Adding another AI

Any agent that speaks the [Agent Client Protocol](https://agentclientprotocol.com), or any model service with an OpenAI-style API, can be added in a file called `app/my-ai.json`:

```json
{
  "agents": [{ "label": "My agent", "cmd": "my-agent", "args": ["acp"] }],
  "models": [{ "label": "Cloud model", "base": "https://openrouter.ai/api/v1", "model": "model-name", "keyEnv": "OPENROUTER_API_KEY" }]
}
```

Write the *name* of the environment variable that holds the key, never the key itself. This can only be done in the file, not in the web page, so that no other program can use the page to add commands.

## Good to know

- Department rules and "stay in your own department" are instructions to an AI, not a technical wall. An agent that may run commands can read other files on your computer. See [Security](../SECURITY.md).
- Small local models may misread assignments or use tools wrongly. Give the manager the strongest model you have.
- If one department stops, the others carry on and it restarts by itself.
