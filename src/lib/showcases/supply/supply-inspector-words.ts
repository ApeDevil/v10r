import type { Locale } from '#lib/i18n/index.ts';
import type { SupplyReason } from './supply-delivery.ts';
import type englishWords from './supply-inspector-words.en.json';
import { countPhrase, fillPhrase, type PluralForms } from './supply-phrases.ts';
import type { SupplyCard, SupplyChange, SupplyFrame, SupplyStepTitle } from './supply-picture.ts';

type CountName = keyof (typeof englishWords)['counts'];

export type SupplyInspectorWords = Omit<typeof englishWords, 'counts'> & { counts: Record<CountName, PluralForms> };

export function inspectorPhrases(words: SupplyInspectorWords, locale: Locale) {
	const units: Record<string, string> = words.units;
	const origins: Record<string, string> = words.origins;
	const count = (name: CountName, amount: number) => countPhrase(words.counts[name], amount, locale);

	const bytes = (size: number | null): string => {
		if (size === null) return words.sizes.unknown;
		if (size < 1000) return fillPhrase(words.sizes.bytes, { size });
		const kilobytes = (size / 1000).toLocaleString(locale, {
			minimumFractionDigits: 1,
			maximumFractionDigits: 1,
			useGrouping: false,
		});
		return fillPhrase(words.sizes.kilobytes, { size: kilobytes });
	};

	const item = (name: string) => units[name] ?? name;

	const reason = ({ id, values = {} }: SupplyReason): string =>
		fillPhrase(words.reasons[id], { ...values, origin: origins[values.origin ?? ''] ?? '' });

	const stepTitle = ({ id, unit = '' }: SupplyStepTitle): string => fillPhrase(words.steps[id], { unit: item(unit) });

	const summary = (frame: SupplyFrame): string => {
		const { totals } = frame;
		const parts = [stepTitle(frame.title)];
		parts.push(
			totals.transferred > 0
				? `${count('transferred', totals.transferred)}, ${bytes(totals.transferredBytes)}, ${words.evidence[totals.evidence].name}`
				: words.nothingTransferred,
		);
		if (totals.reused > 0) parts.push(count('reused', totals.reused));
		if (totals.revalidated > 0)
			parts.push(`${count('revalidated', totals.revalidated)}, ${bytes(totals.revalidatedBytes)}`);
		if (totals.failed > 0) parts.push(count('failed', totals.failed));
		parts.push(count('active', totals.active));
		if (totals.notObserved > 0) parts.push(count('notObserved', totals.notObserved));
		return `${parts.join('. ')}.`;
	};

	const cardLabel = (card: SupplyCard): string => {
		const parts = [item(card.item), words.kinds[card.kind], words.states[card.state]];
		if (card.bytes !== null && card.bytes > 0) parts.push(bytes(card.bytes));
		if (card.store) parts.push(fillPhrase(words.card.store, { store: words.stores[card.store] }));
		if (card.reused > 0) parts.push(fillPhrase(words.card.reused, { count: card.reused }));
		if (card.work > 0) parts.push(count('work', card.work));
		if (card.edit) parts.push(fillPhrase(words.card.edit, { edit: words.edits[card.edit] }));
		parts.push(words.evidence[card.evidence].name);
		if (card.reason) parts.push(reason(card.reason));
		return parts.join(', ');
	};

	const changeRow = (change: SupplyChange): string[] => {
		const evidence = words.evidence[change.evidence].name;
		return [
			change.step,
			words.places[change.place].name,
			item(change.item),
			words.kinds[change.kind],
			words.states[change.change],
			change.bytes === null ? '—' : bytes(change.bytes),
			change.reason ? `${evidence}: ${reason(change.reason)}` : evidence,
		];
	};

	return { words, count, bytes, item, reason, stepTitle, summary, cardLabel, changeRow };
}

export type InspectorPhrases = ReturnType<typeof inspectorPhrases>;
