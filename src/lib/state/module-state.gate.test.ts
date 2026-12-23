import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const LIB = join(process.cwd(), 'src', 'lib');

const MODULE_RUNE = /^(?:export )?(?:let|const) (\w+)[^=\n]*= \$state\b/gm;
const MODULE_INSTANCE = /^export const (\w+)[^=\n]*= new [A-Z]\w*\(/gm;

const BROWSER_ONLY_MODULE_STATE = [
	'components/desk/bot-config.state.svelte.ts optInScopes',
	'components/desk/conversation-storage.state.svelte.ts state',
	'components/desk/desk-context.state.svelte.ts dismissedIds',
	'components/desk/desk-context.state.svelte.ts focusedPanelId',
	'components/desk/desk-context.state.svelte.ts lastRequestAt',
	'components/desk/desk-context.state.svelte.ts pinnedIds',
	'components/desk/desk-context.state.svelte.ts registryVersion',
	'components/desk/io-log.state.svelte.ts entries',
	'components/desk/provider-preference.state.svelte.ts state',
	'state/account-shell.svelte.ts known',
	'state/chatbot-conversation.svelte.ts chatbotConversation',
	'state/layer-stack.svelte.ts layerStack',
	'state/visual-viewport.svelte.ts visualViewportWatcher',
];

const moduleState = (path: string, source: string) =>
	[...source.matchAll(MODULE_RUNE), ...source.matchAll(MODULE_INSTANCE)].map(([, name]) => `${path} ${name}`);

const runeModules = (readdirSync(LIB, { recursive: true }) as string[]).filter(
	(path) => path.endsWith('.svelte.ts') && !path.includes('.test.'),
);

describe('module-level reactive state', () => {
	it('exists only in the reviewed browser-only modules, because on the server one module serves every user', () => {
		expect(runeModules.length).toBeGreaterThan(20);
		expect(
			runeModules.flatMap((path) => moduleState(path, readFileSync(join(LIB, path), 'utf8'))).sort(),
			'put new state behind a create…() factory and Svelte context',
		).toEqual(BROWSER_ONLY_MODULE_STATE);
	});

	it.each([
		['export const cart = $state<Item[]>([]);', ['planted cart']],
		['let open = $state(false);', ['planted open']],
		['export const cart = new Cart();', ['planted cart']],
		['export function createCart() {\n\tlet items = $state([]);\n}', []],
		['class Cart {\n\titems = $state([]);\n}', []],
	])('reads %s as %j', (source, found) => {
		expect(moduleState('planted', source)).toEqual(found);
	});
});
