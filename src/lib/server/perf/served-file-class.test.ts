import { describe, expect, it } from 'vitest';
import { classifyServedFile, fontFaces, fontViewBytes, inventoryByClass, type MeasuredFile } from './served-file-class';

const file = (path: string, decodedBytes: number, gzipBytes = 0): MeasuredFile => ({ path, decodedBytes, gzipBytes });

describe('served file class', () => {
	it('classifies every kind the built output serves, icons by their path', () => {
		expect(classifyServedFile('_app/immutable/assets/inter-latin-wght-normal.x.woff2')).toEqual({
			byteClass: 'font',
			encoding: 'identity',
			cache: 'immutable',
		});
		expect(classifyServedFile('favicon.svg').byteClass).toBe('icon');
		expect(classifyServedFile('icons/apple-touch-icon-180.png').byteClass).toBe('icon');
		expect(classifyServedFile('showcases/3d/product-browser/heat-pump.png').byteClass).toBe('image');
		expect(classifyServedFile('models/Fox.glb')).toMatchObject({ byteClass: 'model', encoding: 'unknown' });
		expect(classifyServedFile('_app/immutable/assets/espeak-ng-data-de.x.data')).toMatchObject({
			byteClass: 'model',
			encoding: 'unknown',
		});
		expect(classifyServedFile('api/search-index/en')).toMatchObject({ byteClass: 'data', encoding: 'gzip' });
		expect(classifyServedFile('de/cost-efficiency/__data.json')).toMatchObject({
			byteClass: 'data',
			cache: 'revalidated',
		});
		expect(classifyServedFile('docs/foundation/prd.md').byteClass).toBe('document');
		expect(classifyServedFile('_app/immutable/assets/manifold.x.wasm').byteClass).toBe('script');
	});

	it('fails on a served kind no class declares, rather than leaving it out of every ceiling', () => {
		expect(() => classifyServedFile('media/intro.mp4')).toThrow(/intro\.mp4/);
		expect(() => classifyServedFile('downloads/archive')).toThrow(/no extension/);
	});

	it('counts each file once, in one class, and keeps an unknown encoding unknown', () => {
		const inventory = inventoryByClass([
			file('index.html', 9000, 3000),
			file('models/Fox.glb', 5120),
			file('models/scene.gltf', 4096, 1024),
			file('_app/immutable/assets/a.woff2', 2048),
		]);
		expect(inventory.reduce((sum, line) => sum + line.files, 0)).toBe(4);
		const model = inventory.find((line) => line.byteClass === 'model');
		expect(model).toMatchObject({ files: 2, decodedKb: 9, encodedKb: null, transferKb: 6, revalidatedKb: 6 });
		expect(model?.largest).toEqual({ path: 'models/Fox.glb', transferKb: 5 });
		expect(inventory.find((line) => line.byteClass === 'font')).toMatchObject({ encodedKb: 2, immutableKb: 2 });
	});
});

describe('font view bound', () => {
	const css =
		'@font-face{font-family:Inter Variable;src:url(./inter-latin-wght-normal.a.woff2)format("woff2-variations")}' +
		'@font-face{font-family:Inter Variable;src:url(./inter-cyrillic-wght-normal.b.woff2)format("woff2-variations")}' +
		'@font-face{font-family:Mono Variable;src:url(data:font/woff2;base64,AAAA)format("woff2")}' +
		'@font-face{font-family:Inter Fallback;src:local("Arial")}';
	const sizes = new Map([
		['inter-latin-wght-normal.a.woff2', 40_000],
		['inter-cyrillic-wght-normal.b.woff2', 30_000],
	]);
	const styles = [{ name: 'T1', families: ['Inter Variable', 'Mono Variable'] }];

	it('reads only faces that fetch a file, with their subset', () => {
		expect(fontFaces(css).map((face) => face.subset)).toEqual(['latin', 'cyrillic']);
	});

	it('names the file alone, whether the stylesheet addresses it relatively or from the root', () => {
		const rule = (address: string) => `@font-face{font-family:Inter;src:url(${address}) format("woff2")}`;
		for (const address of [
			'./inter-latin-wght-normal.x.woff2',
			'/_app/immutable/assets/inter-latin-wght-normal.x.woff2',
		]) {
			expect(fontFaces(rule(address)).map((face) => face.file)).toEqual(['inter-latin-wght-normal.x.woff2']);
		}
	});

	it('takes the heaviest locale and grows when a style gains a face', () => {
		const subsets = { en: ['latin'], ru: ['latin', 'cyrillic'] };
		expect(fontViewBytes(fontFaces(css), sizes, styles, subsets)).toEqual({ bytes: 70_000, style: 'T1', locale: 'ru' });
		const heavier = new Map(sizes).set('inter-cyrillic-wght-normal.b.woff2', 90_000);
		expect(fontViewBytes(fontFaces(css), heavier, styles, subsets).bytes).toBe(130_000);
	});

	it('fails on a declared face the build does not carry', () => {
		expect(() => fontViewBytes(fontFaces(css), new Map(), styles, { en: ['latin'] })).toThrow(/inter-latin/);
	});
});
