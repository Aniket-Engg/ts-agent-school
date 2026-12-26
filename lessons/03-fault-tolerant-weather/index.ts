import 'dotenv/config';
import OpenAI from 'openai';
import { z } from 'zod';

const client = new OpenAI({
  baseURL: 'https://openrouter.ai/api/v1',
  apiKey: process.env.OPENROUTER_API_KEY,
});

// 1. Define Zod Schemas (Single source of truth for validation & TypeScript types)
const WeatherSchema = z.object({
  city: z.string().min(1).describe('Name of the city, e.g. Tokyo'),
});

const ConvertTempSchema = z.object({
  celsius: z.number().describe('Temperature in Celsius to convert to Fahrenheit'),
});

// 2. Local TypeScript Functions (Now hardened against network & HTTP errors)
async function getLiveWeather({ city }: z.infer<typeof WeatherSchema>) {
  try {
    // Paste your exact geoUrl from Lesson 02 here:
    const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1`;
    const geoRes = await fetch(geoUrl);
    if (!geoRes.ok) {
      return JSON.stringify({ error: `Geocoding API failed with status ${geoRes.status}` });
    }

    const geoData = (await geoRes.json()) as any;
    if (!geoData.results || geoData.results.length === 0) {
      return JSON.stringify({ error: `City "${city}" not found.` });
    }

    const { name, country, latitude, longitude } = geoData.results[0];

    // Paste your exact weatherUrl from Lesson 02 here:
    const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,wind_speed_10m`;
    const weatherRes = await fetch(weatherUrl);
    if (!weatherRes.ok) {
      return JSON.stringify({ error: `Weather API failed with status ${weatherRes.status}` });
    }

    const weatherData = (await weatherRes.json()) as any;

    return JSON.stringify({
      city: `${name}, ${country}`,
      temperature_celsius: weatherData.current.temperature_2m,
      windspeed_kmh: weatherData.current.wind_speed_10m,
    });
  } catch (err) {
    return JSON.stringify({
      error: `Network error fetching weather: ${(err as Error).message}`,
    });
  }
}

function convertToFahrenheit({ celsius }: z.infer<typeof ConvertTempSchema>) {
  const fahrenheit = (celsius * 9) / 5 + 32;
  return JSON.stringify({
    celsius,
    fahrenheit: Number(fahrenheit.toFixed(1)),
  });
}

// 3. The Tool Registry (Replaces manual JSON schemas + brittle if/else routing)
const toolRegistry = {
  getLiveWeather: {
    description: 'Get the current temperature in Celsius and wind speed for any city.',
    schema: WeatherSchema,
    execute: getLiveWeather,
  },
  convertToFahrenheit: {
    description: 'Convert a temperature from Celsius to Fahrenheit.',
    schema: ConvertTempSchema,
    execute: convertToFahrenheit,
  },
};

type ToolName = keyof typeof toolRegistry;

// Auto-generate OpenAI tool definitions from our Zod schemas
const tools: OpenAI.Chat.ChatCompletionTool[] = Object.entries(toolRegistry).map(
  ([name, tool]) => ({
    type: 'function',
    function: {
      name,
      description: tool.description,
      parameters: z.toJSONSchema(tool.schema) as Record<string, unknown>,
    },
  })
);

// 4. The Fault-Tolerant Agent Loop
async function runAgent(userPrompt: string) {
  const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
    { role: 'user', content: userPrompt },
  ];

  while (true) {
    const res = await client.chat.completions.create({
      model: 'openrouter/free',
      messages,
      tools,
    });

    const msg = res.choices[0].message;
    messages.push(msg);

    if (!msg.tool_calls) {
      console.log('\nAgent:', msg.content);
      break;
    }

    for (const call of msg.tool_calls) {
      if (call.type !== 'function') continue;

      const toolName = call.function.name as ToolName;
      const tool = toolRegistry[toolName];

      // Fault Guard 1: Unknown / hallucinated tool name
      if (!tool) {
        console.log(`-> Blocked unknown tool: "${toolName}"`);
        messages.push({
          role: 'tool',
          tool_call_id: call.id,
          content: JSON.stringify({ error: `Tool "${toolName}" does not exist.` }),
        });
        continue;
      }

      // Fault Guard 2: Malformed JSON arguments from the LLM
      let rawArgs: unknown;
      try {
        rawArgs = JSON.parse(call.function.arguments);
      } catch {
        console.log(`-> Invalid JSON from LLM for ${toolName}`);
        messages.push({
          role: 'tool',
          tool_call_id: call.id,
          content: JSON.stringify({ error: 'Arguments must be valid JSON.' }),
        });
        continue;
      }

      // Fault Guard 3: Runtime schema validation with Zod (Self-healing!)
      const parsed = tool.schema.safeParse(rawArgs);
      if (!parsed.success) {
        console.log(`-> Validation failed for ${toolName}:`, parsed.error.issues);
        messages.push({
          role: 'tool',
          tool_call_id: call.id,
          content: JSON.stringify({
            error: 'Invalid arguments',
            issues: parsed.error.issues,
          }),
        });
        continue;
      }

      // Execute safely via registry lookup
      console.log(`-> Routing to ${toolName}(${JSON.stringify(parsed.data)})`);
      const result = await (tool.execute as (args: any) => any)(parsed.data);

      messages.push({
        role: 'tool',
        tool_call_id: call.id,
        content: result,
      });
    }
  }
}

runAgent('Compare the current weather in Tokyo and New York, and tell me both temperatures in Fahrenheit.');
