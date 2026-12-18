declare module '@diffusionstudio/piper-wasm/build/piper_phonemize.js' {
	interface PiperPhonemizeOptions {
		print?: (line: string) => void;
		printErr?: (line: string) => void;
		wasmBinary?: Uint8Array;
		getPreloadedPackage?: (name: string, size: number) => ArrayBuffer;
	}
	export default function createPiperPhonemize(options?: PiperPhonemizeOptions): Promise<unknown>;
}

declare module 'virtual:espeak-ng-data/de' {
	const languageData: { url: string; bytes: number };
	export default languageData;
}
