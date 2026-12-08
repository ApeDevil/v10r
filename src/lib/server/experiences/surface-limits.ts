/**
 * Rate limits of the experimental, unauthenticated experiences surface — counted in process
 * memory only, never in Upstash. Why not the shared limiter every other route uses:
 *
 * - **Quota isolation.** Each shared-limiter check is an Upstash command, and the free quota is
 *   shared with sign-in, MCP and cron limiters. An anonymous surface that anyone can call would
 *   let a crawler spend that quota; when it runs out, *those* limiters fall back to local
 *   counting (2026-12-03). The experiment must not be able to degrade unrelated capabilities.
 * - **Nothing to protect but CPU.** Every call is a pure function over bundled data — no database,
 *   no outbound request, no stored state — so the bound that matters is work per instance, and a
 *   per-instance count bounds exactly that.
 * - **No fail-open path.** A local count has no remote dependency to time out or fail, so there is
 *   no moment when limiting silently stops (the shared limiter allows on an Upstash timeout).
 *
 * The cost: a caller spread over many instances gets the allowance once per instance. That is
 * bounded by the platform's concurrency, and a read-only answer costs milliseconds. GET routes are
 * additionally CDN-cacheable, so repeated reads of one state never reach a function at all.
 */
import { createLocalLimiter, type Limiter } from '#lib/server/http/rate-limit.ts';

export const EXPERIENCES_LIMITS = {
	/** MCP requests per client address (IPv6 by /64) per minute, per instance. */
	mcpPerClient: 60,
	/** MCP requests per minute across all callers, per instance. */
	mcpPerInstance: 600,
	/** State and picture reads per client per minute, per instance (cache misses only). */
	readsPerClient: 120,
	/** State and picture reads per minute across all callers, per instance. */
	readsPerInstance: 1200,
} as const;

export interface SurfaceGate {
	/** Admit one request from `client`: both its own and the instance-wide allowance must hold. */
	admit(client: string): Promise<{ success: boolean; reset: number }>;
}

function gate(perClient: Limiter, perInstance: Limiter): SurfaceGate {
	return {
		async admit(client) {
			const own = await perClient.limit(client);
			if (!own.success) return own;
			return perInstance.limit('all');
		},
	};
}

export const createMcpGate = (): SurfaceGate =>
	gate(
		createLocalLimiter(EXPERIENCES_LIMITS.mcpPerClient, '1 m'),
		createLocalLimiter(EXPERIENCES_LIMITS.mcpPerInstance, '1 m'),
	);

/**
 * The one gate in front of every anonymous experiences MCP distribution (Velociraptor and the
 * legacy experiences MCP). Shared, so adding an anonymous endpoint does not add an allowance: a
 * caller and an instance get `mcpPerClient` / `mcpPerInstance` across both together.
 */
export const anonymousMcpGate: SurfaceGate = createMcpGate();

export const createReadGate = (): SurfaceGate =>
	gate(
		createLocalLimiter(EXPERIENCES_LIMITS.readsPerClient, '1 m'),
		createLocalLimiter(EXPERIENCES_LIMITS.readsPerInstance, '1 m'),
	);

/**
 * Rejections are not logged one per request (a flood would become a log flood); this counts them
 * and yields one summary line at most once a minute.
 */
export function rejectionTally(write: (line: string) => void = console.warn, now: () => number = Date.now) {
	let count = 0;
	let since = now();
	return {
		note(surface: string) {
			count += 1;
			if (now() - since < 60_000) return;
			write(JSON.stringify({ tag: 'experiences.rate_limited', surface, rejected: count, windowMs: now() - since }));
			count = 0;
			since = now();
		},
	};
}
