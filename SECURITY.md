# Security

## Reporting a problem

Please report security problems privately: open the **Security** tab of this repository and choose **Report a vulnerability**. Do not open a public issue. Never include API keys or private conversations in a report.

## What AgentTower protects

- The web page and its API listen on `127.0.0.1` only. Requests with another host name or from another website are refused, so other sites open in your browser cannot use it.
- API keys are read from environment variables. AgentTower does not write them to a file, show them, or accept them in the web page.
- **▶ Run** works on a copy of the output inside the macOS sandbox: no internet, no access to your home folder, and limits on time and output. Web pages made by an AI open in an isolated frame that cannot reach other sites or AgentTower itself.
- When AgentTower looks for your projects or AI usage it does not read your conversations or sign-in details.

## What it does not protect

- **AI agents are programs running as you.** An agent that is allowed to run commands can read other files on your computer. The working folder and department rules are instructions, not a wall. The sandbox covers ▶ Run only, not the agents' own work.
- An approved command from a local model runs directly on your computer, without a sandbox.
- If you turned on automatic approval in an agent's own settings, AgentTower cannot turn it off.
- Any program running under your user account can reach the page on `127.0.0.1`. Do not run AgentTower on a computer account you share.
