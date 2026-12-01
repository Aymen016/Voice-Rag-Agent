# 0002. Local embeddings and a flat in-memory index

Status: Accepted (reasoning to be confirmed by the author)

## Context
The knowledge base is 10 documents, 64 chunks. The demo should run offline after setup and be reproducible.

## Decision
Embed with all-MiniLM-L6-v2 through transformers.js, cache the index by content fingerprint, and search with exact cosine similarity over a flat array. `EMBEDDINGS_PROVIDER=api` switches to a hosted model.

## Consequences
- No vector database to run, deterministic and cached.
- A 384-dimension model is small, so quality leans on section-level chunks with a "Document > Section" prefix.
- Exact search is fine at 64 chunks and will not scale. The `search(query, k)` interface is what pgvector or Qdrant would sit behind.
- Scale has not been measured.
