import type { KnowledgeData, KnowledgeEdge, KnowledgeNode } from '#lib/types/knowledge.ts';

// Neo4j HTTP response shapes

export interface Neo4jNodeRecord {
	elementId: string;
	labels: string[];
	properties: Record<string, unknown>;
}

export interface Neo4jRelRecord {
	elementId: string;
	startNodeElementId: string;
	endNodeElementId: string;
	type: string;
	properties: Record<string, unknown>;
}

/**
 * Transform raw Neo4j node/relationship records into KnowledgeData
 * for the KnowledgeGraph visualization component.
 */
export function toKnowledgeData(nodes: Neo4jNodeRecord[], relationships: Neo4jRelRecord[]): KnowledgeData {
	const resolveEntityType = (n: Neo4jNodeRecord): string =>
		(typeof n.properties.type === 'string' && n.properties.type) || n.labels[0];

	const entityTypes = [...new Set(nodes.map(resolveEntityType))].sort();
	// A relationship's semantic type (`builds`, `funds`) is its identity; the Neo4j type
	// (`RELATED_TO`) only says it is a relationship. Fall back to it when no semantic type exists.
	const resolveRelationshipType = (r: Neo4jRelRecord): string =>
		(typeof r.properties.type === 'string' && r.properties.type) || r.type;
	const relationshipTypes = [...new Set(relationships.map(resolveRelationshipType))].sort();

	const knowledgeNodes: KnowledgeNode[] = nodes.map((n) => ({
		id: n.elementId,
		label: (n.properties.name as string) ?? n.elementId,
		entityType: resolveEntityType(n),
		properties: n.properties,
	}));

	const knowledgeEdges: KnowledgeEdge[] = relationships.map((r) => ({
		source: r.startNodeElementId,
		target: r.endNodeElementId,
		relationshipType: resolveRelationshipType(r),
		label: resolveRelationshipType(r),
		properties: r.properties,
	}));

	return { nodes: knowledgeNodes, edges: knowledgeEdges, entityTypes, relationshipTypes };
}
