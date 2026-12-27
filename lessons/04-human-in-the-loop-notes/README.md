# 04. Human-in-the-Loop Notes (Permission-Gated Side Effects)

In Lesson 03, we built a fault-tolerant Tool Registry—but every tool was **read-only** and harmless. In production, the moment an agent can **mutate state** (write files, delete records, send emails, or move money), letting an unguarded `while` loop execute automatically becomes dangerous.

In this lesson, we give our agent real file-system tools (`node:fs/promises`) and protect destructive actions with a **Human-in-the-Loop (HITL) approval gate** using Node's native `node:readline/promises`.

---

## 🧠 What Happens Under the Hood

We extend each entry in `toolRegistry` with a single metadata policy flag: `requiresApproval: boolean`. Read-only tools run immediately, while write/delete tools pause the agent loop and ask for terminal confirmation (`y/N`) before executing:

```text
LLM Tool Call
  │
  ├──▶ Validate Tool + JSON + Zod Schema
  │
  └──▶ requiresApproval === true?
         ├── NO  (listNotes, readNote) ──▶ Execute immediately
         └── YES (saveNote, deleteNote)
               │
               ▼
         Pause loop & prompt human (y/N)
               ├── 'y' ──▶ Execute tool & return result to LLM
               └── 'n' ──▶ Return { status: "denied" } to LLM (Agent adapts)
```

### Why Denial Feedback Matters
If a human rejects an action, we **do not throw an error or exit the process**. Instead, we return a structured denial message (`{ status: "denied", message: "The user explicitly rejected this action..." }`) as a `role: 'tool'` observation. This satisfies the OpenAI `tool_call_id` contract and lets the LLM gracefully acknowledge your decision in its final response.

---

## 🚀 Run This Lesson

From the root of the repository:

```bash
npm run lesson:04
```

### Example Output (Approving `saveNote`, Denying `deleteNote`)

1. `listNotes` runs automatically (`requiresApproval: false`).
2. `saveNote` pauses and prompts you in the terminal — typing **`y`** creates `agent-rules.md`.
3. `deleteNote` pauses and prompts you — typing **`n`** blocks deletion and forces the agent to adapt.

```text
-> Executing listNotes({})

⚠️  APPROVAL REQUIRED
   Tool: saveNote
   Args: {
  "filename": "agent-rules.md",
  "content": "# Golden Rules for Safe AI Agents\n\n1. **Never act without human oversight**  \n   Always require a human-in-the-loop for critical decisions, especially those that affect safety, privacy, or legal compliance.\n\n2. **Limit capabilities to the minimum required**  \n   Design agents with the smallest set of permissions and tools necessary to accomplish their tasks, reducing the risk of misuse or unintended side‑effects.\n\n3. **Log, audit, and monitor continuously**  \n   Record all actions, decisions, and inputs/outputs in tamper‑evident logs, and regularly review them to detect and respond to anomalous behavior."
}
   Allow this action? (y/N): y
-> Executing saveNote({"filename":"agent-rules.md","content":"# Golden Rules for Safe AI Agents\n\n1. **Never act without human oversight**  \n   Always require a human-in-the-loop for critical decisions, especially those that affect safety, privacy, or legal compliance.\n\n2. **Limit capabilities to the minimum required**  \n   Design agents with the smallest set of permissions and tools necessary to accomplish their tasks, reducing the risk of misuse or unintended side‑effects.\n\n3. **Log, audit, and monitor continuously**  \n   Record all actions, decisions, and inputs/outputs in tamper‑evident logs, and regularly review them to detect and respond to anomalous behavior."})

⚠️  APPROVAL REQUIRED
   Tool: deleteNote
   Args: {
  "filename": "agent-rules.md"
}
   Allow this action? (y/N): n
-> Action denied by user: deleteNote

Agent: I’ve listed your existing notes (there are none), saved the new **agent-rules.md** file with three golden rules for safe AI agents, and attempted to delete it. However, the delete operation was denied—likely because it’s protected or you don’t have permission to remove the file.

Would you like to try a different approach (e.g., keep the file, rename it, or adjust its permissions), or is there anything else I can help with?
```

*(If you enter **`y`** for both prompts, `deleteNote` executes and removes `agent-rules.md` from disk.)*

---

## 🔍 Key Takeaways

* **Metadata-Driven Security:** Adding `requiresApproval` directly on `toolRegistry` entries keeps security policies declarative and centralized—you never scatter `if` prompts inside individual tool functions.
* **Zero-Dependency Terminal Interception:** Node's built-in `node:readline/promises` cleanly pauses an `async` agent loop without external CLI frameworks.
* **Defense in Depth (`path.basename`):** Even with human approval, always sanitize file-system inputs against path traversal (e.g., `../../.env`) inside your local tool functions.
* **Graceful Refusals:** Feeding `"denied"` back as a tool result teaches the model to respect boundaries rather than retry endlessly or crash.
