/** Documents the site gives no page, in the /docs routes, the search, llms.txt or the retrieval corpus. */
const DOCUMENTS_WITHOUT_PAGES = ['docs/blueprint/blog.md', 'docs/stack/vendors.md'];

/** Plans, audits, inventories and progress records: they stay in the repository, and links to them open on GitHub. */
const WORKING_PAPERS = [
	'docs/blueprint/ai/ai-sdk-v7.md',
	'docs/blueprint/ai/rag-roadmap.md',
	'docs/blueprint/analytics/cost-attribution-census.md',
	'docs/blueprint/analytics/post-deployment-baseline.md',
	'docs/blueprint/analytics/privacy-semantics-assessment.md',
	'docs/blueprint/analytics/whole-system-verification.md',
	'docs/blueprint/architecture-engineering/plan.md',
	'docs/blueprint/architecture-engineering/research.md',
	'docs/blueprint/architecture/agentic-architecture/decision-record.md',
	'docs/blueprint/architecture/agentic-architecture/matrix.md',
	'docs/blueprint/architecture/agentic-architecture/plan.md',
	'docs/blueprint/architecture/agentic-architecture/process.md',
	'docs/blueprint/architecture/agentic-architecture/verification.md',
	'docs/blueprint/architecture/domain-lexicon/atlas.md',
	'docs/blueprint/architecture/domain-lexicon/discovery.md',
	'docs/blueprint/architecture/domain-lexicon/evaluation.md',
	'docs/blueprint/architecture/domain-lexicon/inventory.md',
	'docs/blueprint/architecture/domain-lexicon/mcp.md',
	'docs/blueprint/architecture/domain-lexicon/plan.md',
	'docs/blueprint/architecture/domain-lexicon/registry.md',
	'docs/blueprint/architecture/domain-lexicon/research.md',
	'docs/blueprint/code-garden/hotspot-review.md',
	'docs/blueprint/code-garden/knip-triage.md',
	'docs/blueprint/code-garden/research.md',
	'docs/blueprint/dynamic-attributes/plan.md',
	'docs/blueprint/dynamic-attributes/research.md',
	'docs/blueprint/experiences/anonymous-mcp-app.md',
	'docs/blueprint/experiences/connectionless-3d-glyph.md',
	'docs/blueprint/experiences/connectionless-product-browser-3d.md',
	'docs/blueprint/experiences/connectionless-product-browser.md',
	'docs/blueprint/experiences/mcp-distributions.md',
	'docs/blueprint/experiences/portable-glyph-experience.md',
	'docs/blueprint/experiences/reference-experiences.md',
	'docs/blueprint/ontology-atlas/progressive-introduction.md',
	'docs/blueprint/ontology-atlas/research.md',
	'docs/blueprint/velocity/coverage.md',
	'docs/foundation/cost-exposure-inventory.md',
	'docs/stack/ops/production-acceptance.md',
	'docs/stack/ops/provider-governance.md',
];

export const UNPUBLISHED_DOCS: ReadonlySet<string> = new Set([...DOCUMENTS_WITHOUT_PAGES, ...WORKING_PAPERS]);

/** Folders without pages: guides, files to copy into other repositories, and working papers kept together. */
export const UNPUBLISHED_PREFIXES: readonly string[] = [
	'docs/guides/',
	'docs/blueprint/desk/',
	'docs/blueprint/feedback/',
	'docs/blueprint/open-source/templates/',
	'docs/blueprint/architecture/mcp-evolution/',
	'docs/blueprint/architecture/pattern-ontology-engineering/',
];

export function isUnpublishedDoc(sourcePath: string): boolean {
	return UNPUBLISHED_DOCS.has(sourcePath) || UNPUBLISHED_PREFIXES.some((prefix) => sourcePath.startsWith(prefix));
}
