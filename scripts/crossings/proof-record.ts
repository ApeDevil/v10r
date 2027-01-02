import type { TransportMeasurement } from './transport-proof.ts';

export type TransportProof = TransportMeasurement & {
	service: string;
	measuredAt: string;
	runtime: { node: string; openssl: string };
};

export function keepLatestProofs(
	earlier: readonly TransportProof[],
	measured: readonly TransportProof[],
): TransportProof[] {
	const measuredNow = new Set(measured.map(({ service }) => service));
	return [...earlier.filter(({ service }) => !measuredNow.has(service)), ...measured].sort((a, b) =>
		a.service.localeCompare(b.service),
	);
}

export function describeProof(proof: TransportProof): string {
	if (proof.result === 'not reachable') return `${proof.service}: not reachable (${proof.reason})`;
	if (!proof.ordinary) return `${proof.service}: ${proof.result} (the ordinary connection failed)`;
	const { tlsVersion, certificateKey, certificateIssuer } = proof.ordinary;
	return `${proof.service}: ${proof.result} (ordinary connection: ${tlsVersion}, certificate ${certificateKey}, issued by ${certificateIssuer})`;
}
