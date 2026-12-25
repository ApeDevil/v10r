import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const FOLDER = new URL('./tasks/', import.meta.url);
const FROZEN_SHA256: Record<string, string> = {
	'audio-guide-model-spend.json': '788df9e2cc47f54f2a3fd96a5b551cbb2661516690cb2245f58882ab8472596d',
	'bakery-packing-taps.json': '5cf0ca169e57985f4410403845cdb4e07bf4068fa7e230d07c9fed35f541a6c4',
	'booking-path-report.json': 'c92172847a064b1ed15d986483a03331856bd398a033faa4efffbe5c920e689f',
	'dish-allergen-sheet.json': 'ad158b7fe3d70cc54c31a2d6e386d59107aeef3518cccc010f43738a7fc49c8d',
	'ferry-assistant-release-check.json': '90e2b957f219cd900c05e6e7bb73441f87c69716df50ee9946bf316e214451f2',
	'keep-unfinished-inspections.json': 'eba5b8d0d9a79bf225ff0b8a16eed4b544c79bb51e00ce1dda8b3eb7d20f81fb',
	'lending-rules.json': '3bbf52b71adeff4cfd5d46d05539b34b301fe7b37fa4401944173e61e387d8c4',
	'lending-starter-stock.json': '2a649d8e59c44bd63a3b24d3b2b507ab12177eaa27352f2e11e628222231bea1',
	'museum-handset-walks.json': 'be4623bfe744f3953e5150d469c3f30cf30f7fb0e9da8268d4654d1ffb44d6da',
	'museum-visitor-languages.json': 'd049dd274d2a125ec670c389f0156d465e7761fd6ec2efdb6f46af293f06569a',
	'pickup-messages.json': '7316bc38922d23083ef548de0673c3c9bca9d0e6b53e5fa8c047b6d4ea2702c1',
	'rental-pickup-sheet.json': 'ccf77ec87091ef937970edad561171a8458485c8fc7fe1e6779186dc57fdb779',
	'share-boat-searches.json': '75a29cd9472b8131b0f28170bf3765ed85fd02ccaceaa491989e9eaa558a58d7',
	'vet-letter-daily-allowance.json': '7626e488e447c8af144bcf19b7f91125eb5a7fc74fc73593e2b7bf4948a7e56f',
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
