# 0003. Safety rules enforced in code, not the prompt

Status: Accepted (reasoning to be confirmed by the author)

## Context
The agent can look up accounts and create tickets. Models can be confused or manipulated by text in documents or tool results.

## Decision
Enforce rules in the tool layer. An account can only be looked up if the caller named it in this conversation. Refunds and tickets only work for the current caller's account. A ticket is created only if the caller's own words this turn agree to it. Refund amounts are computed by `calculate_refund`, and the agent never issues refunds. Per-IP rate limiting protects the LLM key.

## Consequences
- A bad model output cannot read another customer's data or create a ticket unprompted.
- The "caller named it themselves" rule is not authentication. See the README production path.
