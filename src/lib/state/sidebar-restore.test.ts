import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SIDEBAR_PIN, SIDEBAR_STORAGE_KEY } from './sidebar.svelte.ts';

const source = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');

/** The pre-hydration step in `app.html`, run as written against a stored choice and a window width. */
function restore(stored: string | null, width = 1366) {
	const step = source('src/app.html').match(/\t+let open;.*?attributeFilter: \['style'\] \}\);\n\t+\}/s)?.[0];
	if (!step) throw new Error('app.html: the sidebar restore step was not found');
	const dataset: Record<string, string> = {};
	const observed: { callback?: () => void; options?: unknown; disconnected: boolean } = { disconnected: false };
	class MutationObserver {
		constructor(callback: (records: unknown[], observer: MutationObserver) => void) {
			observed.callback = () => callback([], this);
		}
		observe(_target: unknown, options: unknown) {
			observed.options = options;
		}
		disconnect() {
			observed.disconnected = true;
		}
	}
	const localStorage = { getItem: (key: string) => (key === SIDEBAR_STORAGE_KEY ? stored : null) };
	const document = { documentElement: { dataset }, body: { offsetWidth: 0 } };
	const window = {
		matchMedia: (query: string) => ({ matches: width >= Number(query.match(/^\(min-width: (\d+)px\)$/)?.[1]) }),
	};
	new Function('localStorage', 'document', 'MutationObserver', 'window', step)(
		localStorage,
		document,
		MutationObserver,
		window,
	);
	return { dataset, observed };
}

describe('sidebar restore before hydration', () => {
	it('opens the sidebar for a first visitor whose window has room for it', () => {
		expect(restore(null, SIDEBAR_PIN.openFrom).dataset.sidebarRestore).toBe('');
		expect(restore(null, SIDEBAR_PIN.openFrom - 1).dataset).toEqual({});
		expect(restore('{not json').dataset.sidebarRestore).toBe('');
	});

	it('follows the choice the visitor made', () => {
		expect(restore(JSON.stringify({ open: false })).dataset).toEqual({});
		expect(restore(JSON.stringify({ open: true }), SIDEBAR_PIN.minWidth).dataset.sidebarRestore).toBe('');
	});

	it('lifts the marker once, at the first style the hydrated shell writes to the root', () => {
		const { dataset, observed } = restore(JSON.stringify({ open: true }));
		expect(observed.options).toEqual({ attributeFilter: ['style'] });
		observed.callback?.();
		expect(observed.disconnected).toBe(true);
		expect(dataset).toEqual({});
	});

	it('the rail and the page style the marker app.html writes, and the sidebar state writes the root style that lifts it', () => {
		expect(source('src/lib/components/shell/SidebarRail.svelte')).toContain(':root[data-sidebar-restore]');
		expect(source('src/lib/components/shell/AppShell.svelte')).toContain(':root[data-sidebar-restore]');
		expect(source('src/app.html')).toContain('dataset.sidebarRestore');
		expect(source('src/lib/state/sidebar.svelte.ts')).toMatch(
			/const el = document\.documentElement;\n.*\n\t+el\.style\.setProperty\(/,
		);
	});
});
