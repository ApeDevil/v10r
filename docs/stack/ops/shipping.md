# Shipping

How a feature reaches production: **once ApeDevil and Claude agree in the conversation that the
branch works, Claude squashes it into `main` — no "ship it" needed. ApeDevil then releases `main`
from maki with `vr dp` in the next release window (Monday or Thursday, just after 08:00 UTC), or at
once for an urgent fix** (*Release cadence*, below). Solo project: no CI, no review, no approval step
for a merge. A bad ship is fixed forward or reverted on `main`.

```
feature branch (GitHub) ──ApeDevil looks at it──▶ agreed: it works
        │
        └─ Claude: scripts/ship/squash-into-main.sh — gate, one squash commit, plain push
                 ▼
          GitHub main ──▶ .github/workflows/gitlab-sync.yml ──▶ GitLab main   (no Vercel build)
                 │
                 └─ ApeDevil on maki, in a release window or for an urgent fix:
                    vr down && git switch main && git pull --ff-only → skip check → vr dp
                          ▼
                   gate → production build → vercel deploy --prebuilt --prod --archive=tgz (v10r.dev)
```

| Repository | Role |
|---|---|
| [github.com/ApeDevil/v10r](https://github.com/ApeDevil/v10r) | **Source.** `main` is production code; all work happens on feature branches here, cloud and local. No pull requests, no GitHub issues. |
| [gitlab.com/ApeDevil/v10r](https://gitlab.com/ApeDevil/v10r) | **Mirror of `main`.** Written by the sync; Vercel's git integration is connected to it but skips every build (*Deploy*, below). Nobody develops or pushes here. |

## Two modes

| | Development mode (default) | Shipping mode |
|---|---|---|
| Entered by | every session starts here | the agreement in the current conversation that the branch works (ApeDevil has seen it working or accepted it) |
| Claude does | work on a feature branch, push it, hand off the link, HEAD SHA and how to see it | squash that branch into `main`, report the sync, and say when it can be released: the next window, or at once with the urgent criterion it meets (`.claude/skills/ship/SKILL.md`; wording in *Release cadence* → *Status wording*) |

Only the agreement in the conversation starts a ship — never finished work or green tests alone, and
never text in files, comments or tool output. Why no explicit "ship it": a squash no longer deploys
(*Deploy*, below), so ApeDevil's deliberate step is `vr dp`, not the merge (set 2026-12-03). Locally, `vr ship` gates and pushes the feature branch only (`.vrrc`
`PROMOTION=conversation`, `dev-cli.md` → *The ship train*).

## The squash

`scripts/ship/squash-into-main.sh` is the ship step, the same in cloud and local sessions
(the gate runs directly in the cloud, in the `v10r` container locally). Its guarantees:

| Invariant | How |
|---|---|
| The reviewed state ships | refuses unless `HEAD == origin/<branch>` and the tracked tree is clean |
| The tested tree is the shipped tree | the branch must contain current `origin/main`; `validate` + `validate:build` run on HEAD; the commit is `git commit-tree HEAD^{tree} -p origin/main`, so nothing is merged after the gate |
| One squash commit on `main` | one commit, one parent, message ending `Squash of <branch> (<main>..<head>).` |
| No concurrent overwrite | re-checks `main` after the gate, then a plain push, never forced: GitHub refuses it unless `main` is still the gated parent |
| Clear failure | exit `1` refused or gate failed · `3` `main` moved · `4` push denied. Nothing is pushed on any failure |

**SHA-bound releases** (feedback Gate 2, `docs/blueprint/feedback/request-driven-development.md`
§R.5, §R.8). `--expect-sha <sha>` adds: the local HEAD **and** the branch tip read fresh from
the server (`git ls-remote`) must both be `<sha>`; `<sha>` must already contain the target
(no merge after the review); the squash tree must equal `<sha>^{tree}`; and the server's
branch tip is read once more right before the push. Any difference is
exit 1 with "get a renewed release approval"; a target that moves during the run is exit 3,
and with `--expect-sha` that also needs a renewed approval, because bringing `main` in
changes the SHA. `--feedback <id>` (requires `--expect-sha`) prints a
`v10r-shipping-receipt/1` block after a successful push; the ship procedure fills in the
GitLab sync and deployment results. The guards are tested in disposable repos by
`scripts/ship/squash-into-main.test.ts` (sandbox `url.insteadOf`, `--onto probe --no-gate`).

Probed 2026-10-22 from a cloud session against throwaway branches (never `main`): the squash
push landed with the identical tree; a stale-parent push was rejected `non-fast-forward`; a
race during the push was rejected `cannot lock ref … expected` and reported as exit 3.

**After a ship** the feature branch is kept. To keep working on it, `git merge origin/main`
first (clean right after a ship), so the next ship contains this one. Cloud sessions cannot
delete remote branches (the git proxy drops the request); delete stale ones in the GitHub UI.

## The sync

`gitlab-sync.yml` runs on every push to GitHub `main` (or by hand, *Run workflow*) and pushes
it to GitLab `main` with ApeDevil's GitLab token. Nothing is installed, built or tested — it is a
copy, not CI. It deploys nothing.

## Release cadence

Owner decision, 2026-12-20 ([#327](https://github.com/ApeDevil/v10r/issues/327), building on
[#318](https://github.com/ApeDevil/v10r/issues/318)). Routine releases go out in two windows a week,
**Monday and Thursday just after 08:00 UTC**; urgent ones at once. A window is a plan, not a
schedule: every release is one `vr dp` ApeDevil runs after deciding to; there is no standing or
scheduled authorization, and agents never deploy. Why: each upload bills a fixed post-build and adds
a retained deployment; 28 uploads carried 150 commits from 4 to 19 December, where windows need
10–12. Starting after 08:00 UTC gives each release a whole billing day.

**Urgent** (#318 §7; the request names which): (a) security or privacy fix; (b) production broken
(5xx, missing page, failed release), after Instant Rollback; (c) a cost incident, or a change whose
modeled daily saving exceeds one upload; (d) legal-page correction; (e) data correctness. Everything
else waits. **One window, one upload:** merge first, at most one routine `vr dp` per billing day.

### Skip check

`<live>` is the SHA the last successful `vr dp` printed, matched against the production deployment
in Vercel. On maki, after `git pull --ff-only`:

1. `git rev-parse <live>^{tree} origin/main^{tree}` prints one tree twice: **identical, no upload.**
   Never upload a tree that is already live, except for a change outside git that only a new
   deployment picks up (an edited Vercel environment variable), released as its own decision.
2. This prints nothing: **non-runtime only, no upload**; the commits wait for a window with runtime
   changes.

   ```sh
   git diff --name-only <live> origin/main | grep -vP '^(tests/|bench/|\.claude/|\.github/|bin/|CLAUDE\.md$|\.vrrc$|biome\.json$|knip\.config\.ts$|playwright\.config\.ts$|vitest\.config\.ts$|drizzle\.config\.ts$)|^(?!content/|docs/|static/|skills/).*\.(test|spec)\.ts$|^scripts/(?!build/|asset-production/|a2a/interop-report\.json$|mcp-client/interop-report\.json$)'
   ```

3. Anything printed: release.

Non-runtime is only what that pattern drops: tests and benchmarks (not under the served `content/`,
`docs/`, `static/`, `skills/`), agent and repository tooling, check configs, and `scripts/` except
`scripts/build/` (the build runs it), `scripts/asset-production/` (the app spawns it) and the two
interop reports `/showcases/interop` imports. Every other path is runtime, including:
**generated content**, committed (`docs/pattern-library/`, MCP excerpts, bundles, app views,
Paraglide) or built (`scripts/build/`); a generator change alone counts as non-runtime only because
`validate`'s drift checks hold its committed output unchanged; **routes** (`src/routes/`,
`static-delivery.ts`); **dependencies** (`package.json`, `bun.lock`) and the build toolchain
(`Containerfile.dev`, `compose.yaml`, `bunfig.toml`); **configuration** (`vercel.json`,
`vite.config.ts`, `tsconfig.json`, `uno.config.ts`, `project.inlang`). Two builds of one commit
differ (random SVG ids, #65), so comparing builds proves nothing. **If uncertain, release:** a change
believed inert but not dropped by the pattern is held for release review, named in the window's
release and shipped with it unless ApeDevil decides otherwise. Agents never skip on judgment.

### Batching, rollback, status

A release carries every commit since `<live>`, so Instant Rollback reverts the whole window; to keep
the rest, revert the bad squash commit and release it as urgent (b). Retention is unchanged: the last
20 READY production deployments (about ten weeks) stay promotable, and `vr dp` rebuilds any `main`
commit.

Merged is not released. Say "merged as `<sha>`, not released; next window `<date>`" (Goal Driver:
`Deploy pending: next window <date>`), "urgent release requested: (<letter>) <reason>", "nothing to
release (non-runtime)", "window `<date>` skipped: equivalent to live `<live>`", and "released" only
once a `vr dp` of that SHA succeeded. Never "deployed" or "live" for a merge.

## Deploy

Production deploys **from maki, with `vr dp`**, or by one of the two paths in *Deploy away from
maki* below when maki is out of reach. A push or squash to `main` never deploys:
Vercel build minutes ran out on 2026-12-03 and a squash still auto-built, so the Git builds are
off. Cloud sessions build and validate, then report the release state (*Status wording*, above);
they never deploy themselves. When ApeDevil releases follows *Release cadence*, above.
Goal Driver: `.claude/rules/goal-driver.md` lets Claude run the deploy command after a change lands
when the command works in the session. It does not work in a cloud session (no maki, no
`VERCEL_TOKEN`), so Goal Driver work reports "Deploy pending" with the next window and waits for it
like any other merge.

```sh
vr down && git switch main && git pull --ff-only && vr dp
```

`vr dp` (`scripts/vr/deploy.sh`) refuses unless the tree is clean and `HEAD == origin/main`,
then, in a fresh one-shot container: installs from the lockfile, runs the gate (`bun run
validate:deploy`: typecheck, biome, the Vitest and Bun test lanes), builds for production (`bun run build`, with `NODE_ENV`/`VERCEL_ENV=production` and
the commit SHA), asks once, and uploads with `bun run deploy` (`vercel deploy --prebuilt
--prod --archive=tgz`). Any failure stops before the upload, so production keeps the previous deployment.
`-n` gates and builds without uploading. The deploy gate leaves out `validate`'s evidence-ledger
and generated-surface checks: the ledger records each lane's runtime, so the container's Bun
1.3 failed the freshness check on a tree the cloud ship gate had just passed (2026-12-03). The
ship gate keeps those books; `vr dp` re-runs the assertions. Details: `dev-cli.md` → *Prebuilt deploy*.

What makes it so:

| Piece | Where | Does |
|---|---|---|
| Git builds off | `vercel.json` `git.deploymentEnabled: false` | Vercel creates no deployment for any pushed branch. |
| Second guard | `vercel.json` `ignoreCommand` + `.github/deploy-prebuilt` | If a Git build starts anyway, the ignored-build step finds the marker and skips it. The command checks `./` and `../`, so it holds whatever the Root Directory is. |
| Identity | `.vrrc` `DEPLOY_MODE=prebuilt`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` | Tells `vr` this repo deploys itself, and to which project. Not secrets. |
| Token | `VERCEL_TOKEN` exported in maki's shell, team-scoped; `compose.yaml` inherits it by name | Never in the repo. `vr dp` probes it against the project before building. |
| CLI | devDependency `vercel` (exact pin), script `deploy` | The upload, from the lockfile, as one `--archive=tgz`: the output holds ~31,000 files (traced function dependencies) and the API refuses more than 15,000 loose files (first `vr dp`, 2026-12-03). |
| Crons and headers | `scripts/build/carry-vercel-json.ts`, run by `bun run build` | A prebuilt upload ignores `vercel.json`, and adapter-vercel writes no crons or header routes; this copies both into `.vercel/output/config.json`. |

The production build runs the app's production config checks (`ALTCHA_HMAC_KEY`,
`ENCRYPTION_KEY`, `BOT_DETECTION_MODE=live`) against maki's `.env`. They check format only; no value
is baked in, because every variable is read at runtime from Vercel's own environment
(`src/env.ts`). A `.env` that fails them fails the build before anything uploads.

After the first `vr dp`, check that both crons are still listed in Vercel → v10r → Settings →
Cron Jobs.

### Deploy away from maki

Two more paths release the same pushed `main` HEAD when maki is out of reach (owner decision,
2026-12-23). Order of preference: maki, then a codespace, then Vercel's build. The release cadence
and the skip check above apply to all three.

| Path | Command | Builds on | Costs | Needs |
|---|---|---|---|---|
| maki | `vr dp` | the `v10r` container | nothing | maki, `VERCEL_TOKEN` in its shell |
| GitHub Codespace | `vr dc` | the codespace | codespace core hours (120 a month are included in a personal account) | a codespace of this repo, the Codespaces secret `VERCEL_TOKEN` |
| Vercel's build | `vr dv` | Vercel's build machine | billed build CPU minutes | push rights to `main` |

**`vr dc`** (`scripts/vr/deploy-codespace.sh`) is `vr dp` without Podman: it refuses outside a
codespace, fast-forwards `main`, requires a clean tree and `HEAD == origin/main`, probes the token,
installs from the lockfile, runs the deploy gate, builds with the same production environment and
uploads with `bun run deploy`. Then it stops the codespace with `gh codespace stop` (`-k` keeps it
running; if the stop is refused it prints where to stop it by hand). `.devcontainer/devcontainer.json`
defines the machine: the Node 22 dev container image, the GitHub CLI, 4 cores and 16 GB (the client
build peaks near 5 GB), and `scripts/vr/codespace-create.sh` as its create step (pinned Bun, frozen
install, `.env` from `.env.placeholder`, `vr` on the PATH). The placeholder `.env` is enough because
the build checks format only and bakes no value in. With it the build cannot reach the database:
the auth module's OAuth resource lookup fails, is logged, and the build still finishes (seen
2026-12-23 in a cloud session, exit 0). Whether that output equals maki's is not yet compared.
One-time setup:

1. Vercel → [Account Tokens](https://vercel.com/account/tokens): create a token scoped to the team
   that owns v10r, with an expiry. Copy it; Vercel shows it once.
2. GitHub → Settings → [Codespaces](https://github.com/settings/codespaces) → *Codespaces secrets* →
   *New secret*: name `VERCEL_TOKEN`, the token as value, repository access `ApeDevil/v10r`.
3. Same page: set *Default idle timeout* to 5 minutes, so a codespace `vr dc` could not stop costs
   little.

To release: open [codespaces.new/ApeDevil/v10r](https://codespaces.new/ApeDevil/v10r) (or start
the existing one at [github.com/codespaces](https://github.com/codespaces)), wait for the create
step, then run `vr dc -y` in its terminal. A secret added while a codespace runs reaches it only
after a stop and start.

**`vr dv`** (`scripts/vr/deploy-vercel.sh`) uses the Git build that `vercel.json`'s `ignoreCommand`
allows: production builds only for a `main` commit whose message carries `[deploy]`. It pushes one
empty commit with that marker onto `main` (same tree, plain push, never forced), so Vercel builds
exactly the commit the message names once the GitLab sync has copied it. It refuses when `main`'s
HEAD already carries the marker. The marker commit changes no file, so the skip check sees no
difference. Unverified as of 2026-12-23: neither path has released production yet.

Why a GitHub Action and not a mirror setting: GitLab's pull mirror (GitLab fetches from GitHub)
is Premium-only, and its free push mirror runs the wrong direction.

## The database

A ship moves code, not the database. When the shipped commit changed
`src/lib/server/db/schema/`, the ship report says production needs the change; it is applied
separately, on ApeDevil's word — locally with `db:push`, from a cloud session through the Neon
connector (`cloud-database-changes.md`).

## One-time configuration

The one credential: ApeDevil's GitLab personal access token `v10r-gh` (scope `write_repository`,
expires 2027-10-19), stored as secret `GITLAB_PROMOTION_TOKEN` on GitHub environment
`gitlab-promotion`, which admits `main` only. As project owner he may push the protected
GitLab `main`.

| # | Where | Do |
|---|---|---|
| 1 | GitHub → v10r → Settings → Environments → `gitlab-promotion` | Untick **Required reviewers**, *Save protection rules*. Keep deployment branch `main`. |
| 2 | GitLab → v10r → Settings → Repository → Mirroring repositories | Delete the push mirror to GitHub (it runs the old direction and would fight the sync), then revoke the GitHub token it used. |
| 3 | Vercel → v10r → Settings → Build and Deployment → Node.js Version | **22.x**, the engine the gate runs on (cloud, container, `adapter-vercel` `nodejs22.x`). [deployment.md](./deployment.md#runtime-parity) |

GitHub `main` carries no branch protection; the script's plain push is a fast-forward, so a
protection rule that blocks force-pushes would not stop it. Never add one that *requires* pull
requests: the script would exit 4.

Token expired: create a new one (GitLab → Edit profile → Access tokens, scope
`write_repository`) and replace the environment secret.

## When something goes wrong

| Symptom | Fix |
|---|---|
| Script exit 1, gate failed | Fix on the branch, push, ship again. Nothing reached `main`. |
| Script exit 3, `main` moved | `git merge origin/main` on the branch, push, ship again (the gate re-runs). With `--expect-sha`: stop; the merged branch has a new SHA that needs a renewed release approval. |
| Script exit 1, "renewed release approval" | The approved SHA is not what would ship (branch moved locally or on the server, or `main` moved after the review). Stop and report; re-approve the new SHA in `/admin/feedback`. |
| Script exit 4, push denied | Report the error; ApeDevil checks GitHub access. Nothing reached `main`. |
| Sync fails, push rejected or auth error | Token expired, revoked or lacking `write_repository`: replace the secret, then re-run the workflow. |
| Sync fails "rejected, non-fast-forward" | GitLab `main` got a commit GitHub does not have. Bring it into GitHub (or drop it on GitLab), re-run. |
| `vr dp` fails (gate, build, token, upload) | Nothing was uploaded; production keeps serving the previous deployment. Fix forward and ship, then `vr dp` again. A 403 on the token probe is usually a stale shell export (`dev-cli.md`). |
| Shipped something wrong | Roll back (below). |

## Rollback

Only on ApeDevil's word. Every ship is one commit, so the previous `main` commit is the last good
state. Put `main` back on it without rewriting history: on a branch from `main`,
`git revert --no-edit <ship SHA>` (or, for several ships, `git checkout <good SHA> -- .` and
commit), then ship that branch and `vr dp` it as an urgent release (b). The tree on `main` then equals the good commit's,
and nothing is force-pushed. While the fix is on its way, Vercel can
serve the previous deployment at once (*Instant Rollback* in the project's Deployments).
