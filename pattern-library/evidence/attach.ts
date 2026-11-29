/**
 * Attaching the verification projection to the registry (POE Slice 6). Every loader goes through
 * here — `load.ts` (off disk: the offline MCP, scripts, gates) and the app's static import
 * (`src/lib/server/patterns/registry.ts`) — so no reader can pair a registry with a projection made
 * from another version of it.
 *
 * Before attaching, the projection must:
 * - be the current format (`PROJECTION_FORMAT`);
 * - name the registry it was derived from (`registry`), and that digest must equal the digest of the
 *   registry being loaded (`registryDigest`, over the authored records only — never a circular digest);
 * - cover exactly the registry's records, each with a derived maturity.
 * A projection that fails any of these is NOT attached: the registry loads with `verificationRefused`
 * saying why, and every surface reads `unassessed` instead of a grade that belongs to other knowledge.
 *
 * The build-time gate (`patterns:evidence --check`) still decides whether the projection is current
 * for today's FILES; this decides whether it is about this REGISTRY. Server-side only (`node:crypto`
 * through `registry-digest.ts`); filesystem-free, so the offline MCP needs nothing but the two files.
 */
import { registryDigest } from '../registry-digest.ts';
import type { Registry } from '../schema.ts';
import { DERIVED_MATURITIES } from './derive-maturity.ts';
import { PROJECTION_FORMAT, type VerificationProjection } from './projection.ts';

/** Why `projection` does not belong to `registry`, or [] when it does. */
export function projectionProblems(registry: Registry, projection: unknown): string[] {
	if (typeof projection !== 'object' || projection === null) return ['the projection is not an object'];
	const p = projection as Partial<VerificationProjection>;
	const problems: string[] = [];
	if (p.format !== PROJECTION_FORMAT)
		problems.push(`projection format ${String(p.format)} is not ${PROJECTION_FORMAT}`);
	const digest = registryDigest(registry);
	if (p.registry !== digest) {
		problems.push(
			`the projection was derived from registry ${String(p.registry)}, not this registry (${digest}) — run \`bun run patterns:evidence --derive\``,
		);
	}
	const records = p.records && typeof p.records === 'object' ? p.records : {};
	const ids = new Set(registry.patterns.map((record) => record.id));
	const missing = [...ids].filter((id) => !(id in records));
	const extra = Object.keys(records).filter((id) => !ids.has(id));
	if (missing.length > 0)
		problems.push(`no derivation for ${missing.length} record(s): ${missing.slice(0, 5).join(', ')}`);
	if (extra.length > 0) problems.push(`derivations for records not in the registry: ${extra.slice(0, 5).join(', ')}`);
	const ungraded = Object.entries(records)
		.filter(
			([, entry]) => !(DERIVED_MATURITIES as readonly unknown[]).includes((entry as { maturity?: unknown })?.maturity),
		)
		.map(([id]) => id);
	if (ungraded.length > 0) problems.push(`no derived maturity for: ${ungraded.slice(0, 5).join(', ')}`);
	return problems;
}

/**
 * The registry as every reader sees it: the authored records with the generated projection attached
 * when it belongs to them, or with `verificationRefused` when it does not.
 */
export function withVerification(registry: Registry, projection: unknown): Registry {
	const problems = projectionProblems(registry, projection);
	if (problems.length > 0) {
		const { verification: _dropped, ...authored } = registry;
		return { ...authored, verificationRefused: problems };
	}
	return { ...registry, verification: projection as VerificationProjection };
}
