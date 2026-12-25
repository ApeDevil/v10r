import { createHash } from 'node:crypto';
import { access, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, posix } from 'node:path';

type Problem = { path: string; problem: 'changed' | 'missing' | 'unexpected' | 'unpinned' };
interface Manifest {
	toolchain: string;
	sources: Record<string, string>;
	outputs: Record<string, string>;
}

const MANIFEST = 'tool/manifest.json';
const byName = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const escapeHtml = (text: string) =>
	text.replace(/[&<>"']/g, (character) => `&#${character.codePointAt(0)};`).replace(/\r/g, '&#13;');

async function filesBelow(root: string, folder: string): Promise<string[]> {
	const entries = await readdir(join(root, folder), { withFileTypes: true }).catch((error) => {
		if (error.code === 'ENOENT') return [];
		throw error;
	});
	const found = await Promise.all(
		entries.map((entry) => {
			const path = posix.join(folder, entry.name);
			return entry.isDirectory() ? filesBelow(root, path) : [path];
		}),
	);
	return found.flat().sort(byName);
}

async function generate(root: string): Promise<Map<string, Buffer>> {
	const pages = new Map<string, Buffer>();
	const index: { page: string; title: string }[] = [];
	const notes = (await filesBelow(root, 'notes')).filter((path) => /^notes\/[^/]+\.txt$/.test(path));
	for (const path of notes) {
		const name = posix.basename(path, '.txt');
		const [title, ...rest] = (await readFile(join(root, path), 'utf8')).split(/\r?\n/);
		const html = `<!doctype html>\n<meta charset="utf-8">\n<title>${escapeHtml(title)}</title>\n<h1>${escapeHtml(title)}</h1>\n<pre>${escapeHtml(`\n${rest.join('\n')}`)}</pre>\n`;
		pages.set(`site/${name}.html`, Buffer.from(html));
		index.push({ page: `${name}.html`, title });
	}
	pages.set('site/index.json', Buffer.from(`${JSON.stringify(index, null, 2)}\n`));
	return pages;
}

const digests = async (root: string, folder: string) =>
	Object.fromEntries(
		await Promise.all(
			(await filesBelow(root, folder)).map(async (path) => [path, sha256(await readFile(join(root, path)))]),
		),
	) as Record<string, string>;

export async function build(root: string) {
	const pages = await generate(root);
	for (const path of await filesBelow(root, 'site')) if (!pages.has(path)) await rm(join(root, path));
	await mkdir(join(root, 'site'), { recursive: true });
	for (const [path, bytes] of pages) await writeFile(join(root, path), bytes);
}

export async function seal(root: string, { toolchain }: { toolchain: string }) {
	const manifest: Manifest = {
		toolchain,
		sources: await digests(root, 'tool/src'),
		outputs: await digests(root, 'tool/bin'),
	};
	await writeFile(join(root, MANIFEST), `${JSON.stringify(manifest, null, 2)}\n`);
}

const readManifest = async (root: string): Promise<Manifest | null> => {
	try {
		const { toolchain, sources, outputs } = JSON.parse(await readFile(join(root, MANIFEST), 'utf8'));
		return typeof toolchain === 'string' && sources && outputs ? { toolchain, sources, outputs } : null;
	} catch {
		return null;
	}
};

async function checkArtifacts(root: string) {
	await access(root);
	const problems: Problem[] = [];
	const proofs: Record<string, 'rebuilt' | 'recorded'> = {};

	const pages = await generate(root);
	const committed = new Set(await filesBelow(root, 'site'));
	for (const [path, bytes] of pages) {
		if (!committed.has(path)) problems.push({ path, problem: 'missing' });
		else if (!bytes.equals(await readFile(join(root, path)))) problems.push({ path, problem: 'changed' });
		else proofs[path] = 'rebuilt';
	}
	for (const path of committed) if (!pages.has(path)) problems.push({ path, problem: 'unexpected' });

	const present = { sources: await digests(root, 'tool/src'), outputs: await digests(root, 'tool/bin') };
	const manifest = await readManifest(root);
	if (!manifest) {
		if (Object.keys({ ...present.sources, ...present.outputs }).length > 0)
			problems.push({ path: MANIFEST, problem: 'missing' });
		for (const path of Object.keys(present.outputs)) problems.push({ path, problem: 'unexpected' });
	} else {
		if (!/@sha256:[0-9a-f]{64}$/.test(manifest.toolchain)) problems.push({ path: MANIFEST, problem: 'unpinned' });
		for (const part of ['sources', 'outputs'] as const) {
			for (const [path, digest] of Object.entries(manifest[part])) {
				if (!(path in present[part])) problems.push({ path, problem: 'missing' });
				else if (present[part][path] !== digest) problems.push({ path, problem: 'changed' });
				else if (part === 'outputs') proofs[path] = 'recorded';
			}
			for (const path of Object.keys(present[part]))
				if (!(path in manifest[part])) problems.push({ path, problem: 'unexpected' });
		}
	}
	problems.sort((a, b) => byName(a.path, b.path));
	return { ok: problems.length === 0, problems, proofs };
}

export { checkArtifacts as check };
