# 06. Agentic RAG (Chunking, Embeddings & Cosine Similarity as a Tool)

## 📖 What is RAG?

**RAG (Retrieval-Augmented Generation)** is a pattern that gives an LLM access to external, private, or up-to-date knowledge without retraining or fine-tuning the model.

Because an LLM only knows what was in its training data—and cannot fit an entire codebase or company wiki into a single prompt—RAG solves the problem in two phases:

1. **Retrieval (Index & Search):** Break your documents into small chunks, convert them into numerical vectors (**embeddings**), and search for the most relevant chunks when a question is asked.
2. **Augmented Generation:** Inject those retrieved chunks into the LLM's context window so it generates an answer **grounded in your actual data** rather than guessing or hallucinating.

### Classic RAG vs. Agentic RAG

* **Classic RAG (Pipeline):** Every user prompt blindly triggers a vector search *before* calling the LLM—even if the user just says `"hi"` or asks a follow-up that doesn't need new docs.
* **Agentic RAG (Tool-Use):** Retrieval is exposed as a **tool** (`search_docs`). The agent decides *when* it needs documentation, writes its own search query, inspects the results, and can even search again with refined keywords before answering.

In this lesson, we build a zero-database, in-memory **Agentic RAG** engine in pure TypeScript that indexes all `README.md` files across `ts-agent-school`.

---

## 🧠 What Happens Under the Hood

```text
1. Startup Indexing (buildKnowledgeBase)
   Scan workspace *.md files ──▶ Overlapping Chunks (550 chars) ──▶ Embeddings (API or Local Fallback)
                                                                          │
                                                                          ▼
                                                                 vectorStore in RAM

2. Agentic Retrieval Loop
   User Question ──▶ LLM decides it needs repo context
                        │
                        ▼
               Calls search_docs({ query, topK })
                        │
                        ▼
               Cosine Similarity against vectorStore ──▶ Top K Chunks + File Citations
                        │
                        ▼
               LLM synthesizes grounded answer with exact file paths
```

### Why Pure-TypeScript Vector Math Works Here
You do not need Pinecone, Chroma, or LangChain to learn how retrieval works:
* **Boundary-Aware Chunking:** `chunkText()` splits Markdown files into 550-character windows with a 100-character overlap, snapping to newline boundaries so sentences aren't sliced mid-word.
* **Resilient Embeddings:** `embedTexts()` calls OpenRouter's embeddings endpoint and automatically falls back to a deterministic 256-dimension feature-hashing vectorizer (`localEmbed`) if an embedding model is unavailable on your API key.
* **Cosine Similarity (`dot(A, B) / (||A|| * ||B||)`):** Measures the **angle** between two embedding vectors rather than their length, returning a score from **`-1` (opposite)** to **`1` (identical meaning)**. Dividing out vector length ensures a short query like `"pruneMessages"` can accurately match a much longer README section on the same topic.

---

## 🚀 Run This Lesson

From the root of the repository:

```bash
npm run lesson:06
```

### Example Output

```text
ℹ️  Embedding API unavailable on current key; switching to local vector fallback.

📚 Indexed 56 chunks across 7 Markdown files.

You > Why does naive array slicing break tool-calling agents in Lesson 05, and how does pruneMessages fix it? Cite the exact file.

🔎 Tool Call: search_docs({"query":"Lesson 05 naive array slicing tool-calling agents pruneMessages fix","topK":4})
Agent:
Naive array slicing (e.g., `messages.slice(-N)`) can cut a message in the middle of a `assistant(tool_calls)` block and its corresponding `tool` response, which makes the JSON payload malformed and leads to a `400 Bad Request` API crash. The `pruneMessages()` helper prevents this by advancing the start index until it lands on a clean `role: 'user'` boundary (while keeping the `system` prompt at index 0), thereby preserving the integrity of the conversation history. 【lessons/05-persistent-memory-chat/README.md】
```

---

## 🔍 Key Takeaways

* **Grounded Answers Without Fine-Tuning:** RAG lets agents answer questions over private or live documents accurately with source citations.
* **Retrieval as a Tool, Not Middleware:** Letting the model trigger `search_docs` avoids wasted searches on casual turns and allows multi-query retries when the first search misses.
* **Overlap Prevents Context Loss:** A 100-character overlap ensures concepts spanning two chunks remain searchable.
* **Graceful Fallback Design:** Pairing cloud embeddings with a deterministic local vector fallback guarantees zero-friction execution across any API tier.
