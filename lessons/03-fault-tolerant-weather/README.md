# 03. Fault-Tolerant Weather (Tool Registry & Self-Healing Zod Validation)

In Lesson 02, our agent chained multiple tools together—but our code was fragile. If the LLM hallucinated a tool name, emitted malformed JSON, passed `"twenty"` instead of `20`, or hit a flaky network request, the entire Node.js process crashed.

In this lesson, we upgrade our Weather Comparator with a **Tool Registry** and **four defensive fault-tolerance layers** so errors are caught and fed back to the model—allowing the agent to **self-correct** instead of crashing.

---

## 🧠 What Happens Under the Hood

Instead of separating tool definitions from execution with `if / else if` chains, we group each tool's **description**, **Zod schema**, and **execute function** into a single `toolRegistry` dictionary, and guard every step of execution:

```text
LLM Tool Call
  │
  ├──▶ 1. Tool Exists?      ── NO  ──▶ Return error to LLM (Self-Correct)
  ├──▶ 2. Valid JSON?       ── NO  ──▶ Return SyntaxError to LLM (Self-Correct)
  ├──▶ 3. Zod safeParse()?  ── NO  ──▶ Return validation issues to LLM (Self-Correct)
  └──▶ 4. API / Network OK? ── NO  ──▶ Catch & return HTTP/network error to LLM
          │
         YES ──▶ Execute local TypeScript function safely
```

### Why Returning Errors Works
In an agent loop, **an error isn't fatal—it's just another observation**. By catching failures and appending them to `messages` with `role: 'tool'`, the LLM reads what went wrong on the next `while` iteration and automatically fixes its tool name, JSON syntax, or argument types.

---

## 🚀 Run This Lesson

From the root of the repository:

```bash
npm run lesson:03
```

### Example Output

```text
-> Routing to getLiveWeather({"city":"Tokyo"})
-> Routing to getLiveWeather({"city":"New York"})
-> Routing to convertToFahrenheit({"celsius":0.8})
-> Routing to convertToFahrenheit({"celsius":4.2})

Agent: Here are the current temperatures in **Fahrenheit** for each city:

- **Tokyo**: 33.4 °F  
- **New York**: 39.6 °F  

So currently, New York is warmer than Tokyo by about 6.2 °F.
```

---

## 🔍 Key Takeaways

* **Single Source of Truth:** Zod generates both compile-time TypeScript types (`z.infer`) and runtime JSON Schemas (`z.toJSONSchema`) from one definition.
* **Clean Dictionary Routing:** `const tool = toolRegistry[toolName]` replaces brittle `if / else if` blocks as your agent's toolset grows.
* **Never Break the `tool_call_id` Contract:** OpenAI-compatible APIs require a `role: 'tool'` response for *every* `tool_call_id` the model emits—even when a tool fails or doesn't exist.
* **Treat LLM Output Like Untrusted User Input:** Always parse JSON inside a `try/catch` and validate arguments with `.safeParse()` before executing local code.
