import 'dotenv/config';
import OpenAI from 'openai';

const client = new OpenAI({
  baseURL: 'https://openrouter.ai/api/v1',
  apiKey: process.env.OPENROUTER_API_KEY,
});

const helloWorld = () => 'Hello, World!';

const messages: any[] = [
  { role: 'user', content: 'Call the helloWorld tool.' },
];

while (true) {
  const res = await client.chat.completions.create({
    model: 'openrouter/free',
    messages,
    tools: [
      {
        type: 'function',
        function: { name: 'helloWorld', description: 'Returns Hello World' },
      },
    ],
  });
  const msg = res.choices[0].message;
  messages.push(msg);

  if (!msg.tool_calls) {
    console.log('Agent:', msg.content);
    break;
  }

  console.log('-> Running helloWorld()');
  messages.push({
    role: 'tool',
    tool_call_id: msg.tool_calls[0].id,
    content: helloWorld(),
  });
}
