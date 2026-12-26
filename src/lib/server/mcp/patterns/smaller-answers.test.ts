import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PATTERNS, REGISTRY } from '#lib/server/patterns/index.ts';
import { EVIDENCE_DECISION_TEXT, INVARIANT_STATUS_TEXT } from '#patterns/evidence/evidence-text.ts';
import { verificationOf } from '#patterns/schema.ts';
import { scorePatterns } from '#patterns/search.ts';
import { EXCERPT_ALLOWLIST } from './excerpts';
import { publicPatternRegistry } from './tools';

type Answer = { content: { text: string }[]; isError?: boolean };
const answer = (tool: string, args: Record<string, unknown>) =>
	(publicPatternRegistry.dispatch(tool, args) as Answer).content[0].text;
const sectionOf = (card: string, heading: string) =>
	card.split('\n\n## ').find((part) => part.startsWith(heading)) ?? '';

const QUERY = 'cache stampede protection';

describe('a smaller card keeps what an adopter relies on', () => {
	it('names every check, what it covers and its result', () => {
		const checked = PATTERNS.filter((pattern) => pattern.evidence.length > 0);
		expect(checked.length).toBeGreaterThan(50);
		for (const pattern of checked) {
			const lines = sectionOf(answer('get_pattern', { id: pattern.id }), 'Evidence').split('\n');
			for (const entry of pattern.evidence) {
				const decision = verificationOf(REGISTRY, pattern.id)?.evidence.find(
					(item) => item.evidence === `${pattern.id}/${entry.id}`,
				)?.decision;
				const check = `${entry.kind} \`${entry.path}\``;
				const stated = lines
					.filter(
						(line) => decision === 'stale' || line.startsWith(`- ${decision && EVIDENCE_DECISION_TEXT[decision]}`),
					)
					.flatMap((line) => line.split('; '))
					.filter((part) => part.includes(check))
					.join('; ');
				expect(stated, `${pattern.id}/${entry.id}`).toContain(check);
				for (const covered of entry.covers) expect(stated, `${pattern.id}/${entry.id}`).toContain(covered.invariant);
			}
		}
	});

	it('states prerequisites, contraindications, sources and every invariant with its status', () => {
		for (const pattern of PATTERNS) {
			const card = answer('get_pattern', { id: pattern.id });
			for (const text of [
				...[...pattern.builds_on, ...pattern.composes].map((entry) => entry.id),
				...pattern.avoid_when,
				...[...pattern.docs, ...pattern.code].map((ref) => ref.path),
			])
				expect(card, pattern.id).toContain(text);
			for (const invariant of pattern.invariants) {
				const status = verificationOf(REGISTRY, pattern.id)?.invariants.find(
					(entry) => entry.invariant === `${pattern.id}#${invariant.key}`,
				)?.status;
				expect(card, `${pattern.id} ${invariant.key}`).toContain(
					`\`${invariant.key}\` [${status ? INVARIANT_STATUS_TEXT[status] : 'unassessed'}] ${invariant.text}`,
				);
			}
		}
	});
});

describe('a search describes what matches and names the rest', () => {
	it('gives weak matches beside a better one an id and a title, no description', () => {
		const hits = scorePatterns(QUERY, REGISTRY.patterns).slice(0, 5);
		const weak = hits.filter((hit) => hit.strength === 'weak');
		expect(hits[0].strength).toBe('strong');
		expect(weak.length).toBeGreaterThan(0);
		for (const detail of ['ids', 'compact', 'summary']) {
			const text = answer('search_patterns', { query: QUERY, detail });
			for (const { pattern } of hits) expect(text, detail).toContain(`\`${pattern.id}\``);
			for (const { pattern } of weak) {
				expect(text, detail).toContain(pattern.title);
				expect(text, detail).not.toContain(pattern.summary);
			}
		}
	});

	it('still describes weak matches when nothing better exists', () => {
		const text = answer('search_patterns', { query: 'warehouse inventory barcode' });
		expect(text).toContain('No strong match');
		expect(text).toContain('avoid when');
	});
});

describe('a trace follows the owners', () => {
	it('names a related record without its card when an owner is traced', () => {
		const text = answer('trace_capability', { capability: 'job scheduling' });
		const [, owner, ...related] = text.split('\n\n## ');
		expect(owner).toContain('**Owns it:**');
		expect(owner).toContain('**Invariants:**');
		expect(related.length).toBeGreaterThan(0);
		for (const section of related.filter((part) => part.includes('does not own it'))) {
			expect(section).toContain('get_pattern for its card');
			expect(section).not.toContain('**Code:**');
		}
	});
});

describe('an excerpt is the file itself under its attribution', () => {
	it('repeats the lines it names, unchanged', () => {
		const paths = [...EXCERPT_ALLOWLIST];
		expect(paths.length).toBeGreaterThan(50);
		for (const path of paths) {
			const [header, ...body] = answer('get_file_excerpt', { path, start_line: 3, line_count: 20 }).split('\n');
			const range = /^# (.+) \(lines (\d+)-(\d+) of (\d+)\)$/.exec(header);
			if (!range) {
				expect(header, path).toContain('beyond EOF');
				continue;
			}
			const lines = readFileSync(path, 'utf8').split('\n');
			expect(range[1]).toBe(path);
			expect(Number(range[4])).toBe(lines.length);
			const shown = lines.slice(Number(range[2]) - 1, Number(range[3]));
			expect(body.slice(0, shown.length), path).toEqual(shown);
		}
	});

	it('bounds a long window and says where to continue, so following it reads every line', () => {
		const path = 'docs/blueprint/ai/surfaces.md';
		const file = readFileSync(path, 'utf8');
		const lines = file.split('\n');
		const read: string[] = [];
		let windows = 0;
		for (let from: number | undefined = 1; from !== undefined; windows += 1) {
			const text = answer('get_file_excerpt', { path, start_line: from, line_count: 250 });
			expect(text.length).toBeLessThan(10_000);
			const to = Number(/^# .+ \(lines \d+-(\d+) of \d+\)/.exec(text)?.[1]);
			read.push(...text.split('\n').slice(1, to - from + 2));
			const next = /start_line (\d+)/.exec(text.slice(text.lastIndexOf('\n… ')))?.[1];
			expect(next === undefined).toBe(to === lines.length);
			from = next === undefined ? undefined : Number(next);
		}
		expect(windows).toBeGreaterThan(1);
		expect(read.join('\n')).toBe(file);
	});

	it('reads a named section past the window bound in one answer', () => {
		const text = answer('get_file_excerpt', {
			path: 'docs/blueprint/ai/desk-integration.md',
			section: 'Decision Record',
		});
		expect(text.length).toBeGreaterThan(8_500);
		expect(text).not.toContain('section continues');
	});
});
