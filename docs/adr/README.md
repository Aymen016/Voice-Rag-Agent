# Architecture decision records

Condensed from the "Key technical decisions" section of the README, which holds the longer explanations.

**Status of the "Why" sections:** drafted from the code and README. The author should confirm or correct the reasoning, in particular the trade-offs.

| ADR | Decision |
|---|---|
| [0001](0001-browser-speech-apis.md) | Browser speech APIs instead of cloud STT and TTS |
| [0002](0002-local-embeddings-flat-index.md) | Local embeddings and a flat in-memory index |
| [0003](0003-guards-in-code.md) | Safety rules enforced in code, not the prompt |
| [0004](0004-verified-grounding.md) | Grounding is verified by a second call |
| [0005](0005-compact-session-memory.md) | Compact memory instead of replaying tool payloads |
