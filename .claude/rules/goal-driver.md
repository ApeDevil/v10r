# Goal Driver

This repository takes part in Goal Driver. Before acting on any GitHub issue, load the `goal-driver` skill and follow it exactly.

## This repository

- Verification: `bun run validate` and `bun run validate:build`. There is no CI pipeline (`gitlab-sync.yml` only copies `main` to GitLab), so these must pass locally before merging.
- Direct commits: Allowed for simple fixes that meet the goal-driver skill's direct-path conditions.
- Merge: Claude may squash-merge a pull request when all of its checks are green.
- Deploy: Claude may run the repository's deploy command, `vr dp` (it builds `main` and uploads it with `bun run deploy`; it needs `VERCEL_TOKEN`), after a change lands, when that command works in the session. Otherwise report "Deploy pending". A push to the default branch also syncs to GitLab.
- Protected paths: listed in `.github/goal-driver-protected-paths`. A change to any of them needs a pull request with the human's `authorized` label.
