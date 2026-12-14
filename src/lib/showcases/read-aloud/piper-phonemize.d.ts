declare module '@diffusionstudio/piper-wasm/build/piper_phonemize.js' {
	interface PiperPhonemizeOptions {
		print?: (line: string) => void;
		printErr?: (line: string) => void;
		locateFile?: (file: string, directory: string) => string;
	}
	export default function createPiperPhonemize(options?: PiperPhonemizeOptions): Promise<unknown>;
}

declare module 'virtual:espeak-ng-data/de' {
	const url: string;
	export default url;
}
