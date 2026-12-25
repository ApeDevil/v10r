import type { FamilyCeiling, WalkLimits } from './walk.ts';

const PUBLIC = '/[[locale=locale]]/(public)';
const PRODUCT_BROWSER = `${PUBLIC}/showcases/3d/product-browser`;

export const LANGUAGES = ['/', '/de', '/ru'] as const;
export const POSTS = { normal: 40, large: 400 } as const;

export const limitsFor = (posts: number, explainerStates = false): WalkLimits => ({
	maxAddresses: 40_000,
	maxAddressesPerFile: 5,
	maxFunctionRuns: 1_000 + 8 * posts + (explainerStates ? EXPLAINER_STATES.functionRuns : 0),
	maxDepth: 8,
});

/** What a run leaves out unless it is told `--explainer-states`: its walk takes minutes, not seconds. */
export const EXPLAINER_STATES = {
	client: 'browser',
	addresses: /^(?:\/(?:de|ru))?\/showcases\/3d\/product-browser\/glyphs\?/,
	functionRuns: 2_982,
	reason: 'the glyph explainer links every mode and step of every specimen, 2,982 renders in all',
} as const;

export const CEILINGS: Readonly<Record<string, FamilyCeiling>> = {
	[`${PUBLIC}/blog/[slug]?`]: { fixed: 3, perPost: 3, reason: 'a post in each language, and one seeded post' },
	[`${PUBLIC}/blog/tag/[tag]?`]: { fixed: 12, reason: 'the seeded tags' },
	[`${PUBLIC}/blog/domain/[domain]?`]: { fixed: 6, reason: 'the seeded domains' },
	'/[[locale=locale]]/auth/login?returnTo': {
		fixed: 22,
		perPost: 3,
		reason: 'account and admin pages send a visitor here; the comments of a post link here with its address',
	},
	[`${PRODUCT_BROWSER}/[...class]?`]: { fixed: 60, reason: '20 product classes' },
	[`${PRODUCT_BROWSER}/[...class]?explain`]: { fixed: 240, reason: 'a class links the explainers it is part of' },
	[`${PRODUCT_BROWSER}/glyphs?explain`]: { fixed: 57, reason: '19 explainers, answered by a redirect' },
	[`${PRODUCT_BROWSER}/glyphs?explain&paused`]: { fixed: 39, reason: 'states of an explainer' },
	[`${PRODUCT_BROWSER}/glyphs?explain&mode&paused`]: { fixed: 234, reason: 'states of an explainer' },
	[`${PRODUCT_BROWSER}/glyphs?explain&paused&step`]: { fixed: 312, reason: 'states of an explainer' },
	[`${PRODUCT_BROWSER}/glyphs?explain&mode&paused&step`]: { fixed: 2_340, reason: 'states of an explainer' },
	[`${PUBLIC}/workflows/[slug]/[download]?`]: { fixed: 12, reason: 'a starter archive for each workflow' },
	[`${PUBLIC}/showcases/3d/[model]?`]: { fixed: 2, reason: 'the registry prints the route itself' },
	'/[[locale=locale]]/pair/[code]?': { fixed: 2, reason: 'the registry prints the route itself' },
};
