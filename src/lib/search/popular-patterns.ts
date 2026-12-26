import type { SearchRecord } from './types';

/** The pattern records an empty search suggests, in this order. */
export const POPULAR_PATTERNS = [
	'multi-client-core',
	'component-system',
	'passwordless-auth',
	'schema-validated-forms',
	'layered-rag',
	'static-delivery',
].map((id) => `/docs/pattern-library/${id}`);

export function popularPatterns(records: readonly SearchRecord[]): SearchRecord[] {
	return POPULAR_PATTERNS.flatMap((path) => records.find((record) => record.path === path) ?? []);
}
