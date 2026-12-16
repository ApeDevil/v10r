import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SIDEBAR_STORAGE_KEY } from './sidebar.svelte.ts';

const source = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');

/** The pre-hydration restore step in `app.html`, run as written against a stored layout. */
function restore(stored: string | null) {
	const step = source('src/app.html').match(/\t+try \{\n\t+if \(JSON\.parse\(localStorage.*?\n\t+\} catch \{\}/s)?.[0];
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
	new Function('localStorage', 'document', 'MutationObserver', step)(localStorage, document, MutationObserver);
	return { dataset, observed };
}

describe('sidebar restore before hydration', () => {
	it('marks the page only when the stored layout opens the sidebar', () => {
		expect(restore(JSON.stringify({ expanded: true, pinned: true })).dataset.sidebarRestore).toBe('');
		expect(restore(JSON.stringify({ expanded: true, pinned: false })).dataset.sidebarRestore).toBe('');
		expect(restore(JSON.stringify({ expanded: false, pinned: false })).dataset).toEqual({});
		expect(restore(null).dataset).toEqual({});
		expect(restore('{not json').dataset).toEqual({});
	});

	it('lifts the marker once, at the first style the hydrated shell writes to the root', () => {
		const { dataset, observed } = restore(JSON.stringify({ expanded: true, pinned: true }));
		expect(observed.options).toEqual({ attributeFilter: ['style'] });
		observed.callback?.();
		expect(observed.disconnected).toBe(true);
		expect(dataset).toEqual({});
	});

	it('the rail styles the marker app.html writes, and the sidebar state writes the root style that lifts it', () => {
		expect(source('src/lib/components/shell/SidebarRail.svelte')).toContain(':root[data-sidebar-restore]');
		expect(source('src/app.html')).toContain('dataset.sidebarRestore');
		expect(source('src/lib/state/sidebar.svelte.ts')).toMatch(
			/const el = document\.documentElement;\n.*\n\t+el\.style\.setProperty\(/,
		);
	});
});
