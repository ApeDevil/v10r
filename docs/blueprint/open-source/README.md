# Open Source

How to run a secure public project, its website included. Written for any project, with LYNXware
(keyboard hardware, firmware and website) as the worked example.

**No project has gone through the whole checklist yet.** What was tried is under
[What was run](#what-was-run).

## Files

| File | Topics |
|------|--------|
| **[publishing.md](./publishing.md)** | • Order of work from a private repository to a public one, and why the history stays behind<br>• `bun run open-source:check`: what it finds, licences per file, exceptions<br>• What a scan cannot decide<br>• Settings of the new repository, workflows and forks, backups |
| **[licensing.md](./licensing.md)** | • Share-alike or permissive, and what each asks for<br>• Worked examples: hardware (CERN-OHL-S), firmware and website (GPL), docs and pictures (CC-BY-SA)<br>• Several licences in one project: REUSE, SPDX, closed libraries, MIT inside GPL<br>• Name policy, reserved art, contributions (inbound=outbound, DCO, CLA), earning money |
| **[community.md](./community.md)** | • What a solo maintainer answers, how fast, and what they decline<br>• Proposal goals: an outsider's proposal starts nothing, a goal in the maintainer's own words does<br>• Agent safety: outside text is data, and what enforces it |
| **[templates/](./templates/)** | • Files to copy into another repository: README opening, SECURITY, CONTRIBUTING, code of conduct, issue forms, pull request template, a checked workflow that starts an agent |

## The checklist

Work it off from top to bottom, in the private repository until step 15. A step marked **person** is
decided or done by a human. An agent may prepare it.

### While everything is private

1. [ ] Back up the repository with all branches, issues and discussions, and restore it once
   ([backups](./publishing.md#backups)).
2. [ ] Revoke every key that was ever committed, and load the new ones from outside the code
   ([why](./publishing.md#a-committed-key-is-a-lost-key)).
3. [ ] List everything you did not make yourself, with its licence. Remove what you may not pass on
   ([other people's material](./publishing.md#what-a-scan-cannot-decide)).
4. [ ] **Person:** choose a licence for each part: hardware, firmware, software, docs and pictures
   ([start here](./licensing.md#start-from-what-you-want)).
5. [ ] Write the licence into every file or folder, and a table of them into the README
   ([several licences](./licensing.md#several-licences-in-one-project)). Write a permission for a
   closed library now, before anyone else has contributed.
6. [ ] Set the name policy, and keep reserved art in a folder of its own
   ([name and logo](./licensing.md#what-a-licence-does-not-protect)).
7. [ ] Write public versions of the agent instructions, and take out deployment ids and private names
   ([what a scan cannot decide](./publishing.md#what-a-scan-cannot-decide)).
8. [ ] Copy the [templates](./templates/README.md): README opening, SECURITY, CONTRIBUTING, code of
   conduct, issue forms, pull request template.
9. [ ] Say in the README what is not ready, for example hardware nobody has validated
   ([where the project stands](./community.md#say-where-the-project-stands)).
10. [ ] Run `bun run open-source:check <checkout>` until nothing is open
    ([the check](./publishing.md#the-check)).

### The new repository, still private

11. [ ] Publish one fresh root commit into a new, empty, private repository
    ([commands](./publishing.md#publish-the-fresh-root-commit)).
12. [ ] Clone it anew and run the check again. The count of commits is 1, and the log names only the
    public identity.
13. [ ] Set the branch rules, the rights of workflows and the approval for forks, as far as the plan
    allows ([settings](./publishing.md#settings-of-the-new-repository)).
14. [ ] If agents will work there, go through
    [before the agent is switched on](./community.md#before-the-agent-is-switched-on).

### Going public

15. [ ] **Person:** make the repository public. Never an agent, never a workflow.
16. [ ] Turn on what needed a public repository: secret scanning with push protection, private
    vulnerability reporting, Discussions. Look at each setting instead of assuming it.
17. [ ] Try it with a second account: open an issue, comment, set up a fork. Nothing starts.
18. [ ] **Person:** tell people. Keep one fixed slot a week for answers
    ([what to answer](./community.md#what-to-answer-and-how-fast)).

## What was run

| Part | What was run | What was not |
|---|---|---|
| The check | Tests with planted keys, addresses, links and missing licences, and a clean example | A whole migration |
| The fresh root commit | The commands of the guide, against a local repository with an old branch, a tag and a removed file | The same on GitHub |
| Licences | The check finds files without one. The claims were read against the official texts | `reuse lint` on a real project, a lawyer's review |
| The public side | The permission check of the workflow with stand-in answers, and the labels of the forms | The workflow and the forms on a live repository |
| Backups | – | The commands and a restore |

## The pattern records

Three records lead here: **secure open-source project** for the whole way, **licensing by part** for
the licences alone, and **contributions from outside** for a project that is already public. The last
one stands alone because such a project, above all one that now adds an agent, needs these rules
without a migration.
