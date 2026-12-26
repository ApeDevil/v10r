# What evidence did a change lose?

Result of issue #519 (program #506), 26 December 2026. Base `c2047c9c`. No product surface reads this directory.

**Decision: one command compares two revisions and names every guarantee that lost its evidence. It runs on demand and changes no gate.**

`validate` proves that the recorded evidence belongs to today's files. It does not object when a guarantee is deleted together with its
test, when a check covers less than before, or when a browser result goes stale: the record is then consistent, and poorer. This command shows that.

```bash
bun run patterns:gaps --since origin/main            # the working tree against main
bun run patterns:gaps --since <older> --until <newer> # two commits
```

Exit status: 0 no critical loss, 1 at least one, 2 the revisions cannot be compared. Under two seconds.

## What counts

Guarantees are matched by `<record>#<key>`, checks by `<record>/<id>`. For the working tree the evidence is derived again from the files, so a stale
result shows before anyone records a run.

| Reported as | When |
|---|---|
| `claim-removed` | A guarantee or a stated claim is gone, and neither `reconciliation/manifest.json` nor `evidence/invariant-corrections.json` says why |
| `evidence-lost` | A check is gone, covers less, fails, has no result, or leaves a reviewed group incomplete. Also when a new check of it fails, or the guarantee stays partial through another check |
| `evidence-stale` | A check that counted is about older files |
| Note, never a failure | Explained removals, new wording, new coverage text, a replaced check, a guarantee still verified by other checks, a lower grade, a new guarantee without evidence, fewer tests, another machine or runner |

**Critical** is a guarantee graded high, one that nobody graded, and any stated security claim. The grade at the older revision decides, so a change cannot
excuse its own loss by lowering the grade. At the base, 160 of 471 guarantees are critical, inherited ones included.

Timings, run times and dates are never read. A result that a machine could not produce (`unavailable`) is a note.

## Does it notice?

`../../evidence/evidence-regression.test.ts`, part of `validate`:

- 15 planted critical losses, each reported once with the right kind. One loss of a guarantee graded low, reported as not critical.
- 10 harmless changes, none reported as a loss.
- On the committed library, every critical guarantee with evidence is removed, uncovered or made stale. All are reported, more than 100 each time.

## Run over the real history

The last 240 commits on `main` that touched the registry or its evidence, each against the one before, from the committed files:

| Commits | Result |
|--:|---|
| 16 | Not comparable: before the evidence projection existed |
| 217 | No critical loss; 4 of them lost evidence that is not critical |
| 7 | A critical loss |

| Commit | Critical losses | What happened |
|---|--:|---|
| `739e493e` | 11 | Browser results went stale after a change to files they cover |
| `c204ef62` | 9 | The same |
| `5fb51211` | 8 | The same, by removing comments from fingerprinted files |
| `27249673` | 3 | The same |
| `e2cf9170` | 15 | The review of all records: 7 stale results, 7 guarantees replaced or dropped without a corrections entry, 1 check that stopped covering a guarantee |
| `975f31b8` | 2 | One guarantee dropped without an entry, one stale result |
| `b20bffd4` | 1 | `name-check#limiter-fails-closed` dropped, because the limiter no longer refuses |

Each was read and is a real change, not a false alarm. Grades exist only since 24 December, so before that every guarantee counts as critical. Over the last 60
commits to the base, which hold program #506 so far, nothing was lost.

A first version reported 8 commits. It also counted a guarantee that had become verified while one of its checks was dropped, and an
unchanged guarantee that had moved to another record. Both are notes now.

## Limits

- It compares declarations and results, not test code. A test that keeps its name and asserts less passes; only a smaller number of tests shows, as a note.
- New wording is a note with both texts. Whether it promises less is for a reader.
- With `--until`, the newer revision is judged by what it committed. Check that revision out to have it derived again.
- A key that is renamed is a removal plus a new guarantee, unless the text is the same or a corrections entry explains it.
- The guarantee of a check that never ran cannot be lost. `bun run patterns:gaps` lists those.
