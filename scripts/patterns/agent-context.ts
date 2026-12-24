import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const SEARCHED = /^((src|mcp|scripts|docs|messages|pattern-library)\/.+|[\w.]+)\.(ts|js|svelte|css|md|json)$/;
const GENERATED =
	/^(docs\/pattern-library\/|src\/lib\/paraglide\/|pattern-library\/(evidence|bench|review|reconciliation)\/|pattern-library\/registry\.json)|excerpts?\.(json|generated)|\.bundle\.|(^|\/)dist\//;
const TEST = /\.(test|spec)\.ts$/;
const LARGEST_SEARCHED_BYTES = 200_000;
const HISTORY_COMMITS = 400;
const BULK_COMMIT_FILES = 60;
const PASSAGE_LINES = 4;
const NAMED_ONLY_FILES = 15;

const STOPWORDS = new Set(
	`a an the and or but if so to of in on at by for from with without into over under up down out off is are was were be been being it its this that these those there here we us our you your they their he she i me my as not no do does did done can could should would will shall may might must have has had than then when while where which who what how why all any each every some more most less least only just also too very please want need make makes made get gets let lets keep keeps change changes changed add adds added update updates instead now currently still same new old one two use uses used using them such like about after before because both per say says thing things way`.split(
		/\s+/,
	),
);

export interface ContextOptions {
	files: number;
	bytes: number;
}

export const DEFAULT_CONTEXT: ContextOptions = { files: 12, bytes: 8_000 };

interface SourceFile {
	path: string;
	lines: string[];
	counts: Map<string, number>;
	length: number;
}

interface RankedFile {
	path: string;
	score: number;
	because: string;
	lines: string[];
}

function kindOf(path: string): 'code' | 'doc' | 'test' {
	if (path.endsWith('.md')) return 'doc';
	return TEST.test(path) ? 'test' : 'code';
}

function stem(word: string): string {
	return word.length > 4 ? word.replace(/(ings?|ies|ied|es|ed|s)$/, '') : word;
}

export function wordsOf(text: string): string[] {
	return text
		.replace(/([a-z0-9])([A-Z])/g, '$1 $2')
		.toLowerCase()
		.split(/[^\p{L}\p{N}]+/u)
		.filter((word) => word.length > 1 && !STOPWORDS.has(word))
		.map(stem);
}

export function phrasesOf(request: string): string[] {
	const quoted = [...request.matchAll(/["“”'‘’`]([^"“”'‘’`\n]{3,80})["“”'‘’`]/g)].map((match) => match[1].trim());
	const symbols = request.match(/\b[a-z]+[A-Z]\w+\b|\b[A-Z][A-Z0-9]*_[A-Z0-9_]+\b/g) ?? [];
	return [...new Set([...quoted, ...symbols])];
}

function readSources(root: string): SourceFile[] {
	const tracked = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8', maxBuffer: 64_000_000 }).split('\n');
	const sources: SourceFile[] = [];
	for (const path of tracked) {
		if (!SEARCHED.test(path) || GENERATED.test(path) || !existsSync(join(root, path))) continue;
		const text = readFileSync(join(root, path), 'utf8');
		if (text.length > LARGEST_SEARCHED_BYTES && !path.startsWith('messages/')) continue;
		const counts = new Map<string, number>();
		const words = wordsOf(text);
		for (const word of words) counts.set(word, (counts.get(word) ?? 0) + 1);
		sources.push({ path, lines: text.split('\n'), counts, length: words.length });
	}
	return sources;
}

function changedTogether(root: string): Map<string, Map<string, number>> {
	const log = execFileSync('git', ['log', `-${HISTORY_COMMITS}`, '--name-only', '--format=%x00'], {
		cwd: root,
		encoding: 'utf8',
		maxBuffer: 64_000_000,
	});
	const together = new Map<string, Map<string, number>>();
	for (const commit of log.split('\0')) {
		const paths = commit.split('\n').filter((path) => SEARCHED.test(path) && !GENERATED.test(path));
		if (paths.length < 2 || paths.length > BULK_COMMIT_FILES) continue;
		for (const path of paths) {
			const partners = together.get(path) ?? new Map<string, number>();
			for (const other of paths) if (other !== path) partners.set(other, (partners.get(other) ?? 0) + 1);
			together.set(path, partners);
		}
	}
	return together;
}

function messageKeysFor(sources: SourceFile[], request: string, phrases: string[]): Map<string, number> {
	const english = sources.find((source) => source.path === 'messages/en.json');
	const keys = new Map<string, number>();
	if (!english) return keys;
	const asked = new Set(wordsOf(request));
	for (const line of english.lines) {
		const entry = /^\s*"([\w.]+)":\s*"(.*)",?$/.exec(line);
		if (!entry) continue;
		const quoted = phrases.some((phrase) => entry[2].toLowerCase().includes(phrase.toLowerCase()));
		const words = new Set(wordsOf(entry[2]));
		const shared = [...words].filter((word) => asked.has(word)).length;
		const score = quoted ? 3 : shared >= 3 ? shared / Math.max(words.size, 6) : 0;
		if (score > 0.4) keys.set(entry[1], score);
	}
	return new Map([...keys].sort((a, b) => b[1] - a[1]).slice(0, 8));
}

function densestPassage(source: SourceFile, weight: Map<string, number>): number {
	const perLine = source.lines.map((line) => new Set(wordsOf(line).filter((word) => weight.has(word))));
	let densest = 0;
	for (let start = 0; start < perLine.length; start++) {
		if (perLine[start].size === 0) continue;
		const passage = new Set(perLine.slice(start, start + PASSAGE_LINES).flatMap((words) => [...words]));
		let total = 0;
		for (const word of passage) total += weight.get(word) ?? 0;
		densest = Math.max(densest, total);
	}
	return densest;
}

function exportedNames(source: SourceFile): string[] {
	return source.lines.flatMap((line) => {
		const found = /^export (?:async )?(?:const|function|class|type|interface) (\w{5,})/.exec(line);
		return found ? [found[1]] : [];
	});
}

export function rankFiles(root: string, request: string, limit: number): { shown: RankedFile[]; named: string[] } {
	const sources = readSources(root);
	const asked = [...new Set(wordsOf(request))];
	const phrases = phrasesOf(request);
	const averageLength = sources.reduce((sum, source) => sum + source.length, 0) / sources.length;
	const weight = new Map(
		asked.map((word) => {
			const holders = sources.filter((source) => source.counts.has(word)).length;
			return [word, Math.log(1 + (sources.length - holders + 0.5) / (holders + 0.5)) ** 2.5];
		}),
	);
	const messageKeys = messageKeysFor(sources, request, phrases);
	const scored = new Map<string, RankedFile & { source: SourceFile }>();
	for (const source of sources) {
		if (source.path.startsWith('messages/')) continue;
		const inPath = new Set(wordsOf(source.path));
		let score = 0;
		for (const word of asked) {
			const count = source.counts.get(word) ?? 0;
			const saturation = (count * 2.2) / (count + 1.2 * (0.25 + (0.75 * source.length) / averageLength));
			score += (weight.get(word) ?? 0) * (saturation + (inPath.has(word) ? 1.5 : 0));
		}
		if (score > 0) score += 1.5 * densestPassage(source, weight);
		const text = source.lines.join('\n');
		for (const phrase of phrases) if (text.includes(phrase)) score += 15;
		for (const [key, strength] of messageKeys) if (text.includes(key)) score += 12 * strength;
		if (score > 0)
			scored.set(source.path, {
				path: source.path,
				score,
				because: 'matches the request',
				lines: source.lines,
				source,
			});
	}
	const ranked = [...scored.values()].sort((a, b) => b.score - a.score);
	const leaders = ranked.filter((file) => kindOf(file.path) === 'code').slice(0, 3);
	const together = changedTogether(root);
	for (const leader of leaders) {
		const names = exportedNames(leader.source);
		for (const file of ranked) {
			if (file === leader) continue;
			const text = file.lines.join('\n');
			const named = names.find((name) => new RegExp(`\\b${name}\\b`).test(text));
			const base = leader.path.split('/').at(-1) ?? '';
			const beside = TEST.test(file.path) && file.path.startsWith(leader.path.replace(/\.\w+$/, '.'));
			const partners = together.get(leader.path)?.get(file.path) ?? 0;
			const lift =
				(named ? 0.25 : 0) + (text.includes(base) ? 0.15 : 0) + (beside ? 0.4 : 0) + Math.min(partners, 4) * 0.06;
			if (lift === 0) continue;
			file.score += lift * leader.score;
			if (beside) file.because = `test of ${leader.path}`;
			else if (named) file.because = `uses ${named}`;
			else if (partners > 1) file.because = `changed together with ${leader.path} ${partners} times`;
		}
	}
	for (const guide of ranked.filter((file) => kindOf(file.path) === 'doc').slice(0, 3)) {
		const cited = new Set(guide.lines.join('\n').match(/\b(?:src|scripts|mcp)\/[\w./()[\]=-]+\.\w+/g) ?? []);
		for (const path of cited) {
			const file = scored.get(path);
			if (!file) continue;
			file.score += 0.3 * guide.score;
			if (file.because === 'matches the request') file.because = `cited by ${guide.path}`;
		}
	}
	ranked.sort((a, b) => b.score - a.score);
	const shareOf = (kind: string, slots: number) => ranked.filter((file) => kindOf(file.path) === kind).slice(0, slots);
	const chosen: RankedFile[] = [
		...shareOf('code', Math.ceil(limit * 0.6)),
		...shareOf('doc', Math.ceil(limit * 0.2)),
		...shareOf('test', Math.floor(limit * 0.2)),
	];
	if (messageKeys.size > 0) {
		const strongest = [...messageKeys.values()][0];
		const keys = [...messageKeys].filter(([, strength]) => strength >= strongest * 0.7).map(([key]) => key);
		for (const source of sources.filter((candidate) => candidate.path.startsWith('messages/'))) {
			const lines = source.lines.map((line) => (keys.some((key) => line.includes(`"${key}"`)) ? line : ''));
			chosen.push({ path: source.path, score: 0, because: 'holds the matching text', lines });
		}
	}
	const shownPaths = new Set(chosen.map((file) => file.path));
	const named = ranked.filter((file) => !shownPaths.has(file.path)).slice(0, NAMED_ONLY_FILES);
	return { shown: chosen, named: named.map((file) => file.path) };
}

function excerptOf(file: RankedFile, request: string, limit: number): string {
	const asked = new Set(wordsOf(request));
	const phrases = phrasesOf(request);
	const heat = file.lines.map((line) => {
		const hits = new Set(wordsOf(line).filter((word) => asked.has(word))).size;
		return hits + (phrases.some((phrase) => line.includes(phrase)) ? 4 : 0);
	});
	const shown = new Set<number>();
	let used = 0;
	for (const [index, hits] of [...heat.entries()].sort((a, b) => b[1] - a[1])) {
		if (hits === 0 || used >= limit) break;
		for (let line = Math.max(0, index - 2); line <= Math.min(file.lines.length - 1, index + 3); line++) {
			if (shown.has(line)) continue;
			shown.add(line);
			used += Math.min(file.lines[line].length, 200) + 6;
		}
	}
	return [...shown]
		.sort((a, b) => a - b)
		.filter((line) => file.lines[line].trim())
		.map((line) => `${line + 1}\t${file.lines[line].slice(0, 200)}`)
		.join('\n');
}

export function contextFor(root: string, request: string, options: ContextOptions = DEFAULT_CONTEXT): string {
	const { shown: files, named } = rankFiles(root, request, options.files);
	const share = options.bytes / Math.max(files.length, 1);
	const excerpts = files.map((file, position) => {
		const bytes = position < 4 ? share * 1.8 : share * 0.6;
		return `### ${file.path} (${file.lines.length} lines; ${file.because})\n${excerptOf(file, request, bytes)}`;
	});
	return [...excerpts, `### Weaker matches, not excerpted\n${named.join('\n')}`].join('\n\n');
}

if (import.meta.main) {
	const request = process.argv.slice(2).join(' ').trim();
	if (!request) {
		console.error('usage: bun scripts/patterns/agent-context.ts "<the change you were asked for>"');
		process.exit(1);
	}
	console.log(contextFor(process.cwd(), request));
}
