import 'dotenv/config';
import OpenAI from 'openai';

const client = new OpenAI({
  baseURL: 'https://openrouter.ai/api/v1',
  apiKey: process.env.OPENROUTER_API_KEY,
});

// 1. Define the tool and its JSON Schema parameter
const tools: OpenAI.Chat.ChatCompletionTool[] = [
  {
    type: 'function',
    function: {
      name: 'getLiveWeather',
      description: 'Get the current temperature and wind speed for any city by name.',
      parameters: {
        type: 'object',
        properties: {
          city: { type: 'string', description: 'Name of the city, e.g. New Delhi' },
        },
        required: ['city'],
      },
    },
  },
];

// 2. Local TypeScript function: Geocodes city -> coordinates, then fetches live weather
async function getLiveWeather(city: string) {
  const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1`;
  const geoRes = await fetch(geoUrl);
  const geoData = await geoRes.json() as any;

  if (!geoData.results || geoData.results.length === 0) {
    return JSON.stringify({ error: `City "${city}" not found.` });
  }

  const { name, country, latitude, longitude } = geoData.results[0];

  const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,wind_speed_10m`;
  const weatherRes = await fetch(weatherUrl);
  const weatherData = await weatherRes.json() as any;

  return JSON.stringify({
    city: `${name}, ${country}`,
    temperature_celsius: weatherData.current.temperature_2m,
    windspeed_kmh: weatherData.current.wind_speed_10m,
  });
}

// 3. The Agent Loop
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
      if (call.type === 'function' && call.function.name === 'getLiveWeather') {
        const args = JSON.parse(call.function.arguments);
        console.log(`-> Calling getLiveWeather("${args.city}")`);

        const result = await getLiveWeather(args.city);

        messages.push({
          role: 'tool',
          tool_call_id: call.id,
          content: result,
        });
      }
    }
  }
}

runAgent('What is the weather in Atlantis right now, and should I wear a jacket?');
