import 'dotenv/config';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import * as readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import OpenAI from 'openai';
import { z } from 'zod';

const client = new OpenAI({
  baseURL: 'https://openrouter.ai/api/v1',
  apiKey: process.env.OPENROUTER_API_KEY,
});

const SESSION_FILE = path.join(
  process.cwd(),
  'lessons',
  '05-persistent-memory-chat',
  'session.json'
);

const SYSTEM_PROMPT: OpenAI.Chat.ChatCompletionMessageParam = {
  role: 'system',
  content:
    'You are a helpful CLI assistant with persistent memory across restarts. Keep answers concise.',
};

// 1. Zod Schemas & Local Tools (Carrying forward our Tool Registry pattern)
const SaveFactSchema = z.object({
  key: z.string().min(1).describe('Short identifier, e.g. preferred_language'),
  value: z.string().min(1).describe('Fact to remember about the user'),
});

const GetTimeSchema = z.object({
  timezone: z.string().default('UTC').describe('IANA timezone, e.g. Asia/Kolkata or America/New_York'),
});

const memoryStore: Record<string, string> = {};

const toolRegistry = {
  rememberFact: {
    description: 'Store a key-value preference or fact about the user.',
    schema: SaveFactSchema,
    execute: async ({ key, value }: z.infer<typeof SaveFactSchema>) => {
      memoryStore[key] = value;
      return JSON.stringify({ saved: true, key, value });
    },
  },
  getCurrentTime: {
    description: 'Get the current date and time for a given timezone.',
    schema: GetTimeSchema,
    execute: async ({ timezone }: z.infer<typeof GetTimeSchema>) => {
      try {
        const formatted = new Intl.DateTimeFormat('en-US', {
          timeZone: timezone,
          dateStyle: 'full',
          timeStyle: 'short',
        }).format(new Date());
        return JSON.stringify({ timezone, currentTime: formatted });
      } catch {
        return JSON.stringify({ error: `Invalid IANA timezone: "${timezone}"` });
      }
    },
  },
};

type ToolName = keyof typeof toolRegistry;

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

// 2. Disk Persistence Helpers
async function loadSession(): Promise<OpenAI.Chat.ChatCompletionMessageParam[]> {
  try {
    const raw = await fs.readFile(SESSION_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : [SYSTEM_PROMPT];
  } catch {
    return [SYSTEM_PROMPT];
  }
}

async function saveSession(messages: OpenAI.Chat.ChatCompletionMessageParam[]) {
  await fs.mkdir(path.dirname(SESSION_FILE), { recursive: true });
  await fs.writeFile(SESSION_FILE, JSON.stringify(messages, null, 2), 'utf-8');
}

// 3. Tool-Call-Safe Context Window Pruning
// Never slice mid-turn! Always start the retained window at a 'user' message so
// assistant(tool_calls) and tool(tool_call_id) pairs stay intact.
function pruneMessages(
  messages: OpenAI.Chat.ChatCompletionMessageParam[],
  maxMessages = 14
): OpenAI.Chat.ChatCompletionMessageParam[] {
  if (messages.length <= maxMessages) return messages;

  const system = messages[0].role === 'system' ? [messages[0]] : [];
  const rest = system.length ? messages.slice(1) : messages;

  let startIdx = Math.max(0, rest.length - (maxMessages - system.length));
  while (startIdx < rest.length && rest[startIdx].role !== 'user') {
    startIdx++;
  }

  return [...system, ...rest.slice(startIdx)];
}

// 4. Inner Tool-Execution Turn
async function runAgentTurn(messages: OpenAI.Chat.ChatCompletionMessageParam[]) {
  while (true) {
    const windowMessages = pruneMessages(messages);

    const res = await client.chat.completions.create({
      model: 'openrouter/free',
      messages: windowMessages,
      tools,
    });

    const msg = res.choices[0].message;
    messages.push(msg);

    if (!msg.tool_calls) {
      console.log(`\nAgent: ${msg.content}\n`);
      break;
    }

    for (const call of msg.tool_calls) {
      if (call.type !== 'function') continue;

      const toolName = call.function.name as ToolName;
      const tool = toolRegistry[toolName];

      if (!tool) {
        messages.push({
          role: 'tool',
          tool_call_id: call.id,
          content: JSON.stringify({ error: `Tool "${toolName}" does not exist.` }),
        });
        continue;
      }

      let rawArgs: unknown;
      try {
        rawArgs = JSON.parse(call.function.arguments || '{}');
      } catch {
        messages.push({
          role: 'tool',
          tool_call_id: call.id,
          content: JSON.stringify({ error: 'Arguments must be valid JSON.' }),
        });
        continue;
      }

      const parsed = tool.schema.safeParse(rawArgs);
      if (!parsed.success) {
        messages.push({
          role: 'tool',
          tool_call_id: call.id,
          content: JSON.stringify({ error: 'Invalid arguments', issues: parsed.error.issues }),
        });
        continue;
      }

      console.log(`-> Calling ${toolName}(${JSON.stringify(parsed.data)})`);
      const result = await (tool.execute as (args: any) => any)(parsed.data);

      messages.push({
        role: 'tool',
        tool_call_id: call.id,
        content: result,
      });
    }
  }
}

// 5. Outer Interactive Chat Loop
async function startChat() {
  const rl = readline.createInterface({ input, output });
  let messages = await loadSession();

  console.log('💬 Persistent Memory Agent Ready! Commands: /history, /clear, /exit\n');
  if (messages.length > 1) {
    console.log(`(Restored ${messages.length - 1} messages from session.json)\n`);
  }

  try {
    while (true) {
      const userInput = (await rl.question('You > ')).trim();
      if (!userInput) continue;

      if (userInput === '/exit') break;

      if (userInput === '/clear') {
        messages = [SYSTEM_PROMPT];
        await saveSession(messages);
        console.log('🧹 Session cleared.\n');
        continue;
      }

      if (userInput === '/history') {
        console.log(`\n📜 Total stored messages: ${messages.length}\n`);
        continue;
      }

      messages.push({ role: 'user', content: userInput });
      await runAgentTurn(messages);
      await saveSession(messages);
    }
  } finally {
    rl.close();
  }
}

startChat();
