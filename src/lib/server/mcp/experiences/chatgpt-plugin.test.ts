/**
 * The ChatGPT plugin packages (`mcp/chatgpt-plugin/<distribution>/`, generated from
 * `plugin-packages.ts`; #62): the limits OpenAI's plugin submission states (checked 2026-12-08,
 * developers.openai.com/plugins, deploy/submission) and agreement with the distribution each one
 * describes. A package that names a tool its server does not serve, another endpoint, the wrong
 * auth, or a class the browser does not know fails here, not in review. That the committed files
 * equal the source is `bun run mcp:plugin:check` (in `validate`).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

// biome-ignore lint/suspicious/noExplicitAny: a parsed manifest, read field by field below
type Json = any;

import { SITE_ORIGIN } from '#lib/experiences/experience-address.ts';
import { PRODUCT_BROWSER_EXPERIENCE } from '#lib/experiences/product-browser-experience.ts';
import { DISTRIBUTIONS, distributionRegistry, PROMOTION_CANDIDATES } from './distributions.ts';
import {
	ACCEPTANCE_PROMPT,
	PACKAGE_ICONS,
	PACKAGED_DISTRIBUTIONS,
	packageFileText,
	packageTools,
	pluginPackage,
} from './plugin-packages.ts';

const DIR = join(process.cwd(), 'mcp/chatgpt-plugin');

type Server = { type: string; url: string; extensions: { 'com.openai': { auth: { type: string } } } };

for (const id of PACKAGED_DISTRIBUTIONS) {
	const files = pluginPackage(id);
	const plugin = files['plugin.json'] as Record<string, Json>;
	const openai = plugin.extensions['com.openai'];
	const ui = openai.interface;
	const servers = Object.values((files['mcp.json'] as { mcpServers: Record<string, Server> }).mcpServers);

	describe(`ChatGPT plugin package: ${id}`, () => {
		it('stays inside the stated field limits', () => {
			expect(ui.displayName.length).toBeLessThanOrEqual(30);
			expect(ui.shortDescription.length).toBeLessThanOrEqual(30);
			expect(ui.longDescription.length).toBeLessThanOrEqual(4000);
			expect(plugin.keywords.length).toBeLessThanOrEqual(25);
			for (const url of [ui.privacyPolicyURL, ui.supportURL, ui.websiteURL]) {
				expect(url.startsWith(`${SITE_ORIGIN}/`)).toBe(true);
				expect(url.length).toBeLessThanOrEqual(1024);
			}
			expect(plugin.version).toMatch(/^\d+\.\d+\.\d+$/);
		});

		it('does not append MCP or Plugin to the name', () => {
			expect(ui.displayName).not.toMatch(/\b(MCP|Plugin)\b/i);
		});

		it('connects exactly its own distribution, with the auth that distribution enforces', () => {
			const distribution = DISTRIBUTIONS[id];
			expect(servers).toHaveLength(1);
			expect(servers[0].type).toBe('streamable-http');
			expect(servers[0].url).toBe(`${SITE_ORIGIN}${distribution.path}`);
			expect(servers[0].extensions['com.openai'].auth.type).toBe(
				distribution.access === 'anonymous' ? 'none' : 'oauth',
			);
			// "none" is only honest where every tool declares noauth and reads public content.
			const schemes = distributionRegistry(id, SITE_ORIGIN).securitySchemes ?? [];
			expect(schemes.some((scheme) => scheme.type === 'noauth')).toBe(distribution.access === 'anonymous');
		});

		it('ships square icons of at least 48 px and the onboarding skill', async () => {
			for (const key of Object.keys(PACKAGE_ICONS) as (keyof typeof PACKAGE_ICONS)[]) {
				expect(ui[key]).toBe(PACKAGE_ICONS[key]);
				const meta = await sharp(join(DIR, PACKAGE_ICONS[key])).metadata();
				expect(meta.width, key).toBe(meta.height);
				expect(meta.width ?? 0, key).toBeGreaterThanOrEqual(48);
			}
			const skill = files['skills/get-started/SKILL.md'];
			expect(openai.onboardingSkill).toBe('./skills/get-started/SKILL.md');
			expect(skill).toMatch(/^---\nname: get-started\ndescription: .+\n---\n/);
			for (const tool of skill.match(/`([a-z_]+)`/g) ?? []) {
				const name = tool.slice(1, -1);
				if (name.includes('_')) expect(packageTools(id), name).toContain(name);
			}
		});

		it('is committed exactly as generated (skill text)', () => {
			const committed = readFileSync(join(DIR, id, 'skills/get-started/SKILL.md'), 'utf8');
			expect(committed).toBe(packageFileText(files['skills/get-started/SKILL.md']));
		});
	});
}

describe('Velociraptor package review material', () => {
	const plugin = pluginPackage('velociraptor')['plugin.json'] as Record<string, Json>;
	const openai = plugin.extensions['com.openai'];

	it('has five positive and three negative review cases that name promotion candidates and real classes', () => {
		const { positive, negative } = openai.review.test_cases;
		expect(positive).toHaveLength(5);
		expect(negative).toHaveLength(3);
		for (const testCase of positive) {
			// A string, tool names separated by commas (the submission field reference).
			expect(typeof testCase.tools_triggered).toBe('string');
			for (const tool of testCase.tools_triggered.split(',')) expect(PROMOTION_CANDIDATES).toContain(tool.trim());
			const named = `${testCase.prompt} ${testCase.expected_behavior}`.match(/heat-pump[a-z/-]*/g) ?? [];
			for (const classId of named)
				expect(PRODUCT_BROWSER_EXPERIENCE.parseState({ classId }), classId).toEqual({ classId });
		}
		// The acceptance prompt of the goal, verbatim.
		expect(positive[0].prompt).toBe(ACCEPTANCE_PROMPT);
		expect(openai.interface.defaultPrompt).toContain(ACCEPTANCE_PROMPT);
	});

	it('names v10r.dev, Velociraptor and the 3D Product Browser for discovery', () => {
		const text = `${plugin.description} ${openai.interface.displayName} ${openai.interface.shortDescription}`;
		for (const term of ['v10r.dev', 'Velociraptor', '3D Product Browser']) expect(text).toContain(term);
	});

	it('the Lab package carries no review material', () => {
		const lab = pluginPackage('v10r-lab')['plugin.json'] as Record<string, Json>;
		expect(lab.extensions['com.openai'].review).toBeUndefined();
		expect(lab.extensions['com.openai'].publication).toBeUndefined();
	});
});
