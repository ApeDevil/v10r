import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const FOLDER = new URL('./tasks/', import.meta.url);
const FROZEN_SHA256: Record<string, string> = {
	'audio-guide-model-spend.json': 'dc980cb7d71a6e1e5e36a99f07eb329e0f9a6ae66353e00cbdd01f5169c6d6e1',
	'bakery-packing-taps.json': '87a3008553f322d19d14e6015a209822c537210278fc7c48a4bffe56fb4a5f84',
	'booking-path-report.json': '03cc3e0dbf34efd07ee6dea2fef6d6c715bb4a3e79aba9f27943993a09db5c11',
	'dish-allergen-sheet.json': 'ac666c8ace221f58fbfa279c1b7439d90b472d4e04c62bcb8ed5d55018bf92b9',
	'ferry-assistant-release-check.json': 'e3d3a4637e450057745c8e5f5120abc2c4320eef05e788e93c864a4b4b627eb0',
	'keep-unfinished-inspections.json': 'a014bbfe33ed680b7572c5c961eefc58fb808b2d4421801b67e89afc7b5b311b',
	'lending-rules.json': 'ebc0692f03a05ea8093c80ac17a793008e7531cb8a90b50e7763f45102c9d3f6',
	'lending-starter-stock.json': '2f8105d5a0413c610629d02b2de80ea7c57ffaccfa1b17b84877a679d7556468',
	'museum-handset-walks.json': '2e0dae8c448e5e3b12e126e3c79c54bcaa7f8885d8a8b5f0baad6721f7a84222',
	'museum-visitor-languages.json': '035937132df39c40295c07233c661d953028e7f97f498d9c2937ff125db6a6dd',
	'pickup-messages.json': '9bd4a3b246d82d1e5326f3c92a2758333c1df74b88aa5d15d818a1211a046f47',
	'rental-pickup-sheet.json': '068f7faf7eedde4d9fd57fc6d16e65ee097c84261810c819af19b295c9035467',
	'share-boat-searches.json': '28581761b34db52333ea7c2188fec05950671c8dd1596f68eae2089663f1a9a5',
	'vet-letter-daily-allowance.json': '19038d48ed680e511bf8c6f3496bca4916fe07a59c36749aedab1f658db971f5',
};

describe('implementation accuracy tasks', () => {
	it('keeps every task byte-identical to the set the recorded runs used', () => {
		const actual = Object.fromEntries(
			readdirSync(FOLDER).map((file) => [
				file,
				createHash('sha256')
					.update(readFileSync(new URL(file, FOLDER)))
					.digest('hex'),
			]),
		);
		expect(actual).toEqual(FROZEN_SHA256);
	});
});
