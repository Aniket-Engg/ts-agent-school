import 'dotenv/config';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import OpenAI from 'openai';
import { z } from 'zod';

const client = new OpenAI({
  baseURL: 'https://openrouter.ai/api/v1',
  apiKey: process.env.OPENROUTER_API_KEY,
});

// ---------------------------------------------------------------------------
// 1. Document Discovery & Chunking
// ---------------------------------------------------------------------------

interface DocChunk {
  id: string;
  source: string;
  text: string;
  embedding: number[];
}

async function findMarkdownFiles(dir: string): Promise<string[]> {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.') || entry.name === '06-agentic-rag-docs') continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await findMarkdownFiles(fullPath)));
    } else if (entry.isFile() && entry.name.endsWith('.md')) {
      files.push(fullPath);
    }
  }
  return files;
}

function chunkText(text: string, chunkSize = 500, overlap = 100): string[] {
  const cleaned = text.replace(/\r\n/g, '\n').trim();
  if (cleaned.length <= chunkSize) return [cleaned];

  const chunks: string[] = [];
  let start = 0;

  while (start < cleaned.length) {
    let end = start + chunkSize;
    if (end < cleaned.length) {
      // Try to snap to a paragraph or newline boundary so we don't split mid-word
      const newlineIdx = cleaned.lastIndexOf('\n', end);
      if (newlineIdx > start + chunkSize * 0.5) {
        end = newlineIdx;
      }
    }
    chunks.push(cleaned.slice(start, end).trim());
    if (end >= cleaned.length) break;
    start = Math.max(start + 1, end - overlap);
  }
  return chunks.filter(Boolean);
}

// ---------------------------------------------------------------------------
// 2. Embeddings (OpenRouter API with Deterministic Local Hash Fallback)
// ---------------------------------------------------------------------------

let useLocalFallback = false;

/**
 * Deterministic 256-dim feature-hashing vectorizer.
 * Guarantees the lesson runs cleanly out-of-the-box even if OpenRouter
 * embedding models are unavailable or rate-limited on a free account.
 */
function localEmbed(text: string, dims = 256): number[] {
  const vec = new Array<number>(dims).fill(0);
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1);

  for (const token of tokens) {
    let hash = 2166136261;
    for (let i = 0; i < token.length; i++) {
      hash ^= token.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const idx = Math.abs(hash) % dims;
    const sign = (hash & 1) === 0 ? 1 : -1;
    vec[idx] += sign;
  }

  const norm = Math.hypot(...vec) || 1;
  return vec.map((v) => v / norm);
}

async function embedTexts(texts: string[]): Promise<number[][]> {
  if (useLocalFallback) {
    return texts.map((t) => localEmbed(t));
  }

  try {
    const res = await client.embeddings.create({
      model: 'nvidia/nemotron-3.5-embed-8b:free',
      input: texts,
    });
    return res.data.map((item) => item.embedding);
  } catch {
    console.log('ℹ️  Embedding API unavailable on current key; switching to local vector fallback.\n');
    useLocalFallback = true;
    return texts.map((t) => localEmbed(t));
  }
}

function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  const len = Math.min(a.length, b.length);

  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

// ---------------------------------------------------------------------------
// 3. In-Memory Vector Index
// ---------------------------------------------------------------------------

const vectorStore: DocChunk[] = [];

async function buildKnowledgeBase() {
  const rootDir = process.cwd();
  const mdFiles = await findMarkdownFiles(rootDir);

  const rawChunks: { id: string; source: string; text: string }[] = [];

  for (const filePath of mdFiles) {
    const relPath = path.relative(rootDir, filePath).replace(/\\/g, '/');
    const content = await fs.readFile(filePath, 'utf-8');
    const pieces = chunkText(content, 550, 100);

    pieces.forEach((text, idx) => {
      rawChunks.push({
        id: `${relPath}#chunk-${idx + 1}`,
        source: relPath,
        text,
      });
    });
  }

  const embeddings = await embedTexts(rawChunks.map((c) => c.text));
  vectorStore.length = 0;

  rawChunks.forEach((chunk, idx) => {
    vectorStore.push({
      ...chunk,
      embedding: embeddings[idx],
    });
  });

  console.log(`📚 Indexed ${vectorStore.length} chunks across ${mdFiles.length} Markdown files.\n`);
}

// ---------------------------------------------------------------------------
// 4. Single-Source-of-Truth Zod Tool Registry
// ---------------------------------------------------------------------------

interface ToolDefinition<TSchema extends z.ZodTypeAny> {
  description: string;
  schema: TSchema;
  execute: (args: z.infer<TSchema>) => Promise<unknown>;
}

const searchDocsSchema = z.object({
  query: z.string().min(2).describe('Search query describing the concept, lesson, or code pattern to look up.'),
  topK: z.number().int().min(1).max(6).default(3).describe('Number of top matching chunks to return.'),
});

const toolRegistry = {
  search_docs: {
    description:
      'Search the local ts-agent-school repository documentation (README.md files) for lessons, architecture rules, and code examples.',
    schema: searchDocsSchema,
    execute: async ({ query, topK }) => {
      const [queryEmbedding] = await embedTexts([query]);

      const ranked = vectorStore
        .map((chunk) => ({
          id: chunk.id,
          source: chunk.source,
          score: Number(cosineSimilarity(queryEmbedding, chunk.embedding).toFixed(4)),
          text: chunk.text,
        }))
        .sort((a, b) => b.score - a.score)
        .slice(0, topK);

      return { query, matches: ranked };
    },
  } satisfies ToolDefinition<typeof searchDocsSchema>,
};

type ToolName = keyof typeof toolRegistry;

const openAiTools: OpenAI.Chat.ChatCompletionTool[] = (Object.keys(toolRegistry) as ToolName[]).map((name) => ({
  type: 'function',
  function: {
    name,
    description: toolRegistry[name].description,
    parameters: z.toJSONSchema(toolRegistry[name].schema) as Record<string, unknown>,
  },
}));

// ---------------------------------------------------------------------------
// 5. Agentic RAG Execution Loop
// ---------------------------------------------------------------------------

async function runAgent(userPrompt: string) {
  const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
    {
      role: 'system',
      content: [
        'You are the ts-agent-school documentation assistant.',
        'Always call `search_docs` before answering questions about lessons, architecture, or code patterns in this repository.',
        'Cite the exact source file paths (e.g., lessons/05-persistent-memory-chat/README.md) in your answer.',
      ].join(' '),
    },
    { role: 'user', content: userPrompt },
  ];

  console.log(`You > ${userPrompt}\n`);

  while (true) {
    const response = await client.chat.completions.create({
      model: 'openrouter/free',
      messages,
      tools: openAiTools,
    });

    const message = response.choices[0].message;
    messages.push(message);

    if (!message.tool_calls || message.tool_calls.length === 0) {
      console.log(`Agent:\n${message.content}\n`);
      break;
    }

    for (const toolCall of message.tool_calls) {
      if (toolCall.type !== 'function') continue;

      const name = toolCall.function.name as ToolName;
      const tool = toolRegistry[name];

      if (!tool) {
        messages.push({
          role: 'tool',
          tool_call_id: toolCall.id,
          content: JSON.stringify({ error: `Unknown tool: ${toolCall.function.name}` }),
        });
        continue;
      }

      const rawArgs = JSON.parse(toolCall.function.arguments || '{}');
      const parsed = tool.schema.safeParse(rawArgs);

      if (!parsed.success) {
        messages.push({
          role: 'tool',
          tool_call_id: toolCall.id,
          content: JSON.stringify({ error: 'Invalid arguments', issues: parsed.error.issues }),
        });
        continue;
      }

      console.log(`🔎 Tool Call: ${name}(${JSON.stringify(parsed.data)})`);
      const output = await tool.execute(parsed.data);

      messages.push({
        role: 'tool',
        tool_call_id: toolCall.id,
        content: JSON.stringify(output),
      });
    }
  }
}

async function main() {
  await buildKnowledgeBase();
  await runAgent(
    'Why does naive array slicing break tool-calling agents in Lesson 05, and how does pruneMessages fix it? Cite the exact file.'
  );
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
