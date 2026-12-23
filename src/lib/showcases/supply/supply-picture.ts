import type { SupplyEvent, SupplyEvidence, SupplyVariant } from '#lib/desk/supply-log.ts';
import {
	classifyDelivery,
	type SupplyDeliveryKind,
	type SupplyReason,
	type SupplyStore,
	weakestEvidence,
} from './supply-delivery.ts';

export const SUPPLY_PLACES = ['desk', 'server', 'network', 'storage', 'runtime'] as const;
export type SupplyPlace = (typeof SUPPLY_PLACES)[number];

export type SupplyStepTitleId =
	| 'cold-start'
	| 'discover-tool'
	| 'first-open'
	| 'first-tool-use'
	| 'edit'
	| 'close-panel'
	| 'reopen-same-page'
	| 'reload-and-reopen'
	| 'tool-fails'
	| 'retry'
	| 'page-load'
	| 'reload'
	| 'open-unit'
	| 'reopen-unit'
	| 'close-unit'
	| 'retry-unit'
	| 'clear-demo-data';

export interface SupplyStepTitle {
	id: SupplyStepTitleId;
	unit?: string;
}

export interface SupplyStep {
	id: string;
	title: SupplyStepTitle;
	events: readonly SupplyEvent[];
}

export interface SupplyFixture {
	id: string;
	variant: SupplyVariant;
	provenance: 'hand-written' | 'recorded';
	steps: readonly SupplyStep[];
}

export type SupplyCardState =
	| 'not-loaded'
	| 'loading'
	| 'loaded'
	| 'open'
	| 'failed'
	| 'deployed'
	| 'transfer'
	| 'revalidation'
	| 'reuse'
	| 'unknown'
	| 'stored'
	| 'active'
	| 'retained'
	| 'hidden';

export type SupplyEdit = 'unsaved' | 'saved' | 'restored';

export interface SupplyCard {
	key: string;
	place: SupplyPlace;
	item: string;
	kind: 'code' | 'data' | 'unit';
	state: SupplyCardState;
	bytes: number | null;
	arrow: boolean;
	reused: number;
	store: SupplyStore | 'local-storage' | null;
	work: number;
	edit: SupplyEdit | null;
	retryable: boolean;
	evidence: SupplyEvidence;
	reason: SupplyReason | null;
	changed: boolean;
}

export interface SupplyChange {
	step: string;
	place: SupplyPlace;
	item: string;
	kind: SupplyCard['kind'];
	change: SupplyCardState | 'removed';
	bytes: number | null;
	evidence: SupplyEvidence;
	reason: SupplyReason | null;
}

export interface SupplyTotals {
	transferred: number;
	transferredBytes: number;
	revalidated: number;
	revalidatedBytes: number;
	reused: number;
	failed: number;
	active: number;
	notObserved: number;
	evidence: SupplyEvidence;
}

export interface SupplyFrame {
	step: string;
	title: SupplyStepTitle;
	cards: readonly SupplyCard[];
	totals: SupplyTotals;
	changes: readonly SupplyChange[];
}

interface UnitRecord {
	id: string;
	kind: 'panel' | 'tool';
	mounted: boolean;
	visible: boolean;
	work: Set<string>;
	holds: Set<string>;
	evidence: SupplyEvidence;
}

interface CatalogRecord {
	id: string;
	label: string;
	modules: string[];
	failed: boolean;
	retryable: boolean;
	loading: boolean;
	evidence: SupplyEvidence;
}

interface ModuleRecord {
	id: string;
	kind: 'code' | 'data';
	evaluated: boolean;
	refs: number;
	reusedInPage: number;
	evidence: SupplyEvidence;
	reason: SupplyReason | null;
	edit: SupplyEdit | null;
}

interface StoredCopy {
	module: string;
	kind: 'code' | 'data';
	store: SupplyStore | 'local-storage';
	reused: number;
	edit: SupplyEdit | null;
	evidence: SupplyEvidence;
	reason: SupplyReason | null;
}

interface NetworkRow {
	module: string;
	kind: 'code' | 'data';
	delivery: SupplyDeliveryKind;
	bytes: number | null;
	evidence: SupplyEvidence;
	reason: SupplyReason | null;
}

export function catalogIdOf(unitId: string): string {
	return unitId.split(':').slice(0, 2).join(':');
}

function moduleKind(id: string): 'code' | 'data' {
	return id.startsWith('data:') ? 'data' : 'code';
}

function isEdit(value: unknown): value is SupplyEdit {
	return value === 'unsaved' || value === 'saved' || value === 'restored';
}

class PictureFold {
	catalog = new Map<string, CatalogRecord>();
	units = new Map<string, UnitRecord>();
	modules = new Map<string, ModuleRecord>();
	stored = new Map<string, StoredCopy>();
	deployed = new Map<string, 'code' | 'data'>();
	network: NetworkRow[] = [];
	session: string | null = null;

	constructor(allEvents: readonly SupplyEvent[]) {
		const keptOnlyInBrowser = new Set(allEvents.filter((e) => e.detail.store !== undefined).map((e) => e.unit.id));
		for (const event of allEvents) {
			const { kind, id } = event.unit;
			if ((kind === 'code' || kind === 'data') && !keptOnlyInBrowser.has(id)) this.deployed.set(id, kind);
		}
	}

	page = 0;

	startStep() {
		this.network = [];
	}

	apply(event: SupplyEvent) {
		if (this.session !== null && event.session !== this.session) this.newPage();
		this.session = event.session;
		const { unit, detail } = event;

		switch (event.type) {
			case 'declared': {
				const modules = Array.isArray(detail.modules) ? detail.modules.filter((m) => typeof m === 'string') : [];
				this.catalog.set(unit.id, {
					id: unit.id,
					label: String(detail.label),
					modules,
					failed: false,
					retryable: false,
					loading: false,
					evidence: event.evidence,
				});
				return;
			}
			case 'requested': {
				const entry = this.catalog.get(catalogIdOf(unit.id));
				if (entry) entry.loading = true;
				this.unit(unit.id, unit.kind);
				return;
			}
			case 'code-settled':
			case 'data-settled':
				this.settle(event);
				return;
			case 'acquired':
			case 'released': {
				const holder = this.unit(unit.id, unit.kind);
				const dependency = String(detail.dependency);
				const module = this.module(dependency);
				module.refs = Number(detail.refs);
				if (event.type === 'acquired') holder.holds.add(dependency);
				else holder.holds.delete(dependency);
				return;
			}
			case 'mounted': {
				if (unit.kind === 'panel' || unit.kind === 'tool') {
					const record = this.unit(unit.id, unit.kind);
					record.mounted = true;
					record.evidence = event.evidence;
					const entry = this.catalog.get(catalogIdOf(unit.id));
					if (entry) {
						entry.loading = false;
						entry.failed = false;
					}
				}
				return;
			}
			case 'shown':
			case 'hidden': {
				const record = this.units.get(unit.id);
				if (record) record.visible = event.type === 'shown';
				return;
			}
			case 'work-started':
			case 'work-stopped': {
				const record = this.units.get(unit.id);
				if (!record) return;
				const name = String(detail.name);
				if (event.type === 'work-started') record.work.add(name);
				else record.work.delete(name);
				return;
			}
			case 'failed': {
				const entry = this.catalog.get(catalogIdOf(unit.id));
				if (entry) {
					entry.failed = true;
					entry.loading = false;
					entry.retryable = detail.retryable === true;
					entry.evidence = event.evidence;
				}
				return;
			}
			case 'retried': {
				const entry = this.catalog.get(catalogIdOf(unit.id));
				if (entry) {
					entry.failed = false;
					entry.loading = true;
				}
				return;
			}
			case 'closed': {
				const record = this.units.get(unit.id);
				if (record) record.visible = false;
				return;
			}
			case 'disposed': {
				const record = this.units.get(unit.id);
				if (!record) return;
				record.mounted = false;
				record.visible = false;
				record.work.clear();
				return;
			}
			case 'retained': {
				const module = this.module(String(detail.module));
				module.evidence = event.evidence;
				return;
			}
			default:
				return;
		}
	}

	private newPage() {
		this.page += 1;
		this.units.clear();
		this.modules.clear();
		for (const entry of this.catalog.values()) {
			entry.loading = false;
			entry.failed = false;
		}
	}

	private unit(id: string, kind: string): UnitRecord {
		let record = this.units.get(id);
		if (!record) {
			record = {
				id,
				kind: kind === 'tool' ? 'tool' : 'panel',
				mounted: false,
				visible: false,
				work: new Set(),
				holds: new Set(),
				evidence: 'observed',
			};
			this.units.set(id, record);
		}
		return record;
	}

	private module(id: string): ModuleRecord {
		let record = this.modules.get(id);
		if (!record) {
			record = {
				id,
				kind: moduleKind(id),
				evaluated: false,
				refs: 0,
				reusedInPage: 0,
				evidence: 'observed',
				reason: null,
				edit: null,
			};
			this.modules.set(id, record);
		}
		return record;
	}

	private keepEdit(event: SupplyEvent, store: 'memory' | 'local-storage') {
		const id = event.unit.id;
		const edit = isEdit(event.detail.edit) ? event.detail.edit : null;
		if (store === 'local-storage' && event.detail.edit === 'cleared') {
			this.stored.delete(`local-storage:${id}`);
			return;
		}
		if (store === 'local-storage') {
			this.stored.set(`local-storage:${id}`, {
				module: id,
				kind: 'data',
				store: 'local-storage',
				reused: 0,
				edit,
				evidence: event.evidence,
				reason: null,
			});
			const module = this.modules.get(id);
			if (module?.evaluated && edit) module.edit = edit;
			return;
		}
		const module = this.module(id);
		module.evaluated = true;
		module.edit = edit;
		module.evidence = event.evidence;
		module.reason = null;
	}

	private settle(event: SupplyEvent) {
		const id = event.unit.id;
		const kind = moduleKind(id);
		const keptIn = event.detail.store;
		if (keptIn === 'memory' || keptIn === 'local-storage') {
			this.keepEdit(event, keptIn);
			return;
		}
		const delivery = classifyDelivery(
			{
				outcome: event.detail.outcome,
				bytes: event.detail.bytes,
				cache: event.detail.cache,
				revalidated: event.detail.revalidated,
				files: event.detail.files,
				fromWire: event.detail.fromWire,
				headerOnly: event.detail.headerOnly,
			},
			event.evidence,
		);
		this.network.push({
			module: id,
			kind,
			delivery: delivery.kind,
			bytes: delivery.bytes,
			evidence: delivery.evidence,
			reason: delivery.reason,
		});
		if (delivery.kind === 'failed') return;

		const module = this.module(id);
		const reuse = delivery.kind === 'reuse' && delivery.store === 'memory';
		if (reuse && module.evaluated) module.reusedInPage += 1;
		module.evaluated = true;
		module.evidence = delivery.evidence;
		module.reason = delivery.reason;

		if (delivery.kind === 'transfer') {
			this.storeCopy(id, kind, 'http-cache', false, 'inferred', { id: 'cacheable-copy' });
		} else if ((delivery.kind === 'reuse' || delivery.kind === 'revalidation') && delivery.store !== 'memory') {
			const where = delivery.store ?? 'http-cache';
			this.storeCopy(id, kind, where, true, delivery.evidence, delivery.reason);
		}
	}

	private storeCopy(
		id: string,
		kind: 'code' | 'data',
		store: SupplyStore,
		reused: boolean,
		evidence: SupplyEvidence,
		reason: SupplyReason | null,
	) {
		const key = `${store}:${id}`;
		const existing = this.stored.get(key);
		this.stored.set(key, {
			module: id,
			kind,
			store,
			reused: (existing?.reused ?? 0) + (reused ? 1 : 0),
			edit: null,
			evidence: reused ? evidence : weakestEvidence(existing?.evidence ?? evidence, evidence),
			reason,
		});
	}

	cards(): Omit<SupplyCard, 'changed'>[] {
		const cards: Omit<SupplyCard, 'changed'>[] = [];
		const blank = {
			bytes: null,
			arrow: false,
			reused: 0,
			store: null,
			work: 0,
			edit: null,
			retryable: false,
			reason: null,
		};

		for (const entry of this.catalog.values()) {
			if (!entry.id.startsWith('panel:') && !entry.id.startsWith('tool:')) continue;
			const instances = [...this.units.values()].filter((u) => catalogIdOf(u.id) === entry.id);
			const modules = [...entry.modules, ...instances.flatMap((u) => [...u.holds])];
			const codePresent = modules.some((m) => this.modules.get(m)?.evaluated);
			const state: SupplyCardState = entry.failed
				? 'failed'
				: entry.loading
					? 'loading'
					: instances.some((u) => u.mounted)
						? 'open'
						: codePresent
							? 'loaded'
							: 'not-loaded';
			cards.push({
				...blank,
				key: `desk:${entry.id}`,
				place: 'desk',
				item: entry.label,
				kind: 'unit',
				state,
				retryable: entry.failed && entry.retryable,
				evidence: entry.evidence,
			});
		}

		for (const [id, kind] of this.deployed) {
			cards.push({
				...blank,
				key: `server:${id}`,
				place: 'server',
				item: id,
				kind,
				state: 'deployed',
				evidence: 'inferred',
				reason: { id: 'listed-from-log' },
			});
		}

		this.network.forEach((row, index) => {
			cards.push({
				...blank,
				key: `network:${index}:${row.module}`,
				place: 'network',
				item: row.module,
				kind: row.kind,
				state: row.delivery === 'failed' ? 'failed' : row.delivery,
				bytes: row.bytes,
				arrow: row.delivery === 'transfer' || row.delivery === 'revalidation' || row.delivery === 'failed',
				evidence: row.evidence,
				reason: row.reason,
			});
		});

		for (const [key, copy] of this.stored) {
			cards.push({
				...blank,
				key: `storage:${key}`,
				place: 'storage',
				item: copy.module,
				kind: copy.kind,
				state: copy.reused > 0 ? 'reuse' : 'stored',
				reused: copy.reused,
				store: copy.store,
				edit: copy.edit,
				evidence: copy.evidence,
				reason: copy.reason,
			});
		}

		for (const module of this.modules.values()) {
			if (!module.evaluated) continue;
			cards.push({
				...blank,
				key: `runtime:${module.id}`,
				place: 'runtime',
				item: module.id,
				kind: module.kind,
				state: module.refs > 0 ? 'active' : 'retained',
				reused: module.reusedInPage,
				store: 'memory',
				edit: module.edit,
				evidence: module.evidence,
				reason: module.reason,
			});
		}

		for (const unit of this.units.values()) {
			if (!unit.mounted) continue;
			cards.push({
				...blank,
				key: `runtime:${unit.id}`,
				place: 'runtime',
				item: unit.id,
				kind: 'unit',
				state: unit.visible || unit.work.size > 0 ? 'active' : 'hidden',
				work: unit.work.size,
				evidence: unit.evidence,
			});
		}

		return cards;
	}
}

function signature(card: Omit<SupplyCard, 'changed'>, page: number): string {
	return [
		card.place === 'runtime' ? page : 0,
		card.state,
		card.bytes,
		card.reused,
		card.edit,
		card.work,
		card.evidence,
		card.retryable,
	].join('|');
}

function totalsOf(cards: readonly SupplyCard[]): SupplyTotals {
	const network = cards.filter((c) => c.place === 'network');
	const transfers = network.filter((c) => c.state === 'transfer');
	const revalidations = network.filter((c) => c.state === 'revalidation');
	const touched = cards.filter((c) => c.changed);
	const notObserved = touched.filter((c) => c.evidence !== 'observed');
	return {
		transferred: transfers.length,
		transferredBytes: transfers.reduce((sum, c) => sum + (c.bytes ?? 0), 0),
		revalidated: revalidations.length,
		revalidatedBytes: revalidations.reduce((sum, c) => sum + (c.bytes ?? 0), 0),
		reused: network.filter((c) => c.state === 'reuse').length,
		failed: network.filter((c) => c.state === 'failed').length,
		active: cards.filter((c) => c.place === 'runtime' && c.state === 'active').length,
		notObserved: notObserved.length,
		evidence: transfers.length > 0 ? weakestEvidence(...transfers.map((c) => c.evidence)) : 'observed',
	};
}

export function pictureFrames(fixture: SupplyFixture): SupplyFrame[] {
	const fold = new PictureFold(fixture.steps.flatMap((step) => step.events));
	const frames: SupplyFrame[] = [];
	let previous = new Map<string, Omit<SupplyCard, 'changed'>>();
	let previousPage = 0;

	for (const step of fixture.steps) {
		fold.startStep();
		for (const event of step.events) fold.apply(event);
		const raw = fold.cards();
		const cards: SupplyCard[] = raw.map((card) => {
			const before = previous.get(card.key);
			const changed =
				card.place === 'network' || !before || signature(before, previousPage) !== signature(card, fold.page);
			return { ...card, changed };
		});
		const current = new Map(raw.map((card) => [card.key, card]));
		const changes: SupplyChange[] = cards
			.filter((card) => card.changed)
			.map((card) => ({
				step: step.id,
				place: card.place,
				item: card.item,
				kind: card.kind,
				change: card.state,
				bytes: card.bytes,
				evidence: card.evidence,
				reason: card.reason,
			}));
		for (const [key, card] of previous) {
			if (card.place === 'network' || current.has(key)) continue;
			changes.push({
				step: step.id,
				place: card.place,
				item: card.item,
				kind: card.kind,
				change: 'removed',
				bytes: null,
				evidence: card.evidence,
				reason: null,
			});
		}
		frames.push({ step: step.id, title: step.title, cards, totals: totalsOf(cards), changes });
		previous = current;
		previousPage = fold.page;
	}
	return frames;
}

export function blindSpots(frame: SupplyFrame): SupplyCard[] {
	return frame.cards.filter((card) => card.evidence === 'unknown');
}
