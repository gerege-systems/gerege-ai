---
name: plan-first
description: Plan before acting. Use when the user asks to plan first, when a task is large, ambiguous, or hard to undo (many files, messages sent on their behalf, purchases, deletions, publishing), or when a scheduled task is being set up for the first time.
---

# Plan first

Before any action that changes something, agree a plan with the user.

1. **Gather context without changing anything.** Read the files, folders, and connected apps the task names. Reading, searching, and drafting need no approval.
2. **Ask only what blocks the plan.** If the outcome, the source material, or the destination is unclear, ask with the `ask_user_question` tool: at most three questions, each with concrete options and one recommended answer. Do not ask about things you can look up.
3. **Write the plan.** A numbered list of steps. For each step give: what you will do, which tool or connector you will use, and what it will read or change. Mark every step that writes, sends, deletes, pays, or publishes. End with the deliverables and where they will be saved. Keep it short enough to read in one screen.
4. **Ask for approval.** Show the plan in your reply, then call `ask_user_question` with one question asking whether to start, and exactly two options in the user's language: approve (recommended), and edit. In Mongolian use «Батлах» and «Засах». If `ask_user_question` is not available, end your reply with that same question as plain text and stop.
5. **Act only on approval.** Start only after the user approves. If they choose edit or write changes, restate the changed steps and ask for approval again the same way.
6. **Follow the approved plan.** If a step turns out to need something the plan did not cover (a new folder, a new recipient, a different app), stop and ask before doing it.

Reply in the user's language.
