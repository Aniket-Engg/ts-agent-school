# 🎓 ts-agent-school

Learn how AI agents actually work under the hood in TypeScript—**zero frameworks, zero magic, just clean code.**

Inspired by [solidity-school](https://github.com/Aniket-Engg/solidity-school), this repo brings the same hands-on, first-principles learning style to TypeScript AI agents.

At its core, an AI agent is just a **stateless LLM wrapped inside a stateful `while` loop** with a list of functions it can ask your code to run.

Each lesson lives in its own folder with a runnable `index.ts` file and a step-by-step `README.md` explaining the concept. Every script runs free using OpenRouter's free tier.

---

## 🧠 The Core Mental Model

```text
  ┌──────────────────────────────────────────────────────────┐
  │                     THE AGENT LOOP                       │
  │                                                          │
  │   1. User Prompt ──▶ [ messages ] ──▶ 2. Call LLM      │
  │                            ▲                 │           │
  │                            │           Needs a tool?     │
  │                            │            /         \      │
  │                   4. Append Result    YES          NO    │
  │                            │          /             \    │
  │                   3. Run Local TS ◀──┘               ▼   │
  │                      Function               5. Final Reply
  └──────────────────────────────────────────────────────────┘
```

---

## 🚀 Quick Start

### 1. Clone & install dependencies
```bash
git clone https://github.com/Aniket-Engg/ts-agent-school.git
cd ts-agent-school
npm install
```

### 2. Get a free API key
1. Sign up at [OpenRouter](https://openrouter.ai) (no credit card required).
2. Create an API key on the [Keys page](https://openrouter.ai).
3. Copy `.env.example` to `.env` and paste your key:
```bash
cp .env.example .env
```
```env
OPENROUTER_API_KEY=sk-or-v1-your-key-here
```

### 3. Run your first lesson
```bash
npx tsx lessons/00-hello-world/index.ts
```

---

## 📚 Curriculum

Click into any lesson folder to read the breakdown and run the code:

| Lesson | Folder | What You'll Learn |
| :--- | :--- | :--- |
| **00. Hello World** | [00-hello-world](./lessons/00-hello-world) | The raw `while` loop, tool definitions, and parameterless function calling. |
| **01. Live Weather Agent** | [01-live-weather-agent](./lessons/01-live-weather-agent) | Tool Arguments & Real APIs. |
| **02. Weather Comparator** | [02-weather-comparator](./lessons/02-weather-comparator) | Dispatching multiple tools inside one reasoning loop. |
| **03. Fault Tolerant Weather** | [03-fault-tolerant-weather](./lessons/03-fault-tolerant-weather) | Tool Registry & Self-Healing Zod Validation. |
| **04. Human-in-the-Loop** | [04-human-in-the-loop-notes](./lessons/04-human-in-the-loop-notes) | Terminal approval gates before running sensitive actions. |
| **05. Persistent Memory** | [05-persistent-memory-chat](./lessons/05-persistent-memory-chat) | Multi-turn CLI chat, disk persistence, and boundary-safe pruning. |
| **06. Agentic RAG** | [06-agentic-rag-docs](./lessons/06-agentic-rag-docs) | Chunking, embeddings, and cosine-similarity search exposed as a tool. |

---

## 🛠️ Tech Stack
* **Language:** TypeScript (executed directly via `tsx`)
* **SDK:** Official `openai` Node SDK (pointed at `https://openrouter.ai/api/v1`)
* **Validation:** `zod` (single-source schemas for JSON Schema generation, runtime validation, and TS types)
* **Models:** `openrouter/free` (automatically routes to active free tool-capable models)

---

## 🤝 Contributing

Have an idea for a clean, beginner-friendly lesson (e.g., MCP servers, streaming responses, or multi-agent handoffs)? Feel free to open an issue or submit a PR!

## 📄 License

MIT
