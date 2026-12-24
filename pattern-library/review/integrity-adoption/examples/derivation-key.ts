import { createHash } from 'node:crypto';

export interface SourceDocument {
	id: string;
	title: string;
	text: string;
}
export interface DigestRow {
	key: string | null;
	digest: string;
}
export interface DigestOptions {
	store: {
		get(id: string): Promise<DigestRow | null>;
		put(id: string, row: DigestRow): Promise<void>;
		remove(id: string): Promise<void>;
		ids(): Promise<string[]>;
	};
	transform: {
		name: string;
		version: string | number;
		run(input: { title: string; text: string; settings: object }): Promise<string>;
	};
	settings: object;
}

const sorted = (value: unknown): unknown =>
	Array.isArray(value)
		? value.map(sorted)
		: value && typeof value === 'object'
			? Object.entries(value)
					.sort(([a], [b]) => (a < b ? -1 : 1))
					.map(([name, inner]) => [name, sorted(inner)])
			: value;

export function openDigests({ store, transform, settings: given }: DigestOptions) {
	const settings = structuredClone(given);
	const settingsText = JSON.stringify([Array.isArray(settings), sorted(settings)]);
	const keyOf = ({ title, text }: SourceDocument) =>
		createHash('sha256')
			.update(JSON.stringify([transform.name, String(transform.version), title, text, settingsText]))
			.digest('hex');

	return {
		async sync(documents: SourceDocument[]) {
			const report = { made: [], kept: [], failed: [], removed: [] } as Record<
				'made' | 'kept' | 'failed' | 'removed',
				string[]
			>;
			const wanted = documents.map((document) => ({ ...document }));
			for (const document of wanted) {
				const { id, title, text } = document;
				const key = keyOf(document);
				if ((await store.get(id))?.key === key) {
					report.kept.push(id);
					continue;
				}
				let digest: string;
				try {
					digest = await transform.run({ title, text, settings: structuredClone(settings) });
				} catch {
					report.failed.push(id);
					continue;
				}
				await store.put(id, { key, digest });
				report.made.push(id);
			}
			const known = new Set(wanted.map(({ id }) => id));
			for (const id of await store.ids()) {
				if (known.has(id)) continue;
				await store.remove(id);
				report.removed.push(id);
			}
			return report;
		},
		async digest(document: SourceDocument) {
			const key = keyOf(document);
			const row = await store.get(document.id);
			return row?.key === key ? row.digest : null;
		},
	};
}
