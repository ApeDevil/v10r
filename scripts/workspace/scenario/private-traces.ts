import { randomBytes } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const KINDS = ['project', 'document', 'paragraph', 'cell', 'table', 'record', 'offline', 'interrupted'] as const;
export type PrivateKind = (typeof KINDS)[number];

/** Words no other text contains, one for each kind of private content. */
export const privateWords = () =>
	Object.fromEntries(KINDS.map((kind) => [kind, `zq${kind}${randomBytes(6).toString('hex')}`])) as Record<
		PrivateKind,
		string
	>;

/** Which of the words these bytes contain, as UTF-8 or as the UTF-16 that Chromium uses for text of a page. */
export const wordsIn = (bytes: Buffer, words: Record<PrivateKind, string>): PrivateKind[] =>
	KINDS.filter((kind) =>
		// As bytes, because a search for a UTF-16 string looks at even positions only.
		(['utf8', 'utf16le'] as const).some((encoding) => bytes.includes(Buffer.from(words[kind], encoding))),
	);

export function filesBelow(folder: string): string[] {
	return readdirSync(folder, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile())
		.map((entry) => relative(folder, join(entry.parentPath, entry.name)))
		.sort();
}

/** Every file below a folder that contains one of the words. */
export const tracesBelow = (folder: string, words: Record<PrivateKind, string>): Record<string, PrivateKind[]> =>
	Object.fromEntries(
		filesBelow(folder).flatMap((path) => {
			const found = wordsIn(readFileSync(join(folder, path)), words);
			return found.length > 0 ? [[path, found]] : [];
		}),
	);

interface NetLog {
	constants: { logEventTypes: Record<string, number> };
	events: { type: number; params?: Record<string, unknown> }[];
}

/** What the browser itself sent, to any address: the log of its network code holds what no page can see. */
export function readNetLog(path: string, words: Record<PrivateKind, string>) {
	const text = readFileSync(path, 'utf8');
	let log: NetLog;
	try {
		log = JSON.parse(text);
	} catch {
		// A browser that was killed leaves the list open.
		log = JSON.parse(`${text.slice(0, text.lastIndexOf('\n{')).replace(/,\s*$/, '')}]}`);
	}
	const hosts = new Set<string>();
	const sent: Buffer[] = [];
	for (const { params } of log.events) {
		if (!params) continue;
		if (typeof params.url === 'string' && /^https?:/.test(params.url)) hosts.add(new URL(params.url).host);
		sent.push(Buffer.from(JSON.stringify(params)));
		if (typeof params.bytes === 'string') sent.push(Buffer.from(params.bytes, 'base64'));
	}
	return { events: log.events.length, hosts: [...hosts].sort(), found: wordsIn(Buffer.concat(sent), words) };
}
