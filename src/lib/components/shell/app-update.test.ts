import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAppUpdate } from './app-update';
import { watchReloadReadiness } from './reload-readiness';

type Save = 'saved' | 'dirty' | 'pending' | 'failed';

/** One open document: an editor that may guard its work, and the update that wants to reload it. */
function openTab({ guarded = true } = {}) {
	const page = new EventTarget();
	const readiness = watchReloadReadiness(page);
	const nativePrompt = vi.fn();
	const field = { value: '', isConnected: true };
	let save: Save = 'saved';
	let answer = false;
	const asked = vi.fn(() => answer);
	const offer = vi.fn();
	const loads: string[] = [];
	const worker = { postMessage: vi.fn() };
	if (guarded)
		page.addEventListener('beforeunload', (event) => {
			if (save !== 'saved') event.preventDefault();
		});
	const update = createAppUpdate({
		readiness,
		waitingWorker: () => worker,
		load: (destination) => {
			if (!page.dispatchEvent(new Event('beforeunload', { cancelable: true }))) nativePrompt();
			loads.push(destination ?? 'same page');
		},
		offer,
		confirmLoss: asked,
	});
	return {
		update,
		readiness,
		field,
		asked,
		offer,
		loads,
		worker,
		nativePrompt,
		answers: (value: boolean) => {
			answer = value;
		},
		set: (value: Save) => {
			save = value;
		},
		type(value: string) {
			field.value = value;
			const event = new Event('input');
			Object.defineProperty(event, 'target', { value: field });
			page.dispatchEvent(event);
		},
	};
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('reload readiness', () => {
	it('is ready on a page nobody typed into', () => {
		expect(openTab().readiness.read()).toBe('ready');
	});

	it.each<Save>(['dirty', 'pending', 'failed'])('is unsaved while an editor holds %s work, focused or not', (save) => {
		const tab = openTab();
		tab.set(save);
		expect(tab.readiness.read()).toBe('unsaved');
	});

	it('is unknown for typed text no editor answers for, until the field is emptied or gone', () => {
		const tab = openTab({ guarded: false });
		tab.type('ten minutes of work');
		expect(tab.readiness.read()).toBe('unknown');
		tab.type('');
		expect(tab.readiness.read()).toBe('ready');
		tab.type('again');
		tab.field.isConnected = false;
		expect(tab.readiness.read()).toBe('ready');
	});
});

describe('a new worker takes over', () => {
	it('reloads the clean tab and leaves the tab with unsaved work alone', () => {
		const clean = openTab();
		const editing = openTab();
		editing.set('dirty');
		for (const tab of [clean, editing]) tab.update.workerTookOver();
		expect(clean.loads).toEqual(['same page']);
		expect(editing.loads).toEqual([]);
		expect(editing.offer).toHaveBeenCalledOnce();
	});

	it('leaves a tab alone when nobody can say whether its text is saved', () => {
		const tab = openTab({ guarded: false });
		tab.type('unguarded');
		tab.update.workerTookOver();
		expect(tab.loads).toEqual([]);
		expect(tab.offer).toHaveBeenCalledOnce();
	});

	it('reloads once however often the browser reports it', () => {
		const tab = openTab();
		tab.update.workerTookOver();
		tab.update.workerTookOver();
		expect(tab.loads).toHaveLength(1);
	});
});

describe('the user updates', () => {
	it('at once when nothing is unsaved', () => {
		const tab = openTab();
		tab.update.accept();
		expect(tab.worker.postMessage).toHaveBeenCalledWith('SKIP_WAITING');
		vi.runAllTimers();
		expect(tab.asked).not.toHaveBeenCalled();
		expect(tab.loads).toEqual(['same page']);
	});

	it('after saving: declining keeps the page and the offer, and the saved page reloads without a question', () => {
		const tab = openTab();
		tab.set('failed');
		tab.update.accept();
		vi.runAllTimers();
		expect(tab.loads).toEqual([]);
		expect(tab.worker.postMessage).not.toHaveBeenCalled();
		expect(tab.offer).toHaveBeenCalledOnce();

		tab.set('saved');
		tab.update.accept();
		vi.runAllTimers();
		expect(tab.asked).toHaveBeenCalledOnce();
		expect(tab.loads).toEqual(['same page']);
	});

	it('after agreeing to lose the work, without a second question from the browser', () => {
		const tab = openTab();
		tab.set('failed');
		tab.answers(true);
		tab.update.accept();
		vi.runAllTimers();
		expect(tab.asked).toHaveBeenCalledOnce();
		expect(tab.nativePrompt).not.toHaveBeenCalled();
		expect(tab.loads).toEqual(['same page']);
	});

	it('not when work appears between the click and the takeover', () => {
		const tab = openTab();
		tab.update.accept();
		tab.set('dirty');
		vi.runAllTimers();
		expect(tab.loads).toEqual([]);
		expect(tab.offer).toHaveBeenCalledOnce();
	});
});

describe('a navigation the user starts', () => {
	it('carries the update when the page is ready', () => {
		const tab = openTab();
		expect(tab.update.rideNavigation('/next')).toBe(true);
		vi.runAllTimers();
		expect(tab.loads).toEqual(['/next']);
	});

	it('stays an ordinary navigation while work is unsaved, so the editor’s own guard decides', () => {
		const tab = openTab();
		tab.set('dirty');
		expect(tab.update.rideNavigation('/next')).toBe(false);
		vi.runAllTimers();
		expect(tab.loads).toEqual([]);
		expect(tab.worker.postMessage).not.toHaveBeenCalled();
	});
});
