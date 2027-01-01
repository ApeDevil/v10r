---
description: "From a private repository to a clean public one: the order of work, a check that reports leaks, and the settings of the new repository."
---

# Publish a private repository safely

Publishing cannot be taken back. Whatever was public for a minute may have been cloned, forked or
indexed. So the work happens while everything is still private, a check runs twice, and a human
makes the repository public as the very last step.

## The order of work

1. **Back up** the private repository ([Backups](#backups)). It stays private and keeps its history.
2. **Clean** it: remove what must not be public, and replace every key that was ever committed.
3. **Check** it with `bun run open-source:check` until nothing is open.
4. **Decide** by hand [what a scan cannot decide](#what-a-scan-cannot-decide).
5. **Publish a fresh root commit** into a new, empty, private repository.
6. **Check again**, on a new clone of that repository.
7. **Set up** the new repository ([Settings](#settings-of-the-new-repository)).
8. **Make it public.** A human does this, never an agent or a workflow.

## Why a fresh history

The check reads the files of one version. An old repository has thousands of versions, and a file
deleted yesterday is still in every commit before it. Rewriting the history to remove it is
possible, but it is easy to miss a branch, a tag or a pull request, and GitHub
[may still serve the old commits](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository)
through cached views, pull requests and forks. A single new commit in a new repository has nothing
behind it. That is the default here.

It has a price:

- **The story of the code**: `git blame`, `git bisect`, old tags and releases.
- **Credit.** If other people contributed, name them in the new repository, and keep every copyright
  notice their licence asks for.
- **Issues, discussions, stars and watchers** stay with the private repository.
- **Links** to old commits and issues end in a 404 for the public.

Keep the private repository as the archive. Never add it as a remote of the public checkout: one
push of an old branch brings the whole history along.

## A committed key is a lost key

Deleting a key from the code does not make it secret again. It may be in clones, backups, build logs
and old commits. **Revoke it at the service that issued it and create a new one**, also when the old
history is never published. GitHub gives the same advice:
[revoke or rotate first](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository).
Then load the new key from the environment or a secret store.

## The check

```bash
bun run open-source:check ../my-project
```

It runs from a v10r checkout, against the top folder of any other local checkout. It reads every file
that Git tracks, and every new file that Git does not ignore. It changes nothing there. Each finding is a file, a line, a
kind and a rule. The value itself is never printed, so the output can go into a log or to an agent.

```text
firmware/src/link.cpp:12  device-address  hardware-address
README.md:40  private-repository  not-public
2 files checked, 2 findings, 0 accepted by exception
```

| Kind | What it finds |
|---|---|
| `secret` | Keys and tokens, found by [Secretlint](https://github.com/secretlint/secretlint) and its rules for many providers. Added here: a password or token under a telling name that no provider rule knows |
| `private-key` | Private keys in text, and key files by name |
| `environment-file` | `.env` files and the like. Templates such as `.env.example` are fine |
| `home-path` | `/home/…`, `/Users/…` and `C:\Users\…` with a person's name, also inside compiled files |
| `email-address` | Every address except reserved example domains and no-reply addresses |
| `device-address` | MAC addresses, also written as six bytes in C |
| `private-repository` | Links to GitHub, GitLab, Bitbucket and Codeberg that answer "not found" without a login |
| `missing-licence` | Files that no licence covers |
| `large-file` | Files over 5 MiB |
| `unread` | Files it could not read. They count as findings, not as passed |

Exit code 0 means nothing is open, 1 means there are findings, 2 means the check could not run.

- **Comments cannot silence it.** `secretlint-disable` has no effect. The exceptions file is the only
  way to accept a finding.
- **Repository links** are asked for without any login, so the host sees the name and nothing else.
  Without a network each link is reported as `could-not-be-checked`.
- **Licences:** a licence file covers its folder and everything below. Once a project has a
  `LICENSES` folder or a `REUSE.toml`, the licence at the top no longer covers everything, and each
  file needs its own statement after the [REUSE](https://reuse.software/spec-3.3/) convention.

### Exceptions

Some findings are right as they are, such as a public contact address. They go into
`going-public-exceptions.json` at the top of the checked project, or into another file given with
`--exceptions`:

```json
{
	"accepted": [
		{
			"kind": "email-address",
			"path": "SECURITY.md",
			"findings": 1,
			"reason": "The public contact for security reports."
		}
	],
	"publicRepositories": [
		{
			"repository": "github.com/maker/keyboard",
			"reason": "This repository. It becomes public in the last step."
		}
	]
}
```

`findings` is the exact number accepted. One more or one less, and the exception no longer counts.
The same number with another value does count, so look again when an accepted file changes. The
file is published too: a reason must not reveal what it excuses, and a private repository is
never listed there.

## What a scan cannot decide

A clean result means that no known pattern was found. It does not mean that publishing is right.

- **Material of other people.** Datasheets, fonts, photos, 3D models, logos, vendor libraries and
  code copied from a forum. Being able to download something is not a right to pass it on. Find the
  licence of each, or leave the file out and link the source. An
  [asset rights manifest](../integrity/truth.md#asset-rights-manifest) keeps the answers.
- **Instructions for agents.** `CLAUDE.md`, `AGENTS.md`, `.claude/`, prompts, notes and plans. Read
  them as a stranger would. They name people, habits, private projects and weak spots. Write a public
  version instead of trimming the private one.
- **Deployment settings and ids.** Project, account and zone ids, internal host names, database names
  and firewall rules. Most are no secrets, but together they draw a map. Keep what a reader needs to
  run the project themselves.
- **Pictures and documents.** Look at screenshots, and remove the metadata: photos can hold a
  location, PDF and CAD files the name of their author.
- **Words.** Customer names, prices, jokes about a supplier, an unannounced product.
- **Who the commits are signed as.** Name, address and time zone of a commit are public for good.
  Use the [no-reply address](https://docs.github.com/en/account-and-profile/how-tos/email-preferences/setting-your-commit-email-address)
  GitHub gives you, and decide whether agents appear as co-authors. Commit messages can also carry
  links to private sessions.

## Publish the fresh root commit

Create a new **private** repository without a README, licence or `.gitignore`. Then start from the
cleaned version:

```bash
mkdir public
git -C private archive HEAD | tar -x -C public
cd public
git init -b main
git config user.name "maker"
git config user.email "<id>+maker@users.noreply.github.com"
git add --all --force
git commit -m "First public version"
git remote add origin git@github.com:maker/keyboard.git
git push -u origin main
```

`git archive` takes committed files only, so nothing that merely lies in the folder comes along.
Submodules are left out and need their own decision.

Now check what really arrived, in a new clone:

```bash
git clone git@github.com:maker/keyboard.git arrived
git -C arrived rev-list --all --count
git -C arrived log --all --format='%an <%ae> | %cn <%ce> | %aI%n%B'
bun run open-source:check arrived
```

The count is `1`, the log shows only the public identity, and the check is clean. On GitHub the
repository has one branch, no tags, no releases, no issues and no workflow runs.
[Workflow logs become public](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/managing-repository-settings/setting-repository-visibility)
together with the code.

If the second check finds something, delete this repository and make a new one. Do not repair it with
a second commit, because the first one stays readable.

## Settings of the new repository

Some settings exist on a free plan only once the repository is public. Prepare what you can, and turn on
the rest right after the switch, before you tell anyone.

| Setting | Set it to |
|---|---|
| Default branch | A [ruleset](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets): no force push, no deletion, changes through a pull request. Keep the bypass list as short as possible |
| [Secret scanning](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/enabling-features-for-your-repository/managing-security-and-analysis-settings-for-your-repository) | On, with **push protection**. Do not assume that it is on; look |
| [Private vulnerability reporting](https://docs.github.com/en/code-security/how-tos/report-and-fix-vulnerabilities/configure-vulnerability-reporting/configure-for-a-repository) | On, so that nobody has to describe a hole in a public issue |
| [Installed apps](https://docs.github.com/en/apps/using-github-apps/reviewing-and-modifying-installed-github-apps) | Only selected repositories, and only apps this one needs. An app with access to all repositories has access to the new one too |
| Collaborators and deploy keys | Nobody and none, until there is a reason |

### Workflows and forks

Anyone can fork a public repository and send a pull request that contains code. Workflows must not
give that code anything of value.

- **Use `pull_request`.** For a fork it runs with a read-only token and
  [without secrets](https://docs.github.com/en/actions/reference/security/securely-using-pull_request_target).
- **Never let `pull_request_target` run contributed code.** It has the secrets and the token of your
  repository. It is safe only while nothing from the pull request is executed, and a build, a test or
  an install executes it. The same holds for `issue_comment` and `workflow_run`. GitHub now blocks
  `pull_request_target` in public repositories by default. Leave it that way.
- **Require approval** for workflow runs of
  [all external contributors](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/enabling-features-for-your-repository/managing-github-actions-settings-for-a-repository).
  The weaker choice ends after one merged typo fix.
- **Read-only by default.** Set the workflow permissions of the repository to read, let each job ask
  for more by name, and do not let workflows create or approve pull requests.
- **Titles, branch names and comments are input.** Hand them to a script through an
  [environment variable](https://docs.github.com/en/actions/reference/security/secure-use), never
  inside the script text.
- **No self-hosted runner** for a public repository. It would run the code of strangers on your
  machine.

## Backups

A clone holds the branch you work on. A backup holds all of them, and what is not in Git at all.

```bash
git clone --mirror git@github.com:maker/keyboard.git keyboard.git
git -C keyboard.git lfs fetch --all
```

The first line brings every branch and tag, the second the files in Git LFS, if the project uses it.
Issues and discussions need an export:

```bash
R=maker/keyboard
gh api --paginate "repos/$R/issues?state=all&per_page=100" > issues.json
gh api --paginate "repos/$R/issues/comments?per_page=100" > issue-comments.json
gh api --paginate "repos/$R/pulls/comments?per_page=100" > review-comments.json
gh api graphql --paginate -F owner="${R%/*}" -F name="${R#*/}" -f query='
query($owner: String!, $name: String!, $endCursor: String) {
  repository(owner: $owner, name: $name) {
    discussions(first: 20, after: $endCursor) {
      pageInfo { hasNextPage endCursor }
      nodes {
        number title body createdAt author { login } category { name }
        comments(first: 100) {
          totalCount
          nodes {
            body createdAt isAnswer author { login }
            replies(first: 50) { totalCount nodes { body createdAt author { login } } }
          }
        }
      }
    }
  }
}' > discussions.json
```

The issue export includes pull requests. In the discussions, a `totalCount` above 100 comments or 50
replies means that some are missing. Pictures in issues are only links. GitHub's own
[migration archive](https://docs.github.com/en/repositories/archiving-a-github-repository/backing-up-a-repository)
leaves discussions out.

Keep the backup outside GitHub, encrypted if the repository is private, and make a new one at a fixed
interval. Restore it once into an empty private repository. Until then it is only a hope.

## Related

- [Release and sync](../../stack/ops/shipping.md): how v10r itself reaches its public repository.
- [Asset rights manifest](../integrity/truth.md#asset-rights-manifest): who owns which picture, model
  and font.
