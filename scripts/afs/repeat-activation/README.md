# Repeat activation probe (AFS-13)

AFS-13 (#390) of the Adaptive Feature Supply follow-up (#389). It opens the playground of
[docs/afs/playground.md](../../../docs/afs/playground.md), closes and reopens the Budget sheet and
its Column summary tool with real mouse input, and splits each activation whose code is already
loaded into phases. The reading is in
[docs/afs/repeat-activation.md](../../../docs/afs/repeat-activation.md).

Lab only: nothing here is served or imported by the app, and only a local origin is accepted.

| File | Owns |
|---|---|
| [`run.ts`](run.ts) | visits, arms (build × variant × mode × CPU rate) in alternating order, the task |
| [`page-probe.ts`](page-probe.ts) | the injected reader: supply-log moments, frames, the Resource Timing scan, `import()` of loaded code |
| [`summary.ts`](summary.ts) | the tables |

| Column | Meaning |
|---|---|
| code | `requested` → `code-settled` |
| mount | `code-settled` → `mounted` |
| shown | `requested` → `shown`; for a tab return, pointer down → `shown` |
| drawn | `requested` → the end of the first frame after `shown` |
| frames before mount | animation frames that ran while the panel was not there yet |
| scan | upper bound of the producer's Resource Timing read: it ends with the task step, so the log listeners of `code-settled` are inside it |

Modes: `plain`, `inspector` (supply inspector open) and `no-scan` (the Resource Timing read returns
nothing, to price it).

```bash
bun scripts/afs/repeat-activation/run.ts --builds before=http://localhost:4180,after=http://localhost:4181 \
  --visits 4 --cycles 6 --out /tmp/afs/repeat.jsonl
bun scripts/afs/repeat-activation/run.ts --from scripts/afs/repeat-activation/results/2026-12-23.jsonl.gz
```

Serve each build as the [playground benchmark](../playground-benchmark/README.md) does. Run nothing
else on the machine meanwhile.
