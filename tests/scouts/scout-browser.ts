/** The only tools a scout has: a browser on the local world, for the role named on the command line. */
import { existsSync } from 'node:fs';
import { type CallToolResult, McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { type Browser, chromium } from '@playwright/test';
import { z } from 'zod';
import { SCOUT_REPORT } from './report.ts';
import { currentRun, featureNamed, hasLogbook, keepLogbook, openWorld, roleNamed } from './run-folder.ts';
import { KEYS, PRESSABLE, Scout, STEPS_ALLOWED } from './scout.ts';

const PREINSTALLED = '/opt/pw-browsers/chromium';

const run = currentRun();
const feature = featureNamed(run.feature);
const role = roleNamed(feature, process.argv[2]);
let browser: Browser | null = null;
let scout: Scout | null = null;

const said = (text: string): CallToolResult => ({ content: [{ type: 'text', text }] });

async function begin(): Promise<string> {
	if (hasLogbook(run, role.name)) throw new Error('You have begun already');
	const world = openWorld();
	const resident = await role.arrive(world, run.ground);
	await world.database.$client.end();
	browser = await chromium.launch({
		executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || (existsSync(PREINSTALLED) ? PREINSTALLED : undefined),
	});
	scout = await Scout.enter(browser, { role, resident, page: feature.page(run.ground) });
	keepLogbook(run, scout.logbook);
	return [
		`${resident ? `Your name here is ${resident.name}.` : 'You have no name here.'} What you want: ${role.goal}`,
		`Your limits: ${role.limits}`,
		`You have ${STEPS_ALLOWED} steps. Your screen:`,
		scout.firstScreen,
	].join('\n');
}

async function doing(act: (scout: Scout) => Promise<string>): Promise<CallToolResult> {
	if (!scout) return said('Call `begin` first.');
	const answer = await act(scout);
	keepLogbook(run, scout.logbook);
	return said(answer);
}

/** What needs a mouse or a finger; a scout with a keyboard alone does not even see these tools. */
function registerPointer(server: McpServer): void {
	server.registerTool(
		'press',
		{
			description: 'Click or tap a control by the kind and exact name the screen shows',
			inputSchema: z.object({
				kind: z.enum(PRESSABLE),
				name: z.string(),
				which: z.number().int().min(1).optional().describe('Only when several have this name, from 1 at the top'),
			}),
		},
		({ kind, name, which }) => doing((one) => one.press({ role: kind, name, which })),
	);
	server.registerTool(
		'write',
		{
			description: 'Go to a text field by its exact name and type into it',
			inputSchema: z.object({
				field: z.string(),
				words: z.string(),
				replace: z.boolean().optional().describe('Instead of what the field holds, not after it'),
			}),
		},
		({ field, words, replace }) => doing((one) => one.write(field, words, replace)),
	);
}

function createServer(): McpServer {
	const server = new McpServer({ name: 'scout-browser', version: '1.0.0' });
	server.registerTool(
		'begin',
		{ description: 'Who you are, what you want, and your first screen', inputSchema: z.object({}) },
		async () => said(await begin()),
	);
	if (role.equipment !== 'phone-keyboard') registerPointer(server);
	server.registerTool(
		'type',
		{ description: 'Type where the focus is', inputSchema: z.object({ words: z.string() }) },
		({ words }) => doing((one) => one.type(words)),
	);
	server.registerTool(
		'keys',
		{
			description: 'Press a key, and hear what the focus went to',
			inputSchema: z.object({ key: z.enum(KEYS), times: z.number().int().min(1).max(30).default(1) }),
		},
		({ key, times }) => doing((one) => one.keys(key, times)),
	);
	server.registerTool(
		'go',
		{
			description: 'Go to an address of this site such as "/docs", or "back"',
			inputSchema: z.object({ address: z.string() }),
		},
		({ address }) => doing((one) => one.go(address)),
	);
	server.registerTool(
		'look',
		{
			description: 'Read the screen again, or another part of a long one',
			inputSchema: z.object({ part: z.number().int().min(1).optional() }),
		},
		({ part }) => doing((one) => one.look(part)),
	);
	server.registerTool(
		'report',
		{ description: 'Answer the questions every role gets. Ends your visit', inputSchema: SCOUT_REPORT },
		(report) =>
			doing(async (one) => {
				await one.leave(report);
				return 'Thank you. Answer "Reported" now.';
			}),
	);
	return server;
}

serveStdio(createServer);
process.stdin.on('end', async () => {
	await browser?.close();
	process.exit(0);
});
