import type { GoingPublicFinding } from './going-public-finding.ts';

const HOSTED_REPOSITORY =
	/(?<=^|www\.|[^\w.-])(?:(?<host>github\.com|gitlab\.com|bitbucket\.org|codeberg\.org)(?::\d+)?[/:]|(?<alias>raw\.githubusercontent\.com\/|api\.github\.com\/repos\/|codeload\.github\.com\/|github:))(?<path>[\w.-]+\/[\w./-]+)/gi;

const ANSWER_TIMEOUT_MS = 10_000;
const PARALLEL_LOOKUPS = 8;

export type RepositoryVisibility = 'public' | 'not-public' | 'unknown';
export type LookUpVisibility = (repository: string) => Promise<RepositoryVisibility>;

export interface RepositoryLink {
	repository: string;
	path: string;
	line: number;
}

function repositoryName(host: string, path: string): string | null {
	const segments = (path.split('/-/')[0] ?? '').split('/').filter(Boolean);
	const kept = host === 'gitlab.com' ? segments : segments.slice(0, 2);
	const name = kept
		.join('/')
		.replace(/\.+$/, '')
		.replace(/\.git$/i, '');
	return name.includes('/') ? `${host}/${name}`.toLowerCase() : null;
}

export function findRepositoryLinks(path: string, text: string): RepositoryLink[] {
	return text.split('\n').flatMap((content, index) =>
		[...content.matchAll(HOSTED_REPOSITORY)].flatMap(({ groups }) => {
			const repository = repositoryName(groups?.host?.toLowerCase() ?? 'github.com', groups?.path ?? '');
			return repository ? [{ repository, path, line: index + 1 }] : [];
		}),
	);
}

export async function lookUpAnonymously(repository: string): Promise<RepositoryVisibility> {
	try {
		const answer = await fetch(`https://${repository}`, {
			method: 'HEAD',
			credentials: 'omit',
			signal: AbortSignal.timeout(ANSWER_TIMEOUT_MS),
		});
		if (answer.status === 404 || new URL(answer.url).pathname.endsWith('/sign_in')) return 'not-public';
		return answer.ok ? 'public' : 'unknown';
	} catch {
		return 'unknown';
	}
}

export async function findPrivateRepositories(
	links: RepositoryLink[],
	lookUp: LookUpVisibility,
): Promise<GoingPublicFinding[]> {
	const waiting = [...new Set(links.map(({ repository }) => repository))];
	const visibility = new Map<string, RepositoryVisibility>();
	const lookUpNext = async () => {
		for (let repository = waiting.pop(); repository; repository = waiting.pop()) {
			visibility.set(repository, await lookUp(repository));
		}
	};
	await Promise.all(Array.from({ length: PARALLEL_LOOKUPS }, lookUpNext));
	return links
		.filter(({ repository }) => visibility.get(repository) !== 'public')
		.map(({ repository, path, line }) => ({
			kind: 'private-repository',
			path,
			line,
			rule: visibility.get(repository) === 'not-public' ? 'not-public' : 'could-not-be-checked',
		}));
}
