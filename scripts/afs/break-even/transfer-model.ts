import { NETWORK_PROFILES, type NetworkProfile } from './matrix.ts';

export interface ModelCoefficients {
	evalMsPerDecodedKb: number;
	fixedStartupMs: number;
	gzipRatio: number;
}

export interface ModelInput {
	profile: NetworkProfile;
	available: number;
	used: number;
	featureBytes: number;
	sharedFraction: number;
	contextSize: number;
}

export interface ModelPrediction {
	eagerReadyMs: number;
	lazyReadyMs: number;
	eagerInitialBytes: number;
	lazyInitialBytes: number;
	lazyFirstUseMs: number;
	eagerSessionWaitMs: number;
	lazySessionWaitMs: number;
}

const STARTUP_ROUND_TRIPS = 3;

export function fitLine(points: readonly { x: number; y: number }[]): { slope: number; intercept: number } {
	const n = points.length;
	if (n < 2) return { slope: 0, intercept: points[0]?.y ?? 0 };
	const meanX = points.reduce((sum, p) => sum + p.x, 0) / n;
	const meanY = points.reduce((sum, p) => sum + p.y, 0) / n;
	const covariance = points.reduce((sum, p) => sum + (p.x - meanX) * (p.y - meanY), 0);
	const variance = points.reduce((sum, p) => sum + (p.x - meanX) ** 2, 0);
	const slope = variance === 0 ? 0 : covariance / variance;
	return { slope, intercept: meanY - slope * meanX };
}

function bytesPerMs(profile: NetworkProfile): number {
	const kbps = NETWORK_PROFILES[profile].downloadKbps;
	return kbps === 0 ? Number.POSITIVE_INFINITY : (kbps * 1000) / 8 / 1000;
}

export function predict(input: ModelInput, coefficients: ModelCoefficients): ModelPrediction {
	const profile = NETWORK_PROFILES[input.profile];
	const bandwidth = bytesPerMs(input.profile);
	const rtt = profile.latencyMs;
	const cpu = profile.cpuRate;
	const contexts = Math.ceil(input.available / input.contextSize);
	const libraryBytes = input.featureBytes * input.sharedFraction;
	const ownBytes = input.featureBytes - libraryBytes;
	const allDecoded = input.available * ownBytes + contexts * libraryBytes;
	const usedContexts = Math.ceil(input.used / input.contextSize);
	const transferTime = (decoded: number) => (decoded * coefficients.gzipRatio) / bandwidth;
	const evalTime = (decoded: number) => (decoded / 1000) * coefficients.evalMsPerDecodedKb * cpu;
	const fixed = coefficients.fixedStartupMs * cpu;
	const eagerReadyMs = STARTUP_ROUND_TRIPS * rtt + fixed + transferTime(allDecoded) + evalTime(allDecoded);
	const lazyReadyMs = STARTUP_ROUND_TRIPS * rtt + fixed;
	const waterfall = libraryBytes > 0 ? 2 : 1;
	const lazyFirstUseMs = waterfall * rtt + transferTime(ownBytes + libraryBytes) + evalTime(ownBytes + libraryBytes);
	const lazyFirstUses =
		input.used * (rtt + transferTime(ownBytes) + evalTime(ownBytes)) +
		usedContexts * (libraryBytes > 0 ? rtt + transferTime(libraryBytes) + evalTime(libraryBytes) : 0);
	return {
		eagerReadyMs,
		lazyReadyMs,
		eagerInitialBytes: allDecoded * coefficients.gzipRatio,
		lazyInitialBytes: 0,
		lazyFirstUseMs,
		eagerSessionWaitMs: eagerReadyMs,
		lazySessionWaitMs: lazyReadyMs + lazyFirstUses,
	};
}

export function breakEvenUnusedDecodedBytes(
	profile: NetworkProfile,
	extraRequests: number,
	coefficients: ModelCoefficients,
): number {
	const { latencyMs, cpuRate } = NETWORK_PROFILES[profile];
	const perByteMs = coefficients.gzipRatio / bytesPerMs(profile) + (coefficients.evalMsPerDecodedKb * cpuRate) / 1000;
	return perByteMs === 0 ? Number.POSITIVE_INFINITY : (extraRequests * latencyMs) / perByteMs;
}
