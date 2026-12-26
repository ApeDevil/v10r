import type { CropFrame, EmbedOk } from '#lib/schemas/showcase/image-kit.ts';
import { SAMPLE_IMAGE } from '../sample-image';

const crops: CropFrame[] = [
	{ ratio: '1:1', rect: { left: 259, top: 0, width: 765, height: 765 }, fallback: false },
	{ ratio: '16:9', rect: { left: 0, top: 189, width: 1024, height: 576 }, fallback: false },
	{ ratio: '9:16', rect: { left: 560, top: 0, width: 430, height: 765 }, fallback: false },
];

const embed: EmbedOk = {
	ok: true,
	model: 'gemini-embedding-001',
	modality: 'text',
	dimensions: 1536,
	sourceText: SAMPLE_IMAGE.caption,
	l2Norm: 1,
	vector: null,
	neighbors: [
		{ label: 'Product', similarity: 0.64 },
		{ label: 'City street', similarity: 0.57 },
		{ label: 'Landscape', similarity: 0.55 },
		{ label: 'Food', similarity: 0.54 },
		{ label: 'Portrait', similarity: 0.52 },
	],
};

const { title, caption, altText, keywords } = SAMPLE_IMAGE;

export const SAMPLE_RUN = {
	fields: { title, caption, altText, keywords, category: 'photo' },
	image: SAMPLE_IMAGE,
	crops,
	cropNote: 'the corner sofa',
	embed,
};
