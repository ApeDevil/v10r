/**
 * The registry as it stood at a historical commit, for the preservation gate.
 *
 * The reconciliation manifests name two commits that predate the squash onto `main`, so no branch
 * holds them. Each is kept alive by an annotated tag. A fresh or shallow clone does not have their
 * objects, so they are fetched here, explicitly and once, instead of being assumed present. A
 * commit that cannot be obtained is an error with the command that repairs it: never a skip.
 */
import { execFileSync } from 'node:child_process';

/** The preserved commits, by the short id the manifests cite. */
export const PRESERVED_COMMITS: Record<string, { sha: string; tag: string }> = {
	'742cf8b': { sha: '742cf8b0c4f71cc465350b870fb46aa4d09bdfb0', tag: 'poe-preservation-slice-1' },
	'786b603': { sha: '786b603147174cb405fd009809e730756956a941', tag: 'poe-preservation-slice-2' },
};

const REGISTRY_PATH = 'pattern-library/registry.json';
const read = new Map<string, string>();

function git(root: string, args: string[]): string | null {
	try {
		return execFileSync('git', args, {
			cwd: root,
			maxBuffer: 64 * 1024 * 1024,
			stdio: ['ignore', 'pipe', 'ignore'],
		}).toString();
	} catch {
		return null;
	}
}

/** `registry.json` at the cited commit, fetching the commit by its tag (then by its id) when the clone lacks it. */
export function historicalRegistry(root: string, commit: string): string {
	const preserved = PRESERVED_COMMITS[commit];
	if (!preserved) throw new Error(`${commit} is not a preserved commit: add its full id and tag to PRESERVED_COMMITS.`);
	const known = read.get(preserved.sha);
	if (known !== undefined) return known;
	const show = () => git(root, ['show', `${preserved.sha}:${REGISTRY_PATH}`]);
	let text = show();
	if (text === null) {
		git(root, ['fetch', '--no-tags', '--depth=1', 'origin', `refs/tags/${preserved.tag}`]);
		text = show();
	}
	if (text === null) {
		git(root, ['fetch', '--no-tags', '--depth=1', 'origin', preserved.sha]);
		text = show();
	}
	if (text === null) {
		throw new Error(
			`The preserved commit ${preserved.sha} (tag ${preserved.tag}) is not in this clone and could not be fetched. ` +
				`Run: git fetch --no-tags --depth=1 origin refs/tags/${preserved.tag}`,
		);
	}
	read.set(preserved.sha, text);
	return text;
}
