import type { SupplyBytes, SupplyEvent, SupplyEvidence, SupplyUnitRef } from '#lib/desk/supply-log.ts';
import type { SupplyFixture, SupplyStep, SupplyVariant } from './supply-picture.ts';

const SHELL: SupplyUnitRef = { kind: 'shell', id: 'shell', parent: null };
const CATALOG: SupplyUnitRef = { kind: 'catalog', id: 'catalog', parent: 'shell' };
const SHEET_TYPE: SupplyUnitRef = { kind: 'panel', id: 'panel:sheet', parent: 'catalog' };
const CHART_TYPE: SupplyUnitRef = { kind: 'tool', id: 'tool:chart', parent: 'panel:sheet' };
const SHEET: SupplyUnitRef = { kind: 'panel', id: 'panel:sheet:s1', parent: 'catalog' };
const CHART: SupplyUnitRef = { kind: 'tool', id: 'tool:chart:s1', parent: 'panel:sheet:s1' };

const code = (name: string): SupplyUnitRef => ({ kind: 'code', id: `code:${name}`, parent: null });
const data = (name: string): SupplyUnitRef => ({ kind: 'data', id: `data:${name}`, parent: null });

const SIZE = { shell: 90_000, catalog: 2_000, sheet: 38_000, shared: 24_000, chart: 21_000, fixture: 6_000 };

function wire(body: number): SupplyBytes {
	return { transfer: body + 300, encoded: body, decoded: body * 3 };
}

function fromCache(body: number, deliveryType?: string): SupplyBytes {
	return { transfer: 0, encoded: body, decoded: body * 3, ...(deliveryType ? { deliveryType } : {}) };
}

class FixtureLog {
	private seq = 0;
	private at = 0;
	private session = '';
	private steps: SupplyStep[] = [];
	private events: SupplyEvent[] = [];

	constructor(private readonly variant: SupplyVariant) {}

	page(session: string) {
		this.session = session;
		this.seq = 0;
		this.at = 0;
	}

	step(id: string, title: string, write: () => void) {
		this.events = [];
		write();
		this.steps.push({ id, title, events: this.events });
	}

	emit(
		type: SupplyEvent['type'],
		unit: SupplyUnitRef,
		detail: Record<string, unknown> = {},
		evidence: SupplyEvidence = 'observed',
	) {
		this.seq += 1;
		this.at += 16;
		this.events.push({
			v: 1,
			seq: this.seq,
			at: this.at,
			session: this.session,
			unit,
			type,
			evidence,
			source: `fixture:${this.variant}`,
			detail,
		});
	}

	load(
		unit: SupplyUnitRef,
		bytes: SupplyBytes | null,
		cache: string,
		evidence: SupplyEvidence = 'observed',
		extra: Record<string, unknown> = {},
	) {
		const isData = unit.kind === 'data';
		this.emit(isData ? 'data-started' : 'code-started', unit, isData ? { resource: unit.id } : { module: unit.id });
		this.emit(
			isData ? 'data-settled' : 'code-settled',
			unit,
			isData
				? { resource: unit.id, outcome: 'ok', bytes, cache, revalidated: extra.revalidated ?? false, ...extra }
				: { module: unit.id, outcome: 'ok', bytes, cache, ...extra },
			evidence,
		);
	}

	edit(state: 'unsaved' | 'saved' | 'restored', store: 'memory' | 'local-storage') {
		const unit = data('sheet-edit');
		this.emit('data-started', unit, { resource: unit.id });
		this.emit('data-settled', unit, {
			resource: unit.id,
			outcome: 'ok',
			bytes: null,
			cache: 'unknown',
			revalidated: null,
			store,
			edit: state,
		});
	}

	acquire(holder: SupplyUnitRef, dependency: SupplyUnitRef, refs: number) {
		this.emit('acquired', holder, { dependency: dependency.id, refs });
	}

	release(holder: SupplyUnitRef, dependency: SupplyUnitRef, refs: number) {
		this.emit('released', holder, { dependency: dependency.id, refs });
	}

	declareCatalog() {
		this.emit('mounted', SHELL, { registered: ['dock', 'bus', 'menus'] });
		this.emit('declared', SHEET_TYPE, {
			label: 'Sheet',
			discoverableVia: ['activity-bar', 'palette'],
			modules: ['code:sheet', 'code:shared'],
		});
		this.emit('declared', CHART_TYPE, {
			label: 'Chart',
			discoverableVia: ['menu'],
			modules: ['code:chart', 'code:shared'],
		});
		this.emit('mounted', CATALOG, { registered: ['catalog'] });
	}

	result(id: string, title: string): SupplyFixture {
		return { id, variant: this.variant, title, provenance: 'hand-written', steps: this.steps };
	}
}

function session(variant: SupplyVariant): SupplyFixture {
	const adaptive = variant === 'adaptive';
	const log = new FixtureLog(variant);
	log.page('page-1');

	log.step('F0', 'Cold start', () => {
		log.load(code('shell'), wire(SIZE.shell), 'network');
		log.acquire(SHELL, code('shell'), 1);
		log.load(code('catalog'), wire(SIZE.catalog), 'network');
		log.acquire(SHELL, code('catalog'), 1);
		if (!adaptive) {
			log.load(code('sheet'), wire(SIZE.sheet), 'network');
			log.load(code('shared'), wire(SIZE.shared), 'network');
			log.load(code('chart'), wire(SIZE.chart), 'network');
		}
		log.declareCatalog();
	});

	log.step('F1', 'Discover the nested tool', () => {});

	log.step('F2', 'First open of a panel', () => {
		log.emit('requested', SHEET, { trigger: 'user', via: 'activity-bar' });
		if (adaptive) {
			log.load(code('sheet'), wire(SIZE.sheet), 'network');
			log.load(code('shared'), wire(SIZE.shared), 'network');
		}
		log.acquire(SHEET, code('sheet'), 1);
		log.acquire(SHEET, code('shared'), 1);
		log.load(data('sheet.json'), wire(SIZE.fixture), 'network');
		log.acquire(SHEET, data('sheet.json'), 1);
		log.emit('mounted', SHEET, { registered: ['menus', 'context'] });
		log.emit('shown', SHEET);
		log.emit('first-use', SHEET, { msSinceRequested: adaptive ? 310 : 120 }, 'simulated');
	});

	log.step('F3', 'First use of the nested tool', () => {
		log.emit('requested', CHART, { trigger: 'user', via: 'menu' });
		if (adaptive) {
			log.load(code('chart'), wire(SIZE.chart), 'network');
			log.load(code('shared'), null, 'memory');
		}
		log.acquire(CHART, code('chart'), 1);
		log.acquire(CHART, code('shared'), 2);
		log.emit('mounted', CHART, { registered: ['menus'] });
		log.emit('shown', CHART);
		log.emit('work-started', CHART, { work: 'observer', name: 'chart-resize' });
	});

	log.step('F4', 'Edit', () => {
		log.edit('unsaved', 'memory');
		log.acquire(SHEET, data('sheet-edit'), 1);
		log.edit('saved', 'local-storage');
	});

	log.step('F5', 'Close the panel', () => {
		log.emit('work-stopped', CHART, { work: 'observer', name: 'chart-resize' });
		log.emit('hidden', CHART);
		log.emit('hidden', SHEET);
		log.emit('closed', SHEET, { state: 'kept', undoable: true });
		log.release(CHART, code('chart'), 0);
		log.release(CHART, code('shared'), 1);
		log.emit('disposed', CHART, { openWork: 0 });
		log.release(SHEET, code('sheet'), 0);
		log.release(SHEET, code('shared'), 0);
		log.release(SHEET, data('sheet.json'), 0);
		log.release(SHEET, data('sheet-edit'), 0);
		log.emit('disposed', SHEET, { openWork: 0 });
		for (const name of ['sheet', 'chart', 'shared'])
			log.emit('retained', code(name), { module: `code:${name}` }, 'inferred');
	});

	log.step('F6', 'Reopen in the same page', () => {
		log.emit('restored', SHEET, { from: 'undo', state: 'session-reused' });
		log.emit('requested', SHEET, { trigger: 'undo', via: 'undo' });
		if (adaptive) {
			log.load(code('sheet'), null, 'memory');
			log.load(code('shared'), null, 'memory');
		}
		log.acquire(SHEET, code('sheet'), 1);
		log.acquire(SHEET, code('shared'), 1);
		log.acquire(SHEET, data('sheet.json'), 1);
		log.edit('restored', 'memory');
		log.acquire(SHEET, data('sheet-edit'), 1);
		log.emit('mounted', SHEET, { registered: ['menus', 'context'] });
		log.emit('shown', SHEET);
	});

	log.page('page-2');

	log.step('F7', 'Reload and reopen', () => {
		log.load(code('shell'), fromCache(SIZE.shell), 'unknown');
		log.acquire(SHELL, code('shell'), 1);
		log.load(code('catalog'), fromCache(SIZE.catalog, 'cache'), 'http-cache');
		log.acquire(SHELL, code('catalog'), 1);
		if (!adaptive) {
			log.load(code('sheet'), fromCache(SIZE.sheet), 'network');
			log.load(code('shared'), fromCache(SIZE.shared), 'service-worker');
			log.load(code('chart'), fromCache(SIZE.chart), 'unknown');
		}
		log.declareCatalog();
		log.emit('restored', SHEET, { from: 'reload', state: 'draft-recovered' });
		log.emit('requested', SHEET, { trigger: 'restore', via: 'layout' });
		if (adaptive) {
			log.load(code('sheet'), fromCache(SIZE.sheet), 'network');
			log.load(code('shared'), fromCache(SIZE.shared), 'service-worker');
		}
		log.acquire(SHEET, code('sheet'), 1);
		log.acquire(SHEET, code('shared'), 1);
		log.load(
			data('sheet.json'),
			{ transfer: 310, encoded: SIZE.fixture, decoded: SIZE.fixture * 3 },
			'http-cache',
			'observed',
			{
				revalidated: true,
			},
		);
		log.acquire(SHEET, data('sheet.json'), 1);
		log.edit('restored', 'local-storage');
		log.edit('restored', 'memory');
		log.acquire(SHEET, data('sheet-edit'), 1);
		log.emit('mounted', SHEET, { registered: ['menus', 'context'] });
		log.emit('shown', SHEET);
	});

	log.step('F8', 'Nested tool fails to load', () => {
		log.emit('requested', CHART, { trigger: 'user', via: 'menu' });
		if (adaptive) {
			log.emit('code-started', code('chart'), { module: 'code:chart' });
			log.emit(
				'code-settled',
				code('chart'),
				{ module: 'code:chart', outcome: 'error', bytes: null, cache: 'unknown' },
				'simulated',
			);
			log.emit(
				'failed',
				CHART,
				{ phase: 'code', reason: 'The chunk request was aborted by the fixture.', retryable: true },
				'simulated',
			);
			return;
		}
		log.acquire(CHART, code('chart'), 1);
		log.acquire(CHART, code('shared'), 2);
		log.emit('mounted', CHART, { registered: ['menus'] });
		log.emit('shown', CHART);
	});

	log.step('F9', 'Retry', () => {
		if (!adaptive) return;
		log.emit('retried', CHART, { attempt: 2 }, 'simulated');
		log.load(code('chart'), wire(SIZE.chart), 'network', 'simulated');
		log.acquire(CHART, code('chart'), 1);
		log.acquire(CHART, code('shared'), 2);
		log.emit('mounted', CHART, { registered: ['menus'] });
		log.emit('shown', CHART);
	});

	return log.result(`supply-${variant}`, adaptive ? 'Adaptive supply' : 'Eager supply');
}

export const SUPPLY_FIXTURES: Readonly<Record<SupplyVariant, SupplyFixture>> = {
	adaptive: session('adaptive'),
	eager: session('eager'),
};
