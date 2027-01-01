# Open-Source Templates

Files to copy into another repository. **None of them takes effect here:** GitHub looks for them in
`.github/`, the root or `docs/` itself, not in this folder. When and why to use each is in
[community.md](../community.md).

Copy a file, replace everything in `[BRACKETS]`, and read it once as a stranger would.

| File here | Copy to | Set up first |
|---|---|---|
| [project-readme.md](./project-readme.md) | The top of `README.md` | – |
| [security.md](./security.md) | `SECURITY.md` | Turn on private vulnerability reporting |
| [contributing.md](./contributing.md) | `CONTRIBUTING.md` | Turn on Discussions, choose the licences |
| [code-of-conduct.md](./code-of-conduct.md) | `CODE_OF_CONDUCT.md` | A private contact address |
| [pull-request-template.md](./pull-request-template.md) | `.github/pull_request_template.md` | – |
| [issue-form-bug.yml](./issue-form-bug.yml) | `.github/ISSUE_TEMPLATE/bug.yml` | Label `bug` |
| [issue-form-proposal-goal.yml](./issue-form-proposal-goal.yml) | `.github/ISSUE_TEMPLATE/proposal-goal.yml` | Label `proposal` |
| [issue-form-question.yml](./issue-form-question.yml) | `.github/ISSUE_TEMPLATE/question.yml` | Label `question`. Only while Discussions is off |
| [issue-chooser.yml](./issue-chooser.yml) | `.github/ISSUE_TEMPLATE/config.yml` | Turn on Discussions and private vulnerability reporting |
| [start-agent-workflow.yml](./start-agent-workflow.yml) | `.github/workflows/start-agent.yml` | Only with an agent. Label `go`, and your own start step |

A label that does not exist in the repository is not added, so create the labels first. No form sets a
label that starts work, and `src/lib/server/docs/open-source-templates.gate.test.ts` checks it.
