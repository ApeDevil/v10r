/**
 * The pattern library — this project's product surface, served three ways.
 *
 * `registry.ts` owns the data (one static import of `$patterns/registry.json`),
 * `catalog.ts` projects it for the live `/docs/pattern-library` hub, and `render.ts`
 * generates the committed Markdown pages. The hosted MCP (`server/mcp/patterns/`) and
 * the AI `search_pattern_library` tool read through this barrel.
 */
export {
	AGENT_SKILLS_DISCOVERY_PATH,
	AGENT_SKILLS_DISCOVERY_SCHEMA,
	type AgentSkillDiscovery,
	type AgentSkillDiscoveryEntry,
	buildAgentSkillDiscovery,
	servedAgentSkillDiscovery,
} from './agent-skill-discovery';
export { buildCatalog, type Catalog, type CatalogCategory, type CatalogGroup, type CatalogPattern } from './catalog';
export { type PrincipleDoc, type PrincipleReference, type PrincipleView, principleView } from './principle-view';
export {
	CATEGORIES,
	DEEP_PATTERNS,
	PATTERN_BY_ID,
	PATTERNS,
	type PatternMaturity,
	type PatternRecord,
	type PatternTier,
	REGISTRY,
	type RefKind,
	type RegCategory,
	type RegGroup,
	type Registry,
	type RegRef,
} from './registry';
export {
	anchorFor,
	docsUrlFor,
	frontmatterDescription,
	PATTERN_PAGES_DIR,
	README_MARKER_END,
	README_MARKER_START,
	type RenderOpts,
	renderPatternPage,
	renderPatternsHub,
	renderReadmeIndex,
} from './render';
export { patternsShownAt, type ShownPattern, showcasePage, showcasePages } from './shown-at';
