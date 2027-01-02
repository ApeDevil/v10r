# Contributions from outside

> Generated from `pattern-library/registry.json` by `scripts/agent-skills/build.ts` — do not edit; change the registry and run `bun run skills:build`.

**Kind:** pattern — build it in the target project

**Category:** Anti-Abuse · **Tier:** deep · **Maturity (derived):** demonstrated · 0/7 invariants verified, 3 partial · **Risk:** high — one comment can misuse an agent that has rights; the start check, the lock and narrow rights limit the harm and cannot rule it out

Let strangers report, ask and propose in a public repository without giving their text any power over your agents. Questions, bugs, proposals and security reports each have a door. A proposal is only read; work starts from a new issue in the maintainer's own words, started by someone with write access and locked while an agent works on it. Checks outside the agent enforce this, not its instructions.

**When to use:** Use in any public repository, above all when an AI agent or a workflow reads issues, comments or pull requests there. It also fits a project that has been public for years and now adds an agent.

**Capabilities:** issue triage · proposal goals · agent start check · community templates · safe agent start

[Explore its composition, dependencies, evidence and adoption plan](https://www.v10r.dev/ontology/outside-contributions)

## Avoid when

- Nobody outside can write there: the repository is private, or issues and pull requests are closed to strangers
- The untrusted text comes in through your own application, not through the repository: take `untrusted-content-boundary`

## Alternatives

- **No agent reads the repository at all** — prefer when the project is small enough to run by hand
- **Interaction limits for everyone but collaborators** — prefer when a wave of spam arrives, or you are away for a while

## Docs

- `docs/blueprint/open-source/community.md` — What to answer, proposal goals, and what enforces agent safety ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/open-source/community.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/open-source/community.md))

## Code

- `docs/blueprint/open-source/templates/README.md` — The files to copy and what to set up first ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/open-source/templates/README.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/open-source/templates/README.md))
- `docs/blueprint/open-source/templates/start-agent-workflow.yml` — Checks who set the label and who wrote the issue, locks it, then starts ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/open-source/templates/start-agent-workflow.yml) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/open-source/templates/start-agent-workflow.yml))
- `docs/blueprint/open-source/templates/issue-form-proposal-goal.yml` — The form for a proposal ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/open-source/templates/issue-form-proposal-goal.yml) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/open-source/templates/issue-form-proposal-goal.yml))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/server/docs/open-source-templates.gate.test.ts` (1 selected test group) — partially verifies (passed, current) · covers public-text-starts-no-agent (partly), outside-text-filtered-first (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/docs/open-source-templates.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/docs/open-source-templates.gate.test.ts))
- unit-test `src/lib/server/docs/open-source-templates.gate.test.ts` (1 selected test group) — partially verifies (passed, current) · covers templates-start-nothing (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/docs/open-source-templates.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/docs/open-source-templates.gate.test.ts))

## Invariants

- `public-text-starts-no-agent` [partially verified] Public text never starts an agent: both who set the starting label and who wrote the issue need write access, and an error counts as a no.
- `templates-start-nothing` [partially verified] No issue form or template sets a label that starts work.
- `goal-in-own-words` [not verified] Work an agent does is written by the maintainer as a new issue; the text of a proposal is never copied into it.
- `outside-text-filtered-first` [partially verified] Comments by people without write access are left out before the agent reads, and the issue is locked when work starts.
- `stranger-code-without-secrets` [not verified] Code from a fork never runs with secrets or a write token.
- `person-decides` [not verified] A person starts a goal, approves changes to workflows, secrets and access, and releases.
- `readiness-stated` [not verified] The README says what is not ready and what happens if somebody uses it anyway.

## Emulation notes

- No project has used these files yet. Before an agent is switched on, try it with a second account: open an issue, comment, and see that nothing starts.
- Alone, answer in one fixed slot a week, promise a first answer and never a date for a fix, and decline early and kindly.
- Telling an agent to ignore strangers is no protection. Use checks that run before it and a token that cannot do harm.
- An agent that posts through your account counts as the owner. The author field then says whose account it was, not that a person wrote it.
- Keep apart reading outside text, holding secrets, and being able to change or send something. An agent with all three can be turned against you by one comment.

## Relationships

**References (context only, never a step)**

- [Untrusted-content boundary](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/untrusted-content-boundary.md) — The same rule inside an application's own AI tools: outside text is data. There the tool layer enforces it, here the repository's checks do.
- [Deskbot approval gate](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/deskbot-approval-gate.md) — Another form of a person deciding before an agent changes something, inside an app instead of a repository.

**Applies (principles to review the work against)**

- [Secure by Design](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/secure-by-design.md) — Records that add a connection, a secret, an endpoint or stored personal data answer its seven questions in order, and write down an answer that does not hold.

**Part of**

- [Secure open-source project](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/open-source-project.md) (required)


---

_Machine-readable record: `outside-contributions` in `pattern-library/registry.json`._
