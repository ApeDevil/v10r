# Goal Driver

This repository takes part in Goal Driver. Before acting on any GitHub issue, load the `goal-driver` skill and follow it exactly.

## This repository

- Verification: `bun run validate` and `bun run validate:build`. There is no CI pipeline (`gitlab-sync.yml` only copies `main` to GitLab), so these must pass locally before merging.
- Merge: Claude may squash-merge when all required checks are green.
- Deploy: Claude must not deploy. Merging to `main` does not deploy: `vercel.json` disables Git deployments and `.github/deploy-prebuilt` skips Git builds; production moves only when ApeDevil runs `vr dp` on maki. A merge does sync `main` to GitLab.
- Protected paths: listed in `.github/goal-driver-protected-paths`. A change to any of them needs the human's `authorized` label.
