import type {
	FieldProvenance,
	ImageAnalysis,
	ImageMetadataOutput,
	MetadataFieldKey,
} from '#lib/schemas/image-metadata.ts';

type AttributedFields = Pick<ImageMetadataOutput, MetadataFieldKey>;

const sameText = (saved: string, proposed: string | null) => saved.length > 0 && saved === proposed?.trim();

const sameKeywords = (saved: string[], proposed: string[]) => {
	const [a, b] = [normalizeKeywords(saved), normalizeKeywords(proposed)].map((list) => list.sort().join('\n'));
	return a.length > 0 && a === b;
};

/**
 * The browser says who wrote each field; the stored proposals can contradict it. Text identical to
 * what the model proposed is an `ai-draft` whatever the form claims. A category is one of a few
 * words, so equality proves nothing there and the claim stands.
 */
export function attributeFields(
	saved: AttributedFields,
	proposals: ImageAnalysis[],
	claimed: FieldProvenance,
): FieldProvenance {
	const attributed: FieldProvenance = { ...claimed };
	for (const field of ['title', 'caption', 'altText'] as const) {
		if (saved[field].length === 0) attributed[field] = 'empty';
		else if (proposals.some((proposal) => sameText(saved[field], proposal[field]))) attributed[field] = 'ai-draft';
	}
	if (normalizeKeywords(saved.keywords).length === 0) attributed.keywords = 'empty';
	else if (proposals.some((proposal) => sameKeywords(saved.keywords, proposal.keywords)))
		attributed.keywords = 'ai-draft';
	return attributed;
}

export function normalizeKeywords(keywords: string[]): string[] {
	return [...new Set(keywords.map((keyword) => keyword.trim().toLowerCase()).filter(Boolean))];
}
