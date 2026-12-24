# 02. Weather Comparator (Multi-Tool Routing & Chaining)

In Lesson 01, our agent had a single tool (`getLiveWeather`). Once an agent has **multiple tools**, two new things happen inside the `while` loop:

1. **Tool Routing:** Your TypeScript code has to inspect `call.function.name` and route execution to the right local function.
2. **Tool Chaining (Parallel & Sequential):** The LLM can call the same tool multiple times in parallel (fetching Tokyo and New York together) and then feed those results into a second tool (`convertToFahrenheit`) on the next loop iteration.

---

## 🧠 What Happens Under the Hood

When you ask: *"Compare the current weather in Tokyo and New York, and tell me both temperatures in Fahrenheit"*, the agent loop runs across **3 turns**:

```text
Turn 1 (Parallel Calls):
  LLM ──▶ getLiveWeather("Tokyo")     ──▶ 8.4°C
      ──▶ getLiveWeather("New York")  ──▶ 15.8°C

Turn 2 (Sequential Chaining):
  LLM ──▶ convertToFahrenheit(8.4)    ──▶ 47.1°F
      ──▶ convertToFahrenheit(15.8)   ──▶ 60.4°F

Turn 3 (Final Synthesis):
  LLM ──▶ "The current temperature in Tokyo is 47.1°F, and in New York, it is 60.4°F..."
```

Notice that **you never wrote a workflow or state machine** telling the LLM to fetch weather first and convert units second. The LLM figured out the dependency order on its own from your tool descriptions.

---

## 🚀 Run This Lesson

From the root of the repository:

```bash
npx tsx lessons/02-weather-comparator/index.ts
or
npm run lesson:02
```

### Example Output

```text
-> Calling getLiveWeather("Tokyo")
-> Calling getLiveWeather("New York")
-> Calling convertToFahrenheit(8.4)
-> Calling convertToFahrenheit(15.8)

Agent: The current temperature in Tokyo is 47.1°F, and in New York, it is 60.4°F. New York is currently warmer than Tokyo.
```

---

## 🔍 Key Takeaways

* **Tools are just an array of schemas:** Adding a new capability to an agent is as simple as appending another object to the `tools` array and handling its `name` in your loop.
* **Parallel tool calls come for free:** Because `msg.tool_calls` is an array, iterating over it with a `for...of` loop automatically handles multiple simultaneous requests from the model.
* **Notice the friction (Preview of Lesson 03):** Look closely at how we routed tools (`if / else if`) and parsed arguments (`JSON.parse(call.function.arguments)`). What happens when we have 10 tools, or the LLM passes `"twenty"` instead of `20` for `celsius`? In the next lesson, we'll replace manual `if/else` routing and blind `JSON.parse` with a **Tool Registry** and **Zod runtime validation**.
