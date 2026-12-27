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

const NOTES_DIR = path.join(process.cwd(), 'lessons', '04-human-in-the-loop-notes', 'notes');

// 1. Zod Schemas
const ListNotesSchema = z.object({});

const ReadNoteSchema = z.object({
  filename: z.string().min(1).describe('Name of the markdown file, e.g. todo.md'),
});

const SaveNoteSchema = z.object({
  filename: z.string().min(1).describe('Name of the markdown file to create or overwrite, e.g. summary.md'),
  content: z.string().min(1).describe('Markdown content to write into the file'),
});

const DeleteNoteSchema = z.object({
  filename: z.string().min(1).describe('Name of the markdown file to delete'),
});

// Helper to prevent path traversal attacks (e.g. "../../.env")
function safeNotePath(filename: string) {
  const cleanName = path.basename(filename);
  return path.join(NOTES_DIR, cleanName.endsWith('.md') ? cleanName : `${cleanName}.md`);
}

// 2. Local File-System Functions
async function listNotes() {
  await fs.mkdir(NOTES_DIR, { recursive: true });
  const files = await fs.readdir(NOTES_DIR);
  return JSON.stringify({ notes: files });
}

async function readNote({ filename }: z.infer<typeof ReadNoteSchema>) {
  try {
    const content = await fs.readFile(safeNotePath(filename), 'utf-8');
    return JSON.stringify({ filename, content });
  } catch {
    return JSON.stringify({ error: `Note "${filename}" does not exist.` });
  }
}

async function saveNote({ filename, content }: z.infer<typeof SaveNoteSchema>) {
  await fs.mkdir(NOTES_DIR, { recursive: true });
  const target = safeNotePath(filename);
  await fs.writeFile(target, content, 'utf-8');
  return JSON.stringify({ status: 'saved', file: path.basename(target) });
}

async function deleteNote({ filename }: z.infer<typeof DeleteNoteSchema>) {
  try {
    await fs.unlink(safeNotePath(filename));
    return JSON.stringify({ status: 'deleted', file: filename });
  } catch {
    return JSON.stringify({ error: `Could not delete "${filename}" (not found).` });
  }
}

// 3. Tool Registry with Permission Policies (`requiresApproval`)
const toolRegistry = {
  listNotes: {
    description: 'List all saved markdown notes.',
    schema: ListNotesSchema,
    requiresApproval: false,
    execute: listNotes,
  },
  readNote: {
    description: 'Read the contents of a specific markdown note.',
    schema: ReadNoteSchema,
    requiresApproval: false,
    execute: readNote,
  },
  saveNote: {
    description: 'Create or overwrite a markdown note on disk.',
    schema: SaveNoteSchema,
    requiresApproval: true,
    execute: saveNote,
  },
  deleteNote: {
    description: 'Permanently delete a markdown note from disk.',
    schema: DeleteNoteSchema,
    requiresApproval: true,
    execute: deleteNote,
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

// Helper to pause the loop and prompt the human
async function askHumanApproval(toolName: string, args: unknown): Promise<boolean> {
  const rl = readline.createInterface({ input, output });
  try {
    console.log(`\n⚠️  APPROVAL REQUIRED`);
    console.log(`   Tool: ${toolName}`);
    console.log(`   Args: ${JSON.stringify(args, null, 2)}`);
    const answer = await rl.question('   Allow this action? (y/N): ');
    return answer.trim().toLowerCase() === 'y';
  } finally {
    rl.close();
  }
}

// 4. Permission-Gated Agent Loop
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

      // Human-in-the-Loop Gate!
      if (tool.requiresApproval) {
        const approved = await askHumanApproval(toolName, parsed.data);
        if (!approved) {
          console.log(`-> Action denied by user: ${toolName}`);
          messages.push({
            role: 'tool',
            tool_call_id: call.id,
            content: JSON.stringify({
              status: 'denied',
              message: 'The user explicitly rejected this action. Do not retry it.',
            }),
          });
          continue;
        }
      }

      console.log(`-> Executing ${toolName}(${JSON.stringify(parsed.data)})`);
      const result = await (tool.execute as (args: any) => any)(parsed.data);

      messages.push({
        role: 'tool',
        tool_call_id: call.id,
        content: result,
      });
    }
  }
}

runAgent(
  'Check my existing notes, save a new note called "agent-rules.md" with 3 golden rules for safe AI agents, and then delete "agent-rules.md".'
);
