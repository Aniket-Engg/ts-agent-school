# Lesson 01: Live Weather Agent (Tool Arguments & Real APIs)

In Lesson 00, our agent called a parameterless function that returned a hardcoded string. In this lesson, we connect our agent to the **real internet** and teach the LLM how to extract structured arguments from natural language.

When asked *"What is the weather in New Delhi right now, and should I wear a jacket?"*, the agent extracts `"New Delhi"`, fetches real-time meteorological data via Open-Meteo (no extra API key required), and reasons over that live data to give practical clothing advice.

## ▶️ Run This Lesson

From the root of the repository, run:

```bash
npm run lesson:01
```

### Expected Output
```text
-> Calling getLiveWeather("New Delhi")

Agent: The current weather in New Delhi is **16.3°C** with a light wind speed of **4.5 km/h**. Since the temperature hovers around 16°C (which is cool for the region), a **light jacket** is advisable, especially if you're sensitive to cooler conditions or heading outside during early morning/evening hours. The low wind speed won’t make it feel significantly colder, but layering with a light jacket is a safe choice for comfort. 😊
```
*(Temperature and wind speed will reflect live conditions at the time you run the script!)*

---

## 🔍 What's New in This Lesson

1. **JSON Schema `parameters`:**
   Inside `tools`, we define an input schema requiring a `city` string. The LLM reads this schema, extracts `"New Delhi"` from the user's sentence, and returns `{"city":"New Delhi"}` as a JSON string inside `call.function.arguments`.
2. **Parsing Arguments (`JSON.parse`):**
   Because LLMs always return tool arguments as serialized JSON text, our loop parses `call.function.arguments` before passing `args.city` into our local async function.
3. **Chaining Real APIs Inside a Tool:**
   Instead of forcing the LLM to guess latitude and longitude coordinates, `getLiveWeather` accepts a human-friendly city name, resolves its coordinates via Open-Meteo's Geocoding API, and fetches real-time conditions from the Forecast API.
4. **Strict OpenAI SDK Types:**
   We replace `any` from Lesson 00 with `OpenAI.Chat.ChatCompletionTool` and `OpenAI.Chat.ChatCompletionMessageParam` for full TypeScript autocomplete and type safety.

---

## 🧪 Try Experimenting

* **Compare two cities at once:** Change the prompt to `"Compare the current weather in New Delhi and Tokyo, and tell me which one is colder."` Watch the LLM emit **two parallel `tool_calls`** in a single turn!
* **Test an imaginary place:** Ask `"What's the weather in Atlantis City?"` to see how the agent handles it gracefully.
