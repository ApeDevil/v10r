import { describe, expect, it } from 'vitest';
import type { PatternRecord, Registry } from './registry';
import {
	anchorFor,
	clipAtWord,
	docsUrlFor,
	frontmatterDescription,
	patternPageSourceUrl,
	README_MARKER_END,
	README_MARKER_START,
	type RenderOpts,
	renderPatternPage,
	renderPatternReference,
	renderPatternsHub,
	renderReadmeIndex,
} from './render';

function makePattern(overrides: Partial<PatternRecord>): PatternRecord {
	return {
		id: 'test-pattern',
		kind: 'pattern',
		tier: 'light',
		title: 'Test pattern',
		category: 'alpha',
		summary: 'A test pattern.',
		when_to_use: 'When testing.',
		avoid_when: [],
		alternatives: [],
		needs: [],
		capabilities: [],
		keywords: ['test'],
		builds_on: [],
		composes: [],
		specializes: null,
		references: [],
		docs: [{ path: 'docs/blueprint/alpha/thing.md' }],
		code: [],
		evidence: [],
		invariants: [],
		emulation_notes: [],
		risk: 'low — test only',
		...overrides,
	};
}

const DEEP = makePattern({
	id: 'alpha-deep',
	tier: 'deep',
	title: 'Deep pattern',
	capabilities: ['deep things'],
	avoid_when: ['the list is short', 'nobody reads it'],
	alternatives: [{ approach: 'A plain loop', prefer_when: 'n stays under a hundred' }],
	needs: ['relational-db'],
	invariants: [{ key: 'never-break', text: 'never break' }],
	emulation_notes: ['copy carefully'],
	code: [{ path: 'src/lib/server/alpha', kind: 'dir' }],
	evidence: [
		{
			id: 'alpha-test',
			kind: 'unit-test',
			path: 'src/lib/server/alpha/alpha.test.ts',
			covers: [{ invariant: 'never-break' }],
			environments: ['node'],
		},
		{ id: 'showcase-alpha', kind: 'showcase', path: '/showcases/alpha', covers: [], environments: ['browser'] },
	],
});

const LIGHT = makePattern({
	id: 'alpha-light',
	title: 'Light pattern',
	builds_on: [{ id: 'alpha-deep', why: 'the light row runs on the deep mechanism' }],
	evidence: [
		{
			id: 'showcase-admin-alpha',
			kind: 'showcase',
			path: '/admin/alpha',
			covers: [],
			environments: ['browser'],
			appRoute: true,
			note: 'POST',
		},
	],
});

/** A generated projection, as the loaders attach it: the deep record proven, the others not. */
const verified = (
	maturity: 'proven' | 'implemented',
	invariants: { invariant: string; status: 'verified' }[] = [],
) => ({
	maturity,
	reason: 'fixture',
	invariants: invariants.map((entry) => ({ ...entry, inherited: false, by: ['alpha-deep/alpha-test'] })),
	health: [],
	evidence: [],
});

const REGISTRY: Registry = {
	format: 6,
	verification: {
		format: 3,
		note: 'fixture',
		registry: 'fixture',
		summary: {
			maturity: { planned: 0, implemented: 2, demonstrated: 0, proven: 1 },
			health: {},
			invariants: { verified: 1, partial: 0, unverified: 0, failing: 0 },
		},
		records: {
			'alpha-deep': verified('proven', [{ invariant: 'alpha-deep#never-break', status: 'verified' }]),
			'alpha-light': verified('implemented'),
			'beta-solo': verified('implemented'),
		},
	},
	assumptions: [],
	groups: [
		{ id: 'g-one', title: 'Group One' },
		{ id: 'g-two', title: 'Group Two' },
	],
	categories: [
		{ id: 'alpha', title: 'Architecture & Request Pipeline', group: 'g-one' },
		{ id: 'beta', title: 'Internationalization (i18n)', group: 'g-two' },
		{ id: 'empty-cat', title: 'Empty', group: 'g-two' },
	],
	patterns: [DEEP, LIGHT, makePattern({ id: 'beta-solo', title: 'Beta solo', category: 'beta' })],
};

const ALL_PUBLISHED: RenderOpts = { isPublishedDoc: () => true };
const NONE_PUBLISHED: RenderOpts = { isPublishedDoc: () => false };

describe('anchorFor', () => {
	// Pinned to GitHub's live anchor output for today's section titles — the TOC
	// links break silently if this drifts.
	it('reproduces GitHub heading anchors', () => {
		expect(anchorFor('Architecture & Request Pipeline')).toBe('architecture--request-pipeline');
		expect(anchorFor('Internationalization (i18n)')).toBe('internationalization-i18n');
		expect(anchorFor('Content, Blog & Desk')).toBe('content-blog--desk');
		expect(anchorFor('3D')).toBe('3d');
	});
});

describe('docsUrlFor', () => {
	it('keeps blueprint paths nested', () => {
		expect(docsUrlFor('docs/blueprint/ai/layered-rag.md', true)).toBe('/docs/blueprint/ai/layered-rag');
	});
	it('flattens stack, foundation, and pattern-library to slugified basenames', () => {
		expect(docsUrlFor('docs/stack/data/postgres.md', true)).toBe('/docs/stack/postgres');
		expect(docsUrlFor('docs/foundation/style.md', true)).toBe('/docs/foundation/style');
		expect(docsUrlFor('docs/pattern-library/job-scheduling.md', true)).toBe('/docs/pattern-library/job-scheduling');
	});
	it('maps repo-root entry points to their rendered ROOT_DOCS page', () => {
		expect(docsUrlFor('docs/system-abstraction.md', true)).toBe('/docs/system-abstraction');
	});
	it('returns null for unpublished or non-docs paths', () => {
		expect(docsUrlFor('docs/blueprint/blog.md', false)).toBeNull();
		expect(docsUrlFor('README.md', true)).toBeNull();
		expect(docsUrlFor('docs/guides/thing.md', true)).toBeNull();
	});
});

describe('frontmatterDescription', () => {
	it('collapses whitespace and passes short text through', () => {
		expect(frontmatterDescription('A  test\n pattern.')).toBe('A test pattern.');
	});
	it('word-truncates long text to at most 160 chars with an ellipsis', () => {
		const long = 'word '.repeat(60);
		const out = frontmatterDescription(long);
		expect(out.length).toBeLessThanOrEqual(160);
		expect(out.endsWith('…')).toBe(true);
	});
});

describe('renderReadmeIndex', () => {
	const region = renderReadmeIndex(REGISTRY);

	it('is wrapped in the exact marker comments', () => {
		expect(region.startsWith(README_MARKER_START)).toBe(true);
		expect(region.endsWith(README_MARKER_END)).toBe(true);
	});
	it('renders the grouped TOC with anchor links', () => {
		expect(region).toContain('- **Group One:** [Architecture & Request Pipeline](#architecture--request-pipeline)');
		expect(region).toContain('- **Group Two:** [Internationalization (i18n)](#internationalization-i18n)');
	});
	it('bolds deep rows and links every pattern to its page', () => {
		expect(region).toContain('[**Deep pattern**](docs/pattern-library/alpha-deep.md)');
		expect(region).toContain('[Light pattern](docs/pattern-library/alpha-light.md)');
	});
	it('renders showcase, approute, and empty cells with the README conventions', () => {
		expect(region).toContain('`/showcases/alpha`');
		expect(region).toContain('— (`POST /admin/alpha`)');
		expect(region).toMatch(
			/\| \[Beta solo\]\(docs\/pattern-library\/beta-solo\.md\) _\(implemented\)_ \| .* \| — \| — \|/,
		);
	});
	it('badges only non-proven rows so the proven majority stays quiet', () => {
		expect(region).toContain('[**Deep pattern**](docs/pattern-library/alpha-deep.md)<br>');
		expect(region).not.toContain('[**Deep pattern**](docs/pattern-library/alpha-deep.md) _(');
		expect(region).toContain('[Beta solo](docs/pattern-library/beta-solo.md) _(implemented)_');
	});
	it('ends deep rows with their headline contraindication only', () => {
		expect(region).toContain('alpha-deep.md)<br>_Avoid when:_ the list is short |');
		expect(region).not.toContain('nobody reads it');
	});
	it('omits categories with no patterns', () => {
		expect(region).not.toContain('### Empty');
	});
});

describe('renderPatternPage', () => {
	it('emits quoted frontmatter and the deep sections', () => {
		const page = renderPatternPage(DEEP, REGISTRY, ALL_PUBLISHED);
		expect(page).toContain('title: "Deep pattern"');
		expect(page).toContain('description: "A test pattern."');
		expect(page).toContain('category: "Architecture & Request Pipeline"');
		expect(page).toContain('## Invariants');
		expect(page).toContain('- `never-break` [verified] never break');
		expect(page).toContain('## Emulation notes');
		expect(page).toContain('- `src/lib/server/alpha/`');
	});
	it('renders the fitness block before the docs', () => {
		const page = renderPatternPage(DEEP, REGISTRY, ALL_PUBLISHED);
		expect(page).toContain('**Needs:** required relational-db');
		expect(page).toContain('## Avoid when\n\n- the list is short\n- nobody reads it');
		expect(page).toContain('- **A plain loop** — prefer when n stays under a hundred');
		expect(page.indexOf('## Avoid when')).toBeLessThan(page.indexOf('## Docs'));
	});
	it('labels light pages as index cards and omits deep sections', () => {
		const page = renderPatternPage(LIGHT, REGISTRY, ALL_PUBLISHED);
		expect(page).toContain('_Index card —');
		expect(page).not.toContain('## Invariants');
		expect(page).not.toContain('## Emulation notes');
		expect(page).not.toContain('## Avoid when');
	});
	it('explains what proven means only on a page that carries the grade', () => {
		const meaning = 'proven = every declared invariant';
		expect(renderPatternPage(DEEP, REGISTRY, ALL_PUBLISHED)).toContain(meaning);
		const withCheck = { ...LIGHT, evidence: DEEP.evidence.map((entry) => ({ ...entry, covers: [] })) };
		const unverified = renderPatternPage(withCheck, REGISTRY, ALL_PUBLISHED);
		expect(unverified).toContain('_What each check covers and its current result (generated ledger)._');
		expect(unverified).not.toContain(meaning);
	});
	it('renders the derived maturity with its coverage on the metadata line, and invariant statuses', () => {
		const proven = renderPatternPage(DEEP, REGISTRY, ALL_PUBLISHED);
		expect(proven).toContain('**Maturity (derived):** proven · 1/1 invariants verified ·');
		expect(proven).toContain('- `never-break` [verified] never break');
		const implemented = renderPatternPage(makePattern({ id: 'beta-solo', category: 'beta' }), REGISTRY, ALL_PUBLISHED);
		expect(implemented).toContain('**Maturity (derived):** implemented ·');
	});
	it('links published docs and code-spans unpublished ones', () => {
		const linked = renderPatternPage(LIGHT, REGISTRY, ALL_PUBLISHED);
		expect(linked).toContain('[docs/blueprint/alpha/thing.md](/docs/blueprint/alpha/thing)');
		const unlinked = renderPatternPage(LIGHT, REGISTRY, NONE_PUBLISHED);
		expect(unlinked).toContain('- `docs/blueprint/alpha/thing.md`');
		expect(unlinked).not.toContain('](/docs/blueprint/alpha/thing)');
	});
	it('appends GitHub and GitLab source links to docs, code, and tests refs', () => {
		const page = renderPatternPage(DEEP, REGISTRY, ALL_PUBLISHED);
		expect(page).toContain(
			'- [docs/blueprint/alpha/thing.md](/docs/blueprint/alpha/thing) ' +
				'([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/alpha/thing.md) · ' +
				'[GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/alpha/thing.md))',
		);
		expect(page).toContain(
			'- `src/lib/server/alpha/` ' +
				'([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/alpha) · ' +
				'[GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/alpha))',
		);
		expect(page).toMatch(/- unit-test `src\/lib\/server\/alpha\/alpha\.test\.ts` — .* covers never-break /);
		expect(page).toContain(
			'([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/alpha/alpha.test.ts) · ' +
				'[GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/alpha/alpha.test.ts))',
		);
	});
	it('links a live address as it is and a parameterized route not at all', () => {
		const live = renderPatternPage(
			makePattern({
				id: 'live',
				docs: [{ path: 'https://www.v10r.dev/api/alpha' }],
				evidence: [
					{ id: 'route', kind: 'showcase', path: '/alpha/[id]', covers: [], environments: ['browser'], appRoute: true },
				],
			}),
			REGISTRY,
			NONE_PUBLISHED,
		);
		expect(live).toContain('([live](https://www.v10r.dev/api/alpha))');
		expect(live).not.toContain('main/https:');
		expect(live).toContain('- `/alpha/[id]` (app route, outside the showcase catalog)');
	});
	it('drops #fragments from host links but keeps them in the shown label', () => {
		const fragmented = makePattern({
			id: 'frag',
			docs: [{ path: 'docs/blueprint/alpha/thing.md#section' }],
		});
		const page = renderPatternPage(fragmented, REGISTRY, ALL_PUBLISHED);
		expect(page).toContain('[docs/blueprint/alpha/thing.md#section](/docs/blueprint/alpha/thing)');
		expect(page).toContain('[GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/alpha/thing.md)');
		expect(page).not.toContain('blob/main/docs/blueprint/alpha/thing.md#section');
	});
	it('code-spans dir docs refs without consulting the publish predicate', () => {
		const withDirDoc = makePattern({
			id: 'dir-doc',
			docs: [{ path: 'docs/stack/notifications', kind: 'dir' }],
		});
		const throwing: RenderOpts = {
			isPublishedDoc: () => {
				throw new Error('dir refs must not be publish-checked');
			},
		};
		const page = renderPatternPage(withDirDoc, REGISTRY, throwing);
		expect(page).toContain('- `docs/stack/notifications/`');
	});
	it('links builds_on to sibling pattern pages by title, with its rationale', () => {
		const page = renderPatternPage(LIGHT, REGISTRY, ALL_PUBLISHED);
		expect(page).toContain(
			'[Deep pattern](/docs/pattern-library/alpha-deep) — the light row runs on the deep mechanism',
		);
	});
	it('shows the derived inverse on the foundation’s page', () => {
		const page = renderPatternPage(DEEP, REGISTRY, ALL_PUBLISHED);
		expect(page).toContain('**Built on by**');
		expect(page).toContain('[Light pattern](/docs/pattern-library/alpha-light)');
	});
	it('uses the category title, not the id', () => {
		const page = renderPatternPage(DEEP, REGISTRY, ALL_PUBLISHED);
		expect(page).toContain('**Category:** Architecture & Request Pipeline · **Tier:** deep');
	});
});

describe('renderPatternsHub', () => {
	const hub = renderPatternsHub(REGISTRY);

	it('lists every pattern under its category with bold deep entries', () => {
		expect(hub).toContain('### Architecture & Request Pipeline');
		expect(hub).toContain('- [**Deep pattern**](./alpha-deep.md)');
		expect(hub).toContain('- [Light pattern](./alpha-light.md)');
	});
	it('states the tier split in the intro', () => {
		expect(hub).toContain('3 patterns (1 deep cards / 2 index rows)');
	});
	it('points at the in-app section, not a markdown catalog file', () => {
		expect(hub).toContain('`/docs/pattern-library`');
		expect(hub).not.toContain('pattern-library.md');
	});
});

describe('clipAtWord', () => {
	it('keeps short text, collapses whitespace, and cuts long text at a word with an ellipsis', () => {
		expect(clipAtWord('short  text', 20)).toBe('short text');
		const clipped = clipAtWord('one two three four five six seven eight nine ten', 20);
		expect(clipped.length).toBeLessThanOrEqual(20);
		expect(clipped).toBe('one two three four…');
	});

	it('is frontmatterDescription at 160', () => {
		const long = 'word '.repeat(60);
		expect(frontmatterDescription(long)).toBe(clipAtWord(long, 160));
	});
});

describe('renderPatternReference', () => {
	const reference = renderPatternReference(DEEP, REGISTRY, '> note', (id) => `${id}.md`);
	const page = renderPatternPage(DEEP, REGISTRY, ALL_PUBLISHED);

	it('carries the same sections as the docs page, without docs frontmatter', () => {
		expect(reference.startsWith('# Deep pattern\n\n> note\n')).toBe(true);
		const headings = (text: string) => text.split('\n').filter((line) => line.startsWith('## '));
		expect(headings(reference)).toEqual(headings(page));
		expect(reference).not.toContain('title: ');
	});

	it('links docs and proof portably, and dependencies through the given href', () => {
		expect(reference).not.toMatch(/\]\(\/docs\//);
		expect(reference).toContain('[`/showcases/alpha`](https://www.v10r.dev/showcases/alpha)');
		const light = renderPatternReference(LIGHT, REGISTRY, '> note', (id) => `${id}.md`);
		expect(light).toContain('- [Deep pattern](alpha-deep.md)');
		expect(light).toContain('`/admin/alpha` (app route, outside the showcase catalog) — POST');
	});
});

describe('patternPageSourceUrl', () => {
	it('points at the generated page on GitHub', () => {
		expect(patternPageSourceUrl('alpha-deep')).toBe(
			'https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/alpha-deep.md',
		);
	});
});
