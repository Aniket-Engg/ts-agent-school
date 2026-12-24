import 'dotenv/config';
import OpenAI from 'openai';

const client = new OpenAI({
  baseURL: 'https://openrouter.ai/api/v1',
  apiKey: process.env.OPENROUTER_API_KEY,
});

// 1. Define TWO tools now (same clean JSON Schema style as Lesson 01)
const tools: OpenAI.Chat.ChatCompletionTool[] = [
  {
    type: 'function',
    function: {
      name: 'getLiveWeather',
      description: 'Get the current temperature in Celsius and wind speed for any city.',
      parameters: {
        type: 'object',
        properties: {
          city: { type: 'string', description: 'Name of the city, e.g. Tokyo' },
        },
        required: ['city'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'convertToFahrenheit',
      description: 'Convert a temperature from Celsius to Fahrenheit.',
      parameters: {
        type: 'object',
        properties: {
          celsius: { type: 'number', description: 'Temperature in Celsius' },
        },
        required: ['celsius'],
      },
    },
  },
];

// 2. Local TypeScript functions
async function getLiveWeather(city: string) {
  const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1`;
  const geoRes = await fetch(geoUrl);
  const geoData = (await geoRes.json()) as any;

  if (!geoData.results || geoData.results.length === 0) {
    return JSON.stringify({ error: `City "${city}" not found.` });
  }

  const { name, country, latitude, longitude } = geoData.results[0];

  const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,wind_speed_10m`;
  const weatherRes = await fetch(weatherUrl);
  const weatherData = (await weatherRes.json()) as any;

  return JSON.stringify({
    city: `${name}, ${country}`,
    temperature_celsius: weatherData.current.temperature_2m,
    windspeed_kmh: weatherData.current.wind_speed_10m,
  });
}

function convertToFahrenheit(celsius: number) {
  const fahrenheit = (celsius * 9) / 5 + 32;
  return JSON.stringify({
    celsius,
    fahrenheit: Number(fahrenheit.toFixed(1)),
  });
}

// 3. The Agent Loop (Now routing between multiple tools!)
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
    console.log('msg--->', msg)
    messages.push(msg);

    if (!msg.tool_calls) {
      console.log('\nAgent:', msg.content);
      break;
    }

    for (const call of msg.tool_calls) {
      if (call.type !== 'function') continue;

      const args = JSON.parse(call.function.arguments);
      let result = '';

      // Simple routing based on the tool name the LLM chose
      if (call.function.name === 'getLiveWeather') {
        console.log(`-> Calling getLiveWeather("${args.city}")`);
        result = await getLiveWeather(args.city);
      } else if (call.function.name === 'convertToFahrenheit') {
        console.log(`-> Calling convertToFahrenheit(${args.celsius})`);
        result = convertToFahrenheit(args.celsius);
      }

      messages.push({
        role: 'tool',
        tool_call_id: call.id,
        content: result,
      });
    }
  }
}

runAgent('Compare the current weather in Tokyo and New York, and tell me both temperatures in Fahrenheit.');
