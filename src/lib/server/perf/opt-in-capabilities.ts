export interface OptInCapability {
	name: string;
	loadedWhen: string;
	files: readonly RegExp[];
	edgeRulePath: string;
}

export const OPT_IN_CAPABILITIES: readonly OptInCapability[] = [
	{
		name: 'provisioned-voice-runtime',
		loadedWhen:
			'the reader agrees to download the neural voice on /showcases/read-aloud, or opens a voice kept in this browser',
		files: [
			/^_app\/immutable\/workers\/assets\/ort-wasm-simd-threaded-[\w-]+\.wasm$/,
			/^_app\/immutable\/workers\/assets\/piper_phonemize-[\w-]+\.wasm$/,
			/^_app\/immutable\/assets\/espeak-ng-data-de\.[\w-]+\.data$/,
			/^_app\/immutable\/workers\/synthesis\.worker-[\w-]+\.js$/,
		],
		edgeRulePath:
			'^/_app/immutable/(workers/assets/(ort-wasm-simd-threaded|piper_phonemize)-|assets/espeak-ng-data-de\\.|workers/synthesis\\.worker-)',
	},
];

export function optInCapabilityOf(path: string): string | null {
	const relative = path.replace(/^\/+/, '');
	return OPT_IN_CAPABILITIES.find((capability) => capability.files.some((file) => file.test(relative)))?.name ?? null;
}

export function partlyShippedCapabilities(paths: readonly string[]): string[] {
	const relative = paths.map((path) => path.replace(/^\/+/, ''));
	return OPT_IN_CAPABILITIES.filter((capability) => {
		const shipped = capability.files.filter((file) => relative.some((path) => file.test(path))).length;
		return shipped > 0 && shipped < capability.files.length;
	}).map((capability) => capability.name);
}
