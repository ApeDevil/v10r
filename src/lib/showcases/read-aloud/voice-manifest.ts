export const PROVISIONED_VOICE_HOSTS = [
	'huggingface.co',
	'cas-bridge.xethub.hf.co',
	'cdn-lfs.hf.co',
	'cdn-lfs-us-1.hf.co',
] as const;

export const SOURCE_HOST = 'api.github.com' as const;

export interface VoiceArtifact {
	role: 'model' | 'config';
	url: string;
	sha256: string | null;
	bytes: { expected: number | null; max: number };
	shownSize: string;
}

export interface ProvisionedVoice {
	id: string;
	name: string;
	language: string;
	sampleRate: number;
	quality: 'medium';
	provider: string;
	repository: string;
	revision: string;
	license: { id: 'CC0-1.0'; url: string };
	lineage: string;
	attribution: string;
	model: VoiceArtifact;
	config: VoiceArtifact;
	checkedOn: string;
}

const REPOSITORY = 'https://huggingface.co/Thorsten-Voice/Piper-Thorsten-CC0';
const REVISION = 'ea07559a7ffa08b446227ddd59f71bc22d919493';

export const THORSTEN_CC0: ProvisionedVoice = {
	id: 'de_DE-thorsten_cc0-medium',
	name: 'Thorsten (CC0)',
	language: 'de',
	sampleRate: 22050,
	quality: 'medium',
	provider: 'Hugging Face',
	repository: REPOSITORY,
	revision: REVISION,
	license: { id: 'CC0-1.0', url: 'https://creativecommons.org/publicdomain/zero/1.0/' },
	lineage:
		'Piper-Scratch, then Piper-Base, then fine-tuned on Thorsten-Voice 2022.10 (about 9.7 h of one speaker, CC0); no third-party checkpoint in its history, as its model card states',
	attribution: 'Thorsten Müller (Thorsten-Voice), Piper',
	model: {
		role: 'model',
		url: `${REPOSITORY}/resolve/${REVISION}/onnx/de_DE-thorsten_cc0-medium.onnx`,
		sha256: '3fb6d89734bba7b995e398955722a1aae8ccd237bf64ed67f5256f79300fb62f',
		bytes: { expected: null, max: 64_000_000 },
		shownSize: '63.5 MB',
	},
	config: {
		role: 'config',
		url: `${REPOSITORY}/resolve/${REVISION}/onnx/de_DE-thorsten_cc0-medium.onnx.json`,
		sha256: null,
		bytes: { expected: null, max: 16_384 },
		shownSize: '5 kB',
	},
	checkedOn: '2026-12-14',
};

export const RUNTIME_SHOWN_SIZE = '16 MB';

export const RUNTIME_FILE_MAX = { runtime: 16_000_000, phonemizer: 1_000_000, language: 1_000_000 } as const;
