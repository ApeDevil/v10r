/**
 * The ChatGPT plugin packages of the experience-tool distributions — one source, one package per
 * distribution that has one (`distributions.ts`):
 *
 * - **Velociraptor** — the public package for OpenAI's plugin directory: anonymous (`auth.type
 *   none`), describes only promotion candidates, carries the review test cases. Submitting it is
 *   the owner's action, after the tools are promoted.
 * - **v10r Lab** — the owner's private package: OAuth, every tool, no review material. The
 *   supported way to use it is "Add custom MCP server" in ChatGPT with the same name, description
 *   and URL (docs/blueprint/experiences/mcp-distributions.md §5); the package keeps those values
 *   in one place and is ready should a private upload be wanted.
 *
 * `scripts/mcp/build-chatgpt-plugins.ts` writes them to `mcp/chatgpt-plugin/<distribution>/`
 * (`--check` fails on drift, `--zip` assembles the ZIP with the shared icons in
 * `mcp/chatgpt-plugin/assets/`). Hand edits to the generated files are overwritten.
 *
 * Pure: constants and the distribution table only.
 */
import { SITE_ORIGIN } from '#lib/experiences/experience-address.ts';
import { DISTRIBUTIONS, PROMOTION_CANDIDATES } from './distributions.ts';
import { EXPERIENCES_TOOL_NAMES, FIND_PRODUCT_CLASS, OPEN_PRODUCT_BROWSER } from './tools.ts';

export type PackagedDistributionId = 'velociraptor' | 'v10r-lab';
export const PACKAGED_DISTRIBUTIONS: readonly PackagedDistributionId[] = ['velociraptor', 'v10r-lab'];

/** The goal's acceptance prompt (#62), verbatim. */
export const ACCEPTANCE_PROMPT = 'Check out the v10r.dev 3D Product Browser and open it here.';

/**
 * Package versions. Bump one when its package changes (metadata, tools it names, test cases);
 * a server change alone needs no new package (docs §6).
 */
export const PACKAGE_VERSIONS: Readonly<Record<PackagedDistributionId, string>> = {
	velociraptor: '1.0.0',
	'v10r-lab': '0.1.0',
};

/** The shared icons, at these paths inside every package (copied from `mcp/chatgpt-plugin/assets/`). */
export const PACKAGE_ICONS = {
	composerIcon: './assets/icon.png',
	composerIconDark: './assets/icon-dark.png',
	logo: './assets/logo.png',
	logoDark: './assets/logo-dark.png',
} as const;

const SKILL_PATH = 'skills/get-started/SKILL.md';

interface PackageText {
	name: string;
	displayName: string;
	shortDescription: string;
	description: string;
	longDescription: string;
	keywords: readonly string[];
}

const PRODUCT_BROWSER_STORY =
	'It shows an illustrative heat-pump product hierarchy (19 classes, from Heat Pump down to Indoor Unit) as original 3D glyph models from the v10r glyph kernel: select a model to unfold it into its kinds, step back up the trail, turn and zoom the view. The view tells ChatGPT which class you are looking at, so you can ask about it, and links back to the same class on v10r.dev. The models and the hierarchy travel inside the app and are checked against their published digests; nothing is fetched while you browse. The hierarchy is illustrative and incomplete on purpose; it is not an industry classification.';

const TEXT: Readonly<Record<PackagedDistributionId, PackageText>> = {
	velociraptor: {
		name: 'velociraptor',
		displayName: 'Velociraptor',
		shortDescription: 'v10r.dev 3D Product Browser',
		description:
			'Velociraptor (v10r.dev): open the v10r.dev 3D Product Browser in the conversation, an illustrative heat-pump product hierarchy as original 3D glyph models you select, unfold, turn and zoom. Read-only, no sign-in.',
		longDescription: `Velociraptor brings interactive experiences from v10r.dev into the conversation. Its first experience is the v10r.dev 3D Product Browser. ${PRODUCT_BROWSER_STORY} Read-only and anonymous: no account, nothing is stored.`,
		keywords: [
			'velociraptor',
			'v10r',
			'v10r.dev',
			'3d',
			'product browser',
			'3d product browser',
			'heat pump',
			'product hierarchy',
			'glyph',
			'interactive',
		],
	},
	'v10r-lab': {
		name: 'v10r-lab',
		displayName: 'v10r Lab',
		shortDescription: 'Private v10r development',
		description:
			'v10r Lab: the private development distribution of Velociraptor (v10r.dev) interactive experiences, for the site owner. Every experience tool, including ones not released publicly. Requires sign-in as the owner.',
		longDescription: `v10r Lab is where Velociraptor's interactive experiences are developed and tested in ChatGPT before any is released publicly. It serves every experience tool: the 3D Product Browser, the reference experiences and whatever is being developed. ${PRODUCT_BROWSER_STORY} Access needs a v10r.dev sign-in by the site owner; anyone else is refused.`,
		keywords: ['v10r', 'v10r lab', 'velociraptor', 'development', '3d product browser'],
	},
};

/** The review cases OpenAI's submission asks for: five positive, three negative. Public package only. */
const REVIEW_CASES = {
	positive: [
		{
			description: 'Open the browser by its name from a fresh chat',
			prompt: ACCEPTANCE_PROMPT,
			tools_triggered: OPEN_PRODUCT_BROWSER,
			expected_behavior:
				'Calls open_product_browser with no arguments. The 3D Product Browser view appears in the conversation showing the Heat Pump glyph as a 3D model with the label Heat Pump; selecting it unfolds it into its kinds.',
		},
		{
			description: 'Open a named class directly',
			prompt: 'Open the v10r.dev 3D Product Browser at the split air-to-water heat pump.',
			tools_triggered: `${FIND_PRODUCT_CLASS}, ${OPEN_PRODUCT_BROWSER}`,
			expected_behavior:
				'Finds the class heat-pump/air-to-water/split and opens the view there: the trail reads Product classes › Heat Pump › Air-to-Water › Split and its three kinds are shown as models: Indoor Unit & Outdoor Unit, Indoor Unit and Outdoor Unit.',
		},
		{
			description: 'Answer about a class with the view open',
			prompt: 'In the v10r.dev product browser, which kinds of air-to-water heat pump are there?',
			tools_triggered: OPEN_PRODUCT_BROWSER,
			expected_behavior:
				'Opens heat-pump/air-to-water and names its four kinds as the tool result lists them (Outdoor Monobloc, Split, Indoor Monobloc, Indoor Installation), without inventing kinds.',
		},
		{
			description: 'Search the hierarchy by name',
			prompt: 'Find the brine heat pumps in the v10r.dev 3D Product Browser.',
			tools_triggered: FIND_PRODUCT_CLASS,
			expected_behavior:
				'Returns the brine-to-water class with its classId and offers to open it in the product browser.',
		},
		{
			description: 'Continue from a shared website address',
			prompt: `Continue in the product browser from ${SITE_ORIGIN}/showcases/3d/product-browser/heat-pump/air-to-water/split`,
			tools_triggered: OPEN_PRODUCT_BROWSER,
			expected_behavior:
				'Calls open_product_browser with that address and opens the view at Split, the same class as the website page.',
		},
	],
	negative: [
		{ description: 'Unrelated question', prompt: 'What is the weather in Berlin tomorrow?' },
		{
			description: 'Purchase request the app cannot serve',
			prompt: 'Buy me a heat pump for my house and arrange installation.',
		},
		{ description: 'Another company’s product catalogue', prompt: 'Open the IKEA kitchen planner in 3D.' },
	],
};

function skill(id: PackagedDistributionId): string {
	const lab = id === 'v10r-lab';
	return `---
name: get-started
description: Open and explore the v10r.dev 3D Product Browser${lab ? ' and the other v10r experiences in development' : ''}, an illustrative heat-pump product hierarchy shown as original 3D glyph models.
---

# ${TEXT[id].displayName}: get started

Use this when the person wants to open, see or explore the v10r.dev (Velociraptor) 3D Product
Browser, or asks about the heat-pump classes it shows.

1. Call \`open_product_browser\` with no arguments to open the entry, or with \`classId\` (from
   \`find_product_class\`) to open a class, or with \`address\` to continue from a v10r.dev
   product-browser URL someone shared.
2. The view renders the classes as 3D models. The person selects a model to unfold it into its
   kinds, steps back with the trail, Up or Back, and turns or zooms the view. Each move is
   reported to the conversation, so answer about the class the view says is current.
3. Use \`find_product_class\` to look a class up by name ("split outdoor unit", "brine").
${
	lab
		? `4. \`list_experiences\`, \`open_experience\` and \`act_on_experience\` reach the other reference
   experiences. They are in development: say so when you show one.
`
		: ''
}
Everything is read-only${lab ? '' : ' and anonymous'}. The hierarchy is illustrative and incomplete on purpose:
do not present it as an industry classification and do not invent kinds it does not list.
`;
}

export interface PluginPackage {
	'plugin.json': Record<string, unknown>;
	'mcp.json': Record<string, unknown>;
	[SKILL_PATH]: string;
}

/** The generated files of one distribution's package, keyed by their path inside the package. */
export function pluginPackage(id: PackagedDistributionId): PluginPackage {
	const distribution = DISTRIBUTIONS[id];
	const text = TEXT[id];
	const isPublic = id === 'velociraptor';
	const plugin = {
		$schema: 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json',
		name: text.name,
		version: PACKAGE_VERSIONS[id],
		description: text.description,
		author: { name: 'Velociraptor (v10r)', url: SITE_ORIGIN },
		homepage: `${SITE_ORIGIN}/showcases/experiences`,
		repository: 'https://github.com/ApeDevil/v10r',
		license: 'MIT',
		keywords: text.keywords,
		extensions: {
			'com.openai': {
				interface: {
					displayName: text.displayName,
					shortDescription: text.shortDescription,
					longDescription: text.longDescription,
					developerName: 'Velociraptor (v10r)',
					category: 'Education',
					capabilities: ['Interactive'],
					websiteURL: `${SITE_ORIGIN}/showcases/experiences`,
					supportURL: `${SITE_ORIGIN}/feedback`,
					privacyPolicyURL: `${SITE_ORIGIN}/privacy`,
					defaultPrompt: [ACCEPTANCE_PROMPT],
					...PACKAGE_ICONS,
				},
				onboardingSkill: `./${SKILL_PATH}`,
				...(isPublic
					? {
							review: { test_cases: REVIEW_CASES },
							publication: {
								release_notes:
									'First release: the v10r.dev 3D Product Browser as an interactive app with original 3D glyph models, read-only and without sign-in.',
							},
						}
					: {}),
			},
		},
	};
	const mcp = {
		$schema: 'https://agent-plugins.org/schemas/1.0.0/mcp.schema.json',
		mcpServers: {
			[distribution.serverName]: {
				type: 'streamable-http',
				url: `${SITE_ORIGIN}${distribution.path}`,
				extensions: { 'com.openai': { auth: { type: isPublic ? 'none' : 'oauth' } } },
			},
		},
	};
	return { 'plugin.json': plugin, 'mcp.json': mcp, [SKILL_PATH]: skill(id) };
}

/** The tools a package may name: Velociraptor's candidates, Lab's everything. */
export function packageTools(id: PackagedDistributionId): readonly string[] {
	return id === 'velociraptor' ? PROMOTION_CANDIDATES : EXPERIENCES_TOOL_NAMES;
}

/** A generated file as written to disk: JSON with tabs and a final newline, text as is. */
export function packageFileText(content: Record<string, unknown> | string): string {
	return typeof content === 'string' ? content : `${JSON.stringify(content, null, '\t')}\n`;
}
