import { describe, expect, it } from 'vitest';
import { type BuiltFile, filesReachedFrom, MAX_BYTES, withinLimit } from './offline-desk-files.ts';

const chunk = (fileName: string, parts: Partial<Extract<BuiltFile, { type: 'chunk' }>> = {}): BuiltFile => ({
	type: 'chunk',
	fileName,
	code: '',
	moduleIds: [],
	imports: [],
	dynamicImports: [],
	...parts,
});
const asset = (fileName: string, source = ''): BuiltFile => ({ type: 'asset', fileName, source });

const bundle = (...files: BuiltFile[]) => Object.fromEntries(files.map((file) => [file.fileName, file]));

const PAGE = '/src/page.svelte';

describe('filesReachedFrom', () => {
	it('follows imports, parts loaded later, styles and workers, and nothing the page never loads', () => {
		const files = filesReachedFrom(
			PAGE,
			bundle(
				chunk('js/page.js', {
					moduleIds: ['/repo/src/page.svelte'],
					imports: ['js/shared.js'],
					dynamicImports: ['js/editor.js', 'js/narration.js'],
				}),
				chunk('js/shared.js', { imports: ['js/page.js'] }),
				chunk('js/editor.js', {
					code: 'new Worker(new URL("/js/index.worker-a1.js", import.meta.url))',
					viteMetadata: { importedCss: new Set(['css/editor.css']), importedAssets: new Set() },
				}),
				chunk('js/narration.js', {
					facadeModuleId: '/repo/src/lib/read-aloud/narration.ts',
					imports: ['js/voices.js'],
				}),
				chunk('js/voices.js'),
				chunk('js/elsewhere.js', { imports: ['js/shared.js'] }),
				asset('css/editor.css', '@font-face{src:url(./inter.woff2)} .a{background:url(./dot.svg)}'),
				asset('css/dot.svg'),
				asset('css/inter.woff2'),
				asset('js/index.worker-a1.js'),
			),
		);
		expect(files).toEqual([
			'css/dot.svg',
			'css/editor.css',
			'js/editor.js',
			'js/index.worker-a1.js',
			'js/page.js',
			'js/shared.js',
		]);
	});

	it('stops the build when the list grows past its limit, and names what is large', () => {
		const files = bundle(asset('js/voice.wasm', 'x'.repeat(MAX_BYTES)), asset('js/page.js', 'x'));
		expect(() => withinLimit(['js/voice.wasm'], files)).not.toThrow();
		expect(() => withinLimit(['js/page.js', 'js/voice.wasm'], files)).toThrow('Largest: js/voice.wasm');
	});

	it('stops the build when the page is not in it', () => {
		expect(() => filesReachedFrom(PAGE, bundle(chunk('js/other.js')))).toThrow('no chunk');
	});
});
