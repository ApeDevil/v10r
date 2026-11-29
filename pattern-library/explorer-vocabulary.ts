/**
 * The Pattern Explorer's vocabulary: its perspective ids with their labels and questions, and the
 * evidence states a check is shown in. A dependency-free leaf, so the MCP App View can name the
 * perspectives exactly as the human explorer does without bundling the projections
 * (`explorer-perspectives.ts` re-exports it).
 */

export const EXPLORER_PERSPECTIVES = ['taxonomy', 'composition', 'dependencies', 'evidence', 'adoption'] as const;
export type ExplorerPerspective = (typeof EXPLORER_PERSPECTIVES)[number];

/** How each perspective is named and what it answers, the same on every surface. */
export const PERSPECTIVE_TEXT: Record<ExplorerPerspective, { label: string; question: string }> = {
	taxonomy: { label: 'Taxonomy', question: 'What is it, and where is it filed? Navigation only, never a dependency.' },
	composition: { label: 'Composition', question: 'What is it made of, what contains it, what is it a kind of?' },
	dependencies: { label: 'Dependencies', question: 'What must exist before it, and what only gives context?' },
	evidence: { label: 'Evidence', question: 'What has been shown, by which executed checks, and what has not?' },
	adoption: { label: 'Adoption', question: 'What would adopting it build, in which order, needing what?' },
};

/** How one evidence check is shown: a gap (unverified, not executed, unavailable) is never a failure. */
export const EVIDENCE_STATES = [
	'verified',
	'partial',
	'unverified',
	'failing',
	'stale',
	'not-executed',
	'unavailable',
] as const;
export type EvidenceState = (typeof EVIDENCE_STATES)[number];
