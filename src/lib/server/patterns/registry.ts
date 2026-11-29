/**
 * The pattern library as the app sees it.
 *
 * The registry is the product; `mcp/` (stdio) and `server/mcp/` (hosted HTTP) are two
 * transports over it, and the generated `/docs/pattern-library` pages are a third reader.
 * All of them share one type declaration in `$patterns/schema` — the app used to re-declare
 * `PatternRecord` here, which is the kind of copy that silently drifts.
 *
 * The JSON enters as a build-time static import (Vite inlines it): Vercel-safe, no runtime
 * filesystem access. This module is under `#lib/server`, so it never reaches a client bundle.
 */

import { withVerification } from '#patterns/evidence/attach.ts';
import projectionJson from '#patterns/evidence/verification-projection.json';
import registryJson from '#patterns/registry.json';
import { buildById, type PatternRecord, type RegCategory, type Registry } from '#patterns/schema.ts';

export type {
	PatternMaturity,
	PatternRecord,
	PatternTier,
	RefKind,
	RegCategory,
	RegGroup,
	Registry,
	RegRef,
} from '#patterns/schema.ts';

/**
 * The authored registry with the generated verification projection attached (derived maturity) —
 * only when the projection was derived from this registry (`attach.ts`); otherwise maturity reads
 * `unassessed` and `REGISTRY.verificationRefused` says why.
 */
export const REGISTRY = withVerification(registryJson as unknown as Registry, projectionJson);

export const PATTERNS: PatternRecord[] = REGISTRY.patterns;

export const CATEGORIES: RegCategory[] = REGISTRY.categories;

export const PATTERN_BY_ID: ReadonlyMap<string, PatternRecord> = buildById(REGISTRY);

/** Deep tier only — the records that carry invariants/emulation notes (excerpt allowlist, DAG, plans). */
export const DEEP_PATTERNS: PatternRecord[] = PATTERNS.filter((pattern) => pattern.tier === 'deep');
