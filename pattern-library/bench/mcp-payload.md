# Smaller Pattern MCP answers (#435)

What an agent receives while it adopts a pattern, measured on 2026-12-24 and 2026-12-25, and what
was changed because of it. Base revision `16c9dab`.

## Decision

Keep the tool set, the parameters and text-only results. Change what the answers repeat or pad:

| Answer | Change | Why nothing is lost |
|---|---|---|
| `search_patterns` | Weak hits beside a strong one become one line of ids and titles | In five query sets 575 of 1,504 rows were such hits. The wanted record was only there twice, and it is still named. When every hit is weak, all are described as before. |
| `get_pattern`, `trace_capability` | Checks are grouped by result, each result stated once | Every check, its coverage and its result remain. The section request `["evidence"]` keeps the long form. |
| `trace_capability` | Records that do not own the capability are named, without their cards | `get_pattern` gives the card. |
| `get_file_excerpt` | No number in front of each line | The header gives path, line range and file length. |
| `get_file_excerpt` | A line window ends at a section boundary near 8,000 characters | The answer names the next line and the sections below. A named section is still returned whole. |

`src/lib/server/mcp/patterns/smaller-answers.test.ts` holds these guarantees for every record:
checks, prerequisites, contraindications, paths, invariants with their status, attribution, and that
following the windows returns the whole file. `sdk-interop.test.ts` shows that the official SDK v1 and
v2 clients, over HTTP and stdio and in both protocol eras, receive the same bytes.

## Same calls, both revisions

The calls of the four base workers below, replayed on both revisions. There is no variance.
Run: `bun run mcp:payload --base <checkout of 16c9dab>`. Bytes per need include the guide and tool list.

| Need | Calls | Bytes before | Bytes after | Change |
|---|---|---|---|---|
| tool-assistant | 14 | 105,326 | 93,685 | −11.1 % |
| approval-gate | 11 | 92,336 | 75,955 | −17.7 % |
| mail-assistant | 15 | 75,146 | 71,573 | −4.8 % |
| provider-fallback | 11 | 94,795 | 66,729 | −29.6 % |
| All | 51 | 367,603 | 307,942 | −16.2 % |

| Tool | Calls | Bytes before | Bytes after | Change |
|---|---|---|---|---|
| guide and tool list | 4 | 48,844 | 48,784 | −0.1 % |
| `search_patterns` | 13 | 45,157 | 34,739 | −23.1 % |
| `get_pattern` | 10 | 81,757 | 79,269 | −3.0 % |
| `get_file_excerpt` | 27 | 191,645 | 144,950 | −24.4 % |
| `validate_snippet` | 1 | 200 | 200 | 0.0 % |

A replay counts a shorter window as a saving even where a worker would have asked for the rest. The
trials below include those extra calls.

## Fresh workers

Each worker knew only the need, could reach the library only through the MCP, and built a working
module. Hidden checks from `pattern-library/review/intelligence-adoption/checks/` judged it. One worker
per cell, one model. "Without windows" is the change without the 8,000-character bound.

| Arm | Checks passed | Calls | Bytes, without guide | Excerpt bytes | Tokens | Seconds |
|---|---|---|---|---|---|---|
| Base | 87 of 87 | 51 | 316,955 | 191,014 | 571,918 | 833 |
| Without windows | 87 of 87 | 50 | 315,886 | 208,669 | 578,052 | 1,065 |
| With windows | 87 of 87 | 58 | 253,218 | 133,752 | 544,864 | 857 |

Per successful adoption that is 12.8 calls and 79.2 KB before, 14.5 calls and 63.3 KB after.

| Need | Base: calls, bytes | Without windows | With windows |
|---|---|---|---|
| tool-assistant | 14, 92,561 | 15, 100,752 | 15, 57,009 |
| approval-gate | 11, 79,670 | 11, 84,300 | 13, 58,235 |
| mail-assistant | 15, 62,530 | 14, 58,474 | 16, 67,667 |
| provider-fallback | 11, 82,194 | 10, 72,360 | 14, 70,307 |

## Tried and not kept

- Advice in the server instructions to read by section before a whole file. Workers still asked for
  250 lines at a time, so the original wording was restored.
- Shorter relation lines on cards. They are 1.4 % of a card.

## Limits

- One run per cell. Which files a worker opens varies more than the savings outside the window, so the
  trials show that correctness held and roughly where bytes went, not an exact saving. The
  mail-assistant worker with windows received 8 % more than the base worker.
- The windowed answers cost 7 more calls over four modules. Total tokens fell 4.7 %, within the spread
  of single runs: most of a worker's context is its own instructions and code.
- Four needs from the AI area, one model. Other areas and models are unmeasured.
