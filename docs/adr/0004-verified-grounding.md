# 0004. Grounding is verified by a second call

Status: Accepted (reasoning to be confirmed by the author)

## Context
Small models drop citations, invent them, or turn "the docs do not say" into "we do not offer". A similarity threshold alone could not separate answerable from unanswerable questions in the retrieval eval.

## Decision
After any knowledge-base answer, a strict second LLM call checks the answer against the retrieved passages and tool results. Citations that do not match a retrieved chunk are stripped. The result drives the grounded, partly supported or not covered badge.

## Consequences
- Fewer fabricated citations and visible unsupported claims.
- One extra call per knowledge-base turn, so more latency and cost. `AGENT_VERIFY=false` turns it off.
- The verifier is itself an LLM and can be wrong.
