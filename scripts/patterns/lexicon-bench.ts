import lexiconJson from '../../pattern-library/lexicon.json';
import type { Lexicon } from '../../pattern-library/lexicon.ts';
import { RESOLUTION_CASES } from '../../pattern-library/lexicon-resolver.fixtures.ts';
import { compileLexicon, RESOLUTION_BOUNDS, resolveTerms } from '../../pattern-library/lexicon-resolver.ts';
import { loadRegistry } from '../../pattern-library/load.ts';

const ROUNDS = 200;
const { registry, error } = loadRegistry();
if (!registry) throw new Error(error ?? 'registry did not load');
const lexicon = lexiconJson as Lexicon;

const compileStarted = performance.now();
const index = compileLexicon(lexicon, registry);
const compileMs = performance.now() - compileStarted;

const corpus = [
	...RESOLUTION_CASES.map((fixtureCase) => fixtureCase.request),
	'throttle login attempts and add 2fa to the sign up form',
	'Ratenbegrenzung und Übersetzung für die Anmeldung',
	'ограничение скорости, перевод и вход без пароля',
	'we need object storage but not webauthn or passkeys',
	'rate-limiting with redis, a cron job and s3 backups',
	'token '.repeat(RESOLUTION_BOUNDS.maxTokens).trim(),
	'x'.repeat(RESOLUTION_BOUNDS.maxInputChars),
	Array.from({ length: RESOLUTION_BOUNDS.maxTokens }, (_, at) => (at % 2 ? 'rate' : 'limiting')).join('-'),
];

const samples: number[] = [];
let largestPayload = 0;
for (let round = 0; round < ROUNDS; round++)
	for (const request of corpus) {
		const started = performance.now();
		const result = resolveTerms(request, index);
		samples.push(performance.now() - started);
		if (round === 0) largestPayload = Math.max(largestPayload, JSON.stringify(result).length);
	}
samples.sort((a, b) => a - b);
const at = (share: number) => samples[Math.min(samples.length - 1, Math.floor(samples.length * share))];

console.log(
	JSON.stringify(
		{
			records: registry.patterns.length,
			phraseKeys: index.phrases.size,
			compileMs: Number(compileMs.toFixed(2)),
			requests: samples.length,
			medianMs: Number(at(0.5).toFixed(4)),
			p95Ms: Number(at(0.95).toFixed(4)),
			maxMs: Number(samples[samples.length - 1].toFixed(4)),
			largestPayloadBytes: largestPayload,
		},
		null,
		2,
	),
);
