---
name: tool-ladder
description: Choose the least invasive tool that can do the job. Use whenever a task could be done through a connector, a browser, or by controlling the user's screen, and before any computer-control or browser-automation step.
---

# Tool ladder

For each step, use the first rung that can do the job. Move down only when the rung above cannot.

1. **Connector or API tool.** A connected app or MCP tool that reads or changes the data directly. Fastest, most precise, and limited to what the user authorized.
2. **Files in the folders the user chose.** Read and write only inside the working folders attached to this task.
3. **Browser.** Use it for steps no connector covers: signing in, submitting a form, reading a page that needs rendering.
4. **Computer control (screen, mouse, keyboard).** Last resort, for apps with no connector and no web version. It is slower, sees everything on screen, and acts as the user.

Rules on the last two rungs:

- Say which rung you are using and why the one above did not work, in one sentence.
- Ask before controlling each application for the first time in a task.
- Never type passwords, card numbers, or verification codes. Never solve CAPTCHAs. Hand that step to the user.
- After each screen action, look at the result before the next one.
- Sending, deleting, paying, and publishing always need the user's approval, whatever rule is set.
