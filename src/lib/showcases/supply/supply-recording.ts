import type { SupplyEvent, SupplyVariant } from '#lib/desk/supply-log.ts';
import {
	catalogIdOf,
	type SupplyFixture,
	type SupplyStep,
	type SupplyStepTitle,
	type SupplyStepTitleId,
} from './supply-picture.ts';

type StepKind = 'load' | 'open' | 'close' | 'edit' | 'clear' | 'retry';

interface OpenStep {
	kind: StepKind;
	title: SupplyStepTitle;
	events: SupplyEvent[];
}

const STARTED_BY: Partial<Record<SupplyEvent['type'], SupplyEvent['type']>> = {
	'data-settled': 'data-started',
};

export function recordedSteps(events: readonly SupplyEvent[]): SupplyStep[] {
	const steps: OpenStep[] = [];
	const labels = new Map<string, string>();
	const opened = new Set<string>();
	let session: string | null = null;

	const labelOf = (unitId: string) => labels.get(catalogIdOf(unitId)) ?? unitId;
	const begin = (kind: StepKind, id: SupplyStepTitleId, event: SupplyEvent, unit?: string) => {
		const previous = steps.at(-1);
		const carried: SupplyEvent[] = [];
		const start = STARTED_BY[event.type];
		const last = previous?.events.at(-1);
		if (start && last?.type === start && last.unit.id === event.unit.id && last.session === event.session) {
			carried.push(last);
			previous?.events.pop();
		}
		steps.push({ kind, title: unit === undefined ? { id } : { id, unit }, events: carried });
	};

	for (const event of events) {
		const current = steps.at(-1);
		const { unit, detail } = event;

		if (event.session !== session) {
			begin('load', session === null ? 'page-load' : 'reload', event);
			session = event.session;
			opened.clear();
		} else if (event.type === 'requested' && detail.trigger !== 'restore') {
			const id = catalogIdOf(unit.id);
			begin('open', opened.has(id) ? 'reopen-unit' : 'open-unit', event, labelOf(unit.id));
		} else if (event.type === 'closed' && !(unit.kind === 'tool' && current?.kind === 'close')) {
			begin('close', 'close-unit', event, labelOf(unit.id));
		} else if (event.type === 'retried') {
			begin('retry', 'retry-unit', event, labelOf(unit.id));
		} else if (event.type === 'data-settled' && detail.edit === 'cleared' && current?.kind !== 'clear') {
			begin('clear', 'clear-demo-data', event);
		} else if (event.type === 'data-settled' && detail.edit === 'saved' && current?.kind !== 'edit') {
			begin('edit', 'edit', event);
		}

		if (event.type === 'declared') labels.set(unit.id, String(detail.label));
		if (event.type === 'mounted') opened.add(catalogIdOf(unit.id));
		steps.at(-1)?.events.push(event);
	}

	return steps.map((step, index) => ({ id: `S${index + 1}`, title: step.title, events: step.events }));
}

export function recordedFixture(variant: SupplyVariant, events: readonly SupplyEvent[]): SupplyFixture {
	return {
		id: `supply-${variant}-recorded`,
		variant,
		provenance: 'recorded',
		steps: recordedSteps(events),
	};
}
