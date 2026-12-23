import { describe, expect, it } from 'vitest';
import type { SupplyEvent, SupplyEvidence, SupplyUnitRef } from '#lib/desk/supply-log.ts';
import en from './supply-inspector-words.en.json';
import { inspectorPhrases } from './supply-inspector-words.ts';
import { checkSupplyLog } from './supply-log-checks.ts';
import { pictureFrames, type SupplyFrame } from './supply-picture.ts';
import { recordedFixture, recordedSteps } from './supply-recording.ts';

const SHELL: SupplyUnitRef = { kind: 'shell', id: 'shell', parent: null };
const CATALOG: SupplyUnitRef = { kind: 'catalog', id: 'catalog', parent: 'shell' };
const NOTES_TYPE: SupplyUnitRef = { kind: 'panel', id: 'panel:document', parent: 'catalog' };
const NOTES: SupplyUnitRef = { kind: 'panel', id: 'panel:document:document', parent: 'panel:document' };
const TOOL_TYPE: SupplyUnitRef = { kind: 'tool', id: 'tool:summary', parent: 'panel:document' };
const TOOL: SupplyUnitRef = { kind: 'tool', id: 'tool:summary:document', parent: NOTES.id };
const code = (name: string): SupplyUnitRef => ({ kind: 'code', id: `code:${name}`, parent: null });
const EDIT: SupplyUnitRef = { kind: 'data', id: 'data:document-edit', parent: null };

class Recorder {
	events: SupplyEvent[] = [];
	private seq = 0;
	private session = '';

	load(session: string) {
		this.session = session;
		this.seq = 0;
		return this;
	}

	emit(
		type: SupplyEvent['type'],
		unit: SupplyUnitRef,
		detail: Record<string, unknown> = {},
		evidence: SupplyEvidence = 'observed',
	) {
		this.seq += 1;
		this.events.push({
			v: 1,
			seq: this.seq,
			at: this.seq,
			session: this.session,
			unit,
			type,
			evidence,
			source: 'test',
			detail,
		});
		return this;
	}

	settle(unit: SupplyUnitRef, detail: Record<string, unknown>, evidence: SupplyEvidence = 'observed') {
		this.emit('code-started', unit, { module: unit.id });
		return this.emit('code-settled', unit, { module: unit.id, outcome: 'ok', ...detail }, evidence);
	}

	edit(store: 'memory' | 'local-storage', edit: 'saved' | 'restored' | 'cleared') {
		this.emit('data-started', EDIT, { resource: EDIT.id });
		return this.emit('data-settled', EDIT, {
			resource: EDIT.id,
			outcome: 'ok',
			bytes: null,
			cache: store === 'memory' ? 'memory' : 'unknown',
			revalidated: null,
			store,
			edit,
		});
	}

	startup(html: Record<string, unknown>, shell: Record<string, unknown>) {
		this.settle(code('page-html'), html).emit('acquired', SHELL, { dependency: 'code:page-html', refs: 1 });
		this.settle(code('shell'), shell).emit('acquired', SHELL, { dependency: 'code:shell', refs: 1 });
		this.emit('declared', NOTES_TYPE, {
			label: 'Notes',
			discoverableVia: ['activity-bar'],
			modules: ['code:document-panel'],
		});
		this.emit('declared', TOOL_TYPE, { label: 'Summary', discoverableVia: ['menu'], modules: ['code:summary-tool'] });
		this.emit('mounted', SHELL, { registered: ['dock'] });
		return this.emit('mounted', CATALOG, { registered: ['activity-bar'] });
	}

	open(trigger: 'user' | 'restore', load: Record<string, unknown>, evidence: SupplyEvidence = 'observed') {
		this.emit('requested', NOTES, { trigger, via: 'activity-bar' });
		this.settle(code('document-panel'), load, evidence);
		this.emit('acquired', NOTES, { dependency: 'code:document-panel', refs: 1 });
		return this.emit('mounted', NOTES, { registered: ['menus'] }).emit('shown', NOTES);
	}

	close() {
		this.emit('closed', NOTES, { state: 'kept', undoable: true });
		this.emit('closed', TOOL, { state: 'kept', undoable: false });
		this.emit('released', NOTES, { dependency: 'code:document-panel', refs: 0 });
		this.emit('disposed', NOTES, { openWork: 0 });
		return this.emit('retained', code('document-panel'), { module: 'code:document-panel' }, 'inferred');
	}
}

const wire = (body: number, files = 1) => ({
	bytes: { transfer: body + 300 * files, encoded: body, decoded: body * 3 },
	cache: 'network',
	files,
	fromWire: files,
	headerOnly: 0,
});
const cached = (body: number, files = 1) => ({
	bytes: { transfer: 0, encoded: body, decoded: body * 3, deliveryType: 'cache' },
	cache: 'http-cache',
	files,
	fromWire: 0,
	headerOnly: 0,
});
const NOT_MODIFIED = {
	bytes: { transfer: 280, encoded: 4000, decoded: 12000 },
	cache: 'network',
	files: 1,
	fromWire: 1,
	headerOnly: 1,
};
const FROM_MEMORY = { bytes: null, cache: 'memory' };

function session(): Recorder {
	const log = new Recorder().load('load-1');
	log.startup(wire(4000), wire(90_000, 40));
	log.open('user', wire(12_000, 3));
	log.edit('memory', 'saved').edit('local-storage', 'saved');
	log.close();
	log.open('user', FROM_MEMORY);
	log.edit('memory', 'restored');

	log.load('load-2');
	log.startup(NOT_MODIFIED, cached(90_000, 40));
	log.open('restore', cached(12_000, 3));
	log.edit('local-storage', 'restored').edit('memory', 'restored');
	log.edit('local-storage', 'cleared');

	log.load('load-3');
	log.startup(NOT_MODIFIED, cached(90_000, 40));
	return log;
}

const frames = pictureFrames(recordedFixture('adaptive', session().events));
const english = inspectorPhrases(en, 'en');
const titleOf = ({ title }: Pick<SupplyFrame, 'title'>) => english.stepTitle(title);
const titled = (title: string, nth = 0): SupplyFrame => {
	const found = frames.filter((f) => titleOf(f) === title)[nth];
	if (!found) throw new Error(`no frame ${title}`);
	return found;
};
const card = (f: SupplyFrame, place: string, item: string) => f.cards.find((c) => c.place === place && c.item === item);

describe('recordedSteps', () => {
	it('cuts a recorded log into the steps a person took, in order', () => {
		expect(frames.map(titleOf)).toEqual([
			'Page load',
			'Open Notes',
			'Edit',
			'Close Notes',
			'Reopen Notes',
			'Reload',
			'Clear demo data',
			'Reload',
		]);
		expect(frames.map((f) => f.step)).toEqual(['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8']);
	});

	it('keeps every event, once, and a start with its settle', () => {
		const log = session();
		const steps = recordedSteps(log.events);
		expect(steps.flatMap((s) => s.events)).toEqual(log.events);
		for (const step of steps) {
			const starts = step.events.filter((e) => e.type === 'data-started').length;
			expect(step.events.filter((e) => e.type === 'data-settled').length).toBe(starts);
		}
		expect(checkSupplyLog(log.events)).toEqual([]);
	});

	it('leaves a panel restored by a reload in the reload step', () => {
		expect(card(titled('Reload'), 'desk', 'Notes')?.state).toBe('open');
	});

	it('has a step even for an empty log of one load', () => {
		const one = new Recorder().load('only').emit('mounted', SHELL, { registered: [] });
		expect(recordedSteps(one.events).map(titleOf)).toEqual(['Page load']);
	});
});

describe('a recorded session in the supply picture', () => {
	it('cold start: the page and the shell cross the wire', () => {
		const cold = titled('Page load');
		expect(card(cold, 'network', 'code:page-html')).toMatchObject({ state: 'transfer', evidence: 'observed' });
		expect(card(cold, 'network', 'code:shell')).toMatchObject({ state: 'transfer', bytes: 102_000 });
	});

	it('same-page reopen: nothing is transferred and the edit is back', () => {
		const reopened = titled('Reopen Notes');
		expect(reopened.totals.transferred).toBe(0);
		expect(card(reopened, 'network', 'code:document-panel')).toMatchObject({ state: 'reuse', arrow: false });
		expect(card(reopened, 'runtime', 'data:document-edit')).toMatchObject({ edit: 'restored' });
	});

	it('warm reload: the page is revalidated, its code reused, the edit read from storage', () => {
		const warm = titled('Reload');
		expect(card(warm, 'network', 'code:page-html')).toMatchObject({
			state: 'revalidation',
			bytes: 280,
			evidence: 'inferred',
		});
		expect(card(warm, 'network', 'code:shell')).toMatchObject({ state: 'reuse', bytes: 0 });
		expect(card(warm, 'network', 'code:document-panel')?.state).toBe('reuse');
		expect(warm.totals).toMatchObject({ transferred: 0, revalidated: 1 });
		expect(card(warm, 'storage', 'data:document-edit')).toMatchObject({ store: 'local-storage', edit: 'restored' });
	});

	it('cleared demo data: the saved edit goes, the stored code copies stay', () => {
		const cleared = titled('Clear demo data');
		expect(card(cleared, 'storage', 'data:document-edit')).toBeUndefined();
		expect(cleared.changes).toContainEqual(
			expect.objectContaining({ place: 'storage', item: 'data:document-edit', change: 'removed' }),
		);
		const codeCopies = (f: SupplyFrame) =>
			f.cards.filter((c) => c.place === 'storage' && c.kind === 'code').map((c) => c.key);
		expect(codeCopies(cleared)).toEqual(codeCopies(titled('Reload')));
		expect(codeCopies(cleared).length).toBeGreaterThan(0);

		const after = titled('Reload', 1);
		expect(card(after, 'storage', 'data:document-edit')).toBeUndefined();
		expect(card(after, 'network', 'code:shell')?.state).toBe('reuse');
	});

	it('a load that mixes fetched and reused files is a transfer, not a revalidation', () => {
		const log = new Recorder().load('mixed');
		log.startup(wire(4000), {
			bytes: { transfer: 9000, encoded: 90_000, decoded: 270_000 },
			cache: 'network',
			files: 40,
			fromWire: 2,
			headerOnly: 0,
		});
		const [first] = pictureFrames(recordedFixture('eager', log.events));
		expect(card(first, 'network', 'code:shell')).toMatchObject({ state: 'transfer', bytes: 9000 });
		expect(card(first, 'network', 'code:shell')?.reason).toEqual({
			id: 'partly-reused',
			values: { fromWire: '2', files: '40' },
		});
	});

	it('simulated offline: the failure and its retry carry the simulated label', () => {
		const log = new Recorder().load('offline');
		log.startup(wire(4000), wire(90_000, 40));
		log.emit('requested', NOTES, { trigger: 'user', via: 'activity-bar' });
		log.emit('code-started', code('document-panel'), { module: 'code:document-panel' });
		log.emit(
			'code-settled',
			code('document-panel'),
			{ module: 'code:document-panel', outcome: 'error', bytes: null, cache: 'unknown' },
			'simulated',
		);
		log.emit('failed', NOTES, { phase: 'code', reason: 'Simulated offline', retryable: true }, 'simulated');
		log.emit('retried', NOTES, { attempt: 2 });
		log.settle(code('document-panel'), wire(12_000, 3));
		log.emit('mounted', NOTES, { registered: ['menus'] });

		const offline = pictureFrames(recordedFixture('adaptive', log.events));
		expect(offline.map(titleOf)).toEqual(['Page load', 'Open Notes', 'Retry Notes']);
		expect(card(offline[1], 'desk', 'Notes')).toMatchObject({
			state: 'failed',
			retryable: true,
			evidence: 'simulated',
		});
		expect(card(offline[1], 'network', 'code:document-panel')).toMatchObject({
			state: 'failed',
			evidence: 'simulated',
		});
		expect(card(offline[2], 'desk', 'Notes')?.state).toBe('open');
		expect(card(offline[2], 'network', 'code:document-panel')).toMatchObject({
			state: 'transfer',
			evidence: 'observed',
		});
	});
});
