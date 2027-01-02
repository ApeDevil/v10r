import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const GUIDE = 'docs/blueprint/open-source/publishing.md';
const PUBLIC_ADDRESS = 'git@github.com:maker/keyboard.git';
const REMOVED_BEFORE_PUBLISHING = 'customer-list.txt';

const publishingCommands = [...readFileSync(GUIDE, 'utf8').matchAll(/```bash\n(.*?)```/gs)]
	.map(([, commands]) => commands)
	.find((commands) => commands.includes('archive HEAD'));

describe("the guide's commands for a fresh root commit", () => {
	let folder: string;
	let environment: NodeJS.ProcessEnv;

	const run = (command: string, cwd = folder) => {
		const { status, stdout, stderr } = spawnSync('bash', ['-e', '-c', command], {
			cwd,
			env: environment,
			encoding: 'utf8',
		});
		expect(status, stderr).toBe(0);
		return stdout.trim();
	};

	beforeAll(() => {
		folder = mkdtempSync(join(tmpdir(), 'fresh-history-'));
		const gitConfig = join(folder, 'gitconfig');
		writeFileSync(gitConfig, `[url "${join(folder, 'published.git')}"]\n\tinsteadOf = ${PUBLIC_ADDRESS}\n`);
		environment = { PATH: process.env.PATH, GIT_CONFIG_GLOBAL: gitConfig, GIT_CONFIG_NOSYSTEM: '1' };
		run(`git init --bare -b main published.git
git init -b main private
cd private
git config user.name "private person"
git config user.email "person@private.example"
echo "a customer" > ${REMOVED_BEFORE_PUBLISHING}
echo "# Keyboard" > README.md
git add --all
git commit -m "Private work"
git tag private-release
git branch private-experiment
git rm ${REMOVED_BEFORE_PUBLISHING}
git commit -m "Cleaned"
echo "only on this computer" > untracked-note.txt`);
		run((publishingCommands ?? 'exit 1').replace('<id>', '1'));
		run('git clone published.git arrived');
	}, 30_000);

	afterAll(() => rmSync(folder, { recursive: true, force: true }));

	it('publish one commit, one branch and no tag', () => {
		expect(run('git rev-list --all --count', join(folder, 'published.git'))).toBe('1');
		expect(run('git for-each-ref --format="%(refname)"', join(folder, 'published.git'))).toBe('refs/heads/main');
	});

	it('publish the cleaned files and neither a removed nor an untracked one', () => {
		expect(run('git ls-files', join(folder, 'arrived'))).toBe('README.md');
		const objects = run(
			'git cat-file --batch-all-objects --batch-check="%(objecttype)"',
			join(folder, 'published.git'),
		);
		expect(objects.split('\n').sort()).toEqual(['blob', 'commit', 'tree']);
	});

	it('name the public identity only', () => {
		expect(run('git log --all --format="%an <%ae> | %cn <%ce>"', join(folder, 'arrived'))).toBe(
			'maker <1+maker@users.noreply.github.com> | maker <1+maker@users.noreply.github.com>',
		);
	});
});
