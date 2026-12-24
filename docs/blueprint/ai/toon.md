# TOON (Token-Oriented Object Notation)

A text format for structured data in prompts: YAML-style indentation, plus a table form that
names the fields of a uniform array once and then lists rows.

> **Status: evaluated, not adopted.** Nothing in the repo encodes TOON and `@toon-format/toon` is
> not a dependency. Prompt context (`<retrieval-context>`, `<catalog-results>`,
> `<project-overview>`) is plain text formatted by the capabilities.

```
users[2]{id,name,role}:
  1,Alice,admin
  2,Bob,user
```

## What it saves

The saving comes from not repeating field names, so it depends on the data and on what it is
compared with. Compact JSON is the honest baseline: pretty-printing for a model is already waste.

Bytes, measured 2026-12-23 with a hand-written table encoder (a proxy, no tokenizer):

| Data | JSON, pretty | JSON, compact | TOON table | CSV |
|---|---|---|---|---|
| 60 usage rows, five short fields | 8,093 | 5,085 | 2,534 | 2,403 |
| 8 pattern records with a prose summary | 2,077 | 1,861 | 1,818 | 1,720 |

Half the size of compact JSON for short uniform rows, 2% less for records that are mostly prose.
The upstream benchmark (README of version 4.4.0) reports, in tokens, 42.6% fewer than pretty JSON
and about 14% fewer than compact JSON over its datasets, and about 8% *more* than CSV on flat
ones. Its accuracy lead over pretty JSON (72.2% against 71.4%) is inside the stated error.

## When to use

| Situation | Format |
|---|---|
| Many rows, the same short fields | CSV, or TOON when the declared row count and field list matter |
| Uniform rows inside a nested object | TOON |
| Retrieved prose, a few fields per item | Plain text: there are few keys to save |
| Deeply nested or irregular data | Compact JSON |
| Model output, tool schemas, APIs | JSON |

Measure with the target model's tokenizer on real context before adopting: bytes are not tokens.
The format does not make content safe. User text in a cell still needs the
[untrusted-content boundary](./untrusted-content.md).

## If adopted

Encode in one place, the capability that builds the block, with `encode()` from
`@toon-format/toon`; do not hand-roll the quoting rules. Keep the change only if the token count
of real turns drops and answers do not get worse.

## Related

- [README.md](./README.md): AI architecture overview
- [toon-format/toon](https://github.com/toon-format/toon): the format, its benchmarks and "When Not to Use TOON"
