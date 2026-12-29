# 05. Persistent Memory Chat (Multi-Turn CLI & Safe Context Pruning)

Up through Lesson 04, every script was **single-turn and stateless**—once `runAgent()` finished, the process exited and forgot everything. Real CLI agents (like Claude Code) run an **interactive multi-turn loop**, persist conversation state to disk across restarts, and trim older messages without breaking tool-call pairing rules.

In this lesson, we wrap our inner **Tool Execution Loop** inside an outer **Interactive Chat Loop** (`You > `) backed by `session.json`.

---

## 🧠 What Happens Under the Hood

This architecture uses **two nested `while` loops** plus a **turn-boundary context slicer**:

```text
Outer Loop: Interactive CLI (readline)
  ├── User types slash command (/history, /clear, /exit) ──▶ Handle locally
  └── User sends prompt ──▶ Push { role: 'user' } to messages[]
        │
        ▼
      Inner Loop: Agent Execution (while true)
        ├── 1. pruneMessages() slices history safely at a 'user' turn boundary
        ├── 2. Send windowed messages + tools to LLM
        ├── 3. If tool_calls ──▶ Validate with Zod, execute, push 'tool' reply, repeat
        └── 4. If final text ──▶ Print reply, exit inner loop, save session.json
```

### Why Naive `.slice(-N)` Breaks Tool-Calling Agents
OpenAI's Chat Completions API enforces a strict structural rule: every `role: 'tool'` message **must** immediately follow an `assistant` message containing the matching `tool_calls` array. If you naively slice the last `N` messages (`messages.slice(-10)`), you risk cutting right between an `assistant(tool_calls)` message and its `tool` response—causing a `400 Bad Request` API crash.

Our `pruneMessages()` helper prevents this by advancing the start index until it lands cleanly on a **`role: 'user'`** boundary, keeping the `system` prompt pinned at index `0`.

---

## 🚀 Run This Lesson

From the root of the repository:

```bash
npm run lesson:05
```

### Slash Commands
* `/history` — Print the total number of stored messages in `session.json`.
* `/clear` — Reset the conversation back to the system prompt and overwrite `session.json`.
* `/exit` — Gracefully close the CLI session (your history remains saved for next launch).

### Example Output

```text
💬 Persistent Memory Agent Ready! Commands: /history, /clear, /exit

You > hi how are you

Agent: Hi! I'm doing well, thanks for asking. How can I help you today?

You > show me some web3 jobs

Agent: I don’t have live web access to pull current openings from job boards, but here are common Web3 roles:

- Smart contract engineer (Solidity, Rust, Move)
- Web3 frontend / full-stack engineer (ethers, wagmi, subgraph)
- Protocol engineer / network ops
- DeFi protocol analyst
- Web3 security researcher
- Token economist / growth for Web3
- DAO operations / community lead
- Technical writer / developer advocate

If you tell me what you want — e.g., remote-only, a specific chain (Ethereum, Solana, etc.), or seniority level — I can narrow it down.

You > /history

📜 Total stored messages: 5

You > /exit
```

*(Restart `npm run lesson:05` afterwards and you will see `(Restored 4 messages from session.json)`—the agent remembers your previous session automatically.)*

---

## 🔍 Key Takeaways

* **Two-Loop Mental Model:** Separate the **Outer Conversation Loop** (human input & disk persistence) from the **Inner Reasoning Loop** (LLM tool calls & observations).
* **Boundary-Safe Context Pruning:** Never slice conversation history arbitrarily; always trim at complete `user` turn boundaries while preserving the `system` prompt.
* **Local Meta-Commands:** Intercept `/commands` before appending to `messages[]` so utility actions don't waste tokens or pollute LLM context.
* **Single-Source Zod Schemas:** Every tool uses one Zod definition to generate its JSON Schema (`z.toJSONSchema`), validate arguments (`.safeParse`), and infer TypeScript types (`z.infer`).
