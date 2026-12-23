# Lesson 00: Hello World Agent

Welcome to your first AI agent! In ~30 lines of TypeScript, this lesson demonstrates the core secret behind every AI agent framework: **an LLM cannot execute code on its own—it can only ask *your* code to run a function and return the result.**

## ▶️ Run This Lesson

From the root of the repository, run:

```bash
npm run lesson:00
```

### Expected Output
```text
-> Running helloWorld()
Agent: Hello, World!
```

---

## 🔍 How It Works (Step-by-Step)

Even for a simple `"Hello, World!"`, the `while` loop makes **two round-trips** to the LLM:

1. **Pass 1 — The Decision:**
   We send the user prompt (`"Call the helloWorld tool."`) along with a JSON description of `helloWorld`. The LLM sees the tool description and replies with a `tool_calls` object instead of plain text.
2. **Local Execution:**
   Our code checks `if (!msg.tool_calls)`. Since a tool was requested, we execute `helloWorld()` locally on our machine and push the returned string (`"Hello, World!"`) into the `messages` array with `role: 'tool'`.
3. **Pass 2 — The Final Answer:**
   The loop repeats and sends the updated `messages` history back to the LLM. Now that the model sees the tool's output in the conversation history, it responds with plain text (`Agent: Hello, World!`), `msg.tool_calls` is empty, and the `while` loop breaks.

---

## 🧪 Try Experimenting

Before moving to the next lesson, try tweaking `index.ts` to see how the LLM reacts:
* **Skip the tool:** Change the user prompt to `"What is 2 + 2?"`. Notice how `-> Running helloWorld()` never prints because the LLM decides it doesn't need the tool.
* **Inspect the memory:** Add `console.log(JSON.stringify(messages, null, 2))` after the `while` loop ends to see the exact 4 messages (`user` → `assistant` tool call → `tool` result → `assistant` final reply) that powered the agent.
