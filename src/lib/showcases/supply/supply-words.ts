import type { SupplyEvidence } from '#lib/desk/supply-log.ts';
import type { SupplyCard, SupplyCardState, SupplyChange, SupplyFrame, SupplyPlace } from './supply-picture.ts';

export const PLACE_WORDS: Record<SupplyPlace, { name: string; holds: string }> = {
	desk: { name: 'Desk', holds: 'What the person sees and can choose' },
	server: { name: 'Server', holds: 'The deployed files' },
	network: { name: 'Network', holds: 'What the last step moved' },
	storage: { name: 'Browser storage', holds: 'Copies kept across page loads' },
	runtime: { name: 'Runtime', holds: 'Evaluated code, mounted units and their work' },
};

export const STATE_WORDS: Record<SupplyCardState | 'removed', string> = {
	'not-loaded': 'not loaded',
	loading: 'loading',
	loaded: 'code present',
	open: 'open',
	failed: 'failed',
	deployed: 'deployed',
	transfer: 'transferred',
	revalidation: 'revalidated',
	reuse: 'reused',
	unknown: 'unknown',
	stored: 'stored',
	active: 'active',
	retained: 'retained',
	hidden: 'hidden, idle',
	removed: 'removed',
};

export const EVIDENCE_WORDS: Record<SupplyEvidence, string> = {
	observed: 'The browser or the producer reported it.',
	inferred: 'Follows from what was observed and a stated rule.',
	unknown: 'The browser cannot or will not tell.',
	simulated: 'Staged; the real state cannot be produced or controlled here.',
};

export const STORE_WORDS: Record<NonNullable<SupplyCard['store']>, string> = {
	'http-cache': 'HTTP cache',
	'service-worker': 'service-worker cache',
	memory: 'page memory',
	'local-storage': 'localStorage',
};

export const ALWAYS_UNSEEN: readonly string[] = [
	'Memory size of retained code: no supported API measures it without cross-origin isolation.',
	'The contents of the HTTP cache: the browser reports transfers, never what it keeps.',
	'Whether a transferSize of 0 came from disk, the memory cache or the service worker.',
	'Anything after the tab goes to the background, and back/forward-cache restores.',
];

export function formatSupplyBytes(bytes: number | null): string {
	if (bytes === null) return 'size unknown';
	if (bytes < 1000) return `${bytes} B`;
	return `${(bytes / 1000).toFixed(1)} KB`;
}

function count(n: number, one: string, many: string): string {
	return `${n} ${n === 1 ? one : many}`;
}

export function frameSummary(frame: SupplyFrame): string {
	const { totals } = frame;
	const parts = [frame.title];
	parts.push(
		totals.transferred > 0
			? `${count(totals.transferred, 'file', 'files')} transferred, ${formatSupplyBytes(totals.transferredBytes)}, ${totals.evidence}`
			: 'Nothing transferred',
	);
	if (totals.reused > 0) parts.push(`${count(totals.reused, 'copy', 'copies')} reused`);
	if (totals.revalidated > 0) {
		parts.push(
			`${count(totals.revalidated, 'file', 'files')} revalidated, ${formatSupplyBytes(totals.revalidatedBytes)}`,
		);
	}
	if (totals.failed > 0) parts.push(`${count(totals.failed, 'load', 'loads')} failed`);
	parts.push(`${totals.active} active in the runtime`);
	if (totals.notObserved > 0) parts.push(`${count(totals.notObserved, 'change is', 'changes are')} not observed`);
	return `${parts.join('. ')}.`;
}

export function cardLabel(
	card: Pick<
		SupplyCard,
		'item' | 'kind' | 'state' | 'bytes' | 'reused' | 'store' | 'work' | 'edit' | 'evidence' | 'reason'
	>,
): string {
	const parts = [card.item, card.kind, STATE_WORDS[card.state]];
	if (card.bytes !== null && card.bytes > 0) parts.push(formatSupplyBytes(card.bytes));
	if (card.store) parts.push(`in ${STORE_WORDS[card.store]}`);
	if (card.reused > 0) parts.push(`reused ×${card.reused}`);
	if (card.work > 0) parts.push(`${count(card.work, 'work item', 'work items')} running`);
	if (card.edit) parts.push(`edit ${card.edit}`);
	parts.push(card.evidence);
	if (card.reason) parts.push(card.reason);
	return parts.join(', ');
}

export function changeRow(change: SupplyChange): string[] {
	return [
		change.step,
		PLACE_WORDS[change.place].name,
		change.item,
		change.kind,
		STATE_WORDS[change.change],
		change.bytes === null ? '—' : formatSupplyBytes(change.bytes),
		change.reason ? `${change.evidence}: ${change.reason}` : change.evidence,
	];
}
