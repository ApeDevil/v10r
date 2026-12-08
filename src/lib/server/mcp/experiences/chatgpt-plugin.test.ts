/**
 * The ChatGPT plugin package of the experiences MCP (`mcp/chatgpt-plugin/`, C3D-04, issue #62):
 * the limits OpenAI's plugin submission states (checked 2026-12-08, developers.openai.com/plugins,
 * deploy/submission) and agreement with the server it describes. A package that names a tool the
 * server does not have, another endpoint, or a class the browser does not know fails here, not in
 * review.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { SITE_ORIGIN } from '#lib/experiences/experience-address.ts';
import { PRODUCT_BROWSER_EXPERIENCE } from '#lib/experiences/product-browser-experience.ts';
import { EXPERIENCES_MCP_PATH } from './server-card.ts';
import { EXPERIENCES_TOOL_NAMES, experiencesRegistry } from './tools.ts';

const DIR = join(process.cwd(), 'mcp/chatgpt-plugin');
const json = (file: string) => JSON.parse(readFileSync(join(DIR, file), 'utf8'));
const plugin = json('plugin.json');
const openai = plugin.extensions['com.openai'];
const ui = openai.interface;
const servers = Object.values(json('mcp.json').mcpServers) as {
	type: string;
	url: string;
	extensions: { 'com.openai': { auth: { type: string } } };
}[];

describe('ChatGPT plugin package', () => {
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

	it('connects exactly one public server, the experiences MCP, without authentication', () => {
		expect(servers).toHaveLength(1);
		expect(servers[0].type).toBe('streamable-http');
		expect(servers[0].url).toBe(`${SITE_ORIGIN}${EXPERIENCES_MCP_PATH}`);
		expect(servers[0].extensions['com.openai'].auth.type).toBe('none');
		// "none" is only honest because every tool declares noauth and reads public content.
		expect(experiencesRegistry(SITE_ORIGIN).securitySchemes).toEqual([{ type: 'noauth' }]);
	});

	it('has five positive and three negative review cases that name real tools and classes', () => {
		const { positive, negative } = openai.review.test_cases;
		expect(positive).toHaveLength(5);
		expect(negative).toHaveLength(3);
		for (const testCase of positive) {
			// A string, tool names separated by commas (the submission field reference).
			expect(typeof testCase.tools_triggered).toBe('string');
			for (const tool of testCase.tools_triggered.split(',')) expect(EXPERIENCES_TOOL_NAMES).toContain(tool.trim());
			const named = `${testCase.prompt} ${testCase.expected_behavior}`.match(/heat-pump[a-z/-]*/g) ?? [];
			for (const classId of named)
				expect(PRODUCT_BROWSER_EXPERIENCE.parseState({ classId }), classId).toEqual({ classId });
		}
		// The acceptance prompt of the goal, verbatim.
		expect(positive[0].prompt).toBe('Check out the v10r.dev 3D Product Browser and open it here.');
		expect(ui.defaultPrompt).toContain(positive[0].prompt);
	});

	it('ships square icons of at least 48 px and the onboarding skill', async () => {
		for (const icon of [ui.composerIcon, ui.composerIconDark, ui.logo, ui.logoDark]) {
			const meta = await sharp(join(DIR, icon)).metadata();
			expect(meta.width, icon).toBe(meta.height);
			expect(meta.width ?? 0, icon).toBeGreaterThanOrEqual(48);
		}
		const skill = readFileSync(join(DIR, openai.onboardingSkill), 'utf8');
		expect(skill).toMatch(/^---\nname: get-started\ndescription: .+\n---\n/);
	});
});
