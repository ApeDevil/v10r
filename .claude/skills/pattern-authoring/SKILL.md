---
name: pattern-authoring
description: Change a record in pattern-library/registry.json (add a pattern, workflow record or principle; add a prerequisite, composition, specialization or reference; revise an invariant; change evidence; rename, split, merge or retire; link a workflow page to records). Use before editing the registry.
---

# Pattern authoring

The procedure is one section, not this file: read `pattern-library/README.md` → **Authoring**
(the operation table: your semantic decision, what to write, evidence to reassess, the gates,
identity and RAG reconciliation). This skill only makes sure you read it first.

1. Find the operation's row in that table and make the semantic decision it names. If the
   decision is a judgement (is this a new concept? a foundation or only context?), say which you
   chose and why in the relationship's `why`.
2. Edit the canonical source the row names. Never edit a generated file
   (`evidence/verification-*.json`, `docs/pattern-library/`, `skills/`, MCP bundle, views, excerpts).
3. `bun run patterns:validate`. Act on each `NEXT` line; nothing is repaired for you. A
   suggestion ("did you mean …") is a question to check, not a fix to apply blindly.
4. Refresh in the README's order (`patterns:evidence --derive`, the five builds, `validate`).
5. A rename, split, merge or retirement also gets its `reconciliation/manifest.json` entry, and
   the release checklist's identity and RAG rows apply when it ships.

Split and merge candidates: `bun run patterns:overlap` lists review candidates only. Never merge,
rename or retire a record because the report lists it.

Executable examples of each operation, right and wrong: `pattern-library/authoring.test.ts`.
