# Architecture

Nova is a voice-to-voice support agent. The browser does speech in and out. A NestJS backend runs the agent, searches a local knowledge base, and calls tools. The README has the full step-by-step walkthrough and a detailed picture in `docs/architecture.svg`. This page is the short version.

```mermaid
flowchart LR
    subgraph Browser
        MIC[Mic] --> STT[Web Speech API<br/>speech to text]
        TTS[Speech synthesis<br/>sentence queue] --> SPK[Speaker]
        UI[Next.js UI<br/>transcript, sources, agent trace]
    end
    STT --> UI
    UI -->|POST /api/agent/chat| AG
    subgraph "NestJS backend"
        AG[Agent service] --> AN[1. Analyze<br/>intent, standalone query, entities]
        AN --> LOOP[2. Tool loop<br/>max 6 steps]
        LOOP --> TR[Tool registry<br/>5 tools, guards in code]
        TR --> KB[(Local vector index<br/>64 chunks, MiniLM)]
        TR --> CRM[(Mock CRM)]
        LOOP --> VER[3. Verify grounding]
        VER --> OUT[4. Output<br/>citations, speech text]
        SES[(Session store<br/>history and facts)] <--> AG
    end
    LOOP <--> LLM[OpenAI-compatible LLM<br/>Groq, Gemini, other]
    AN <--> LLM
    VER <--> LLM
    OUT --> UI
    UI --> TTS
```

## Components

| Component | Location | Responsibility |
|---|---|---|
| Voice hooks | `frontend/hooks/` | Speech recognition with a silence timer, speech synthesis with a sentence queue, and the listening/processing/speaking state machine. |
| Agent service | `backend/src/agent/agent.service.ts` | Analyze, tool loop, verify, post-process. Per-session turn queue and a 75 s turn budget. |
| Tools | `backend/src/tools/` | Account lookup, refund calculation, service status, knowledge search, ticket creation. Safety rules are enforced in code. |
| Knowledge base | `backend/src/kb/`, `embeddings/` | Heading-aware chunking, local embeddings, flat cosine search with scores. |
| LLM client | `backend/src/llm/` | Plain `fetch` against any OpenAI-compatible endpoint, with retries and timeouts. |
| Rate limiting | `backend/src/rate-limit.ts` | In-memory per-IP sliding window. |

See `docs/adr/` for the main decisions and the "Production path" section of the README for what would change for a real deployment.
