# 0005. Compact memory instead of replaying tool payloads

Status: Accepted (reasoning to be confirmed by the author)

## Context
The first version replayed every past tool call and result. Prompts grew by thousands of tokens per turn, hit free-tier token limits, and produced 60 to 80 second turns.

## Decision
Keep earlier turns as plain text plus a `facts` map (email, plan, invoice id, refund amount, ticket id) injected into the system prompt. A new caller identity clears the old facts.

## Consequences
- Bounded prompt size and faster turns.
- Facts must be extracted deliberately, so something not stored is forgotten.
- Sessions live in memory, so they are lost on restart. See the production path.
