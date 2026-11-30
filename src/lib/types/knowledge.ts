import type { GraphData, GraphEdge, GraphNode } from '#lib/components/viz/graph/_shared/types.ts';

export interface KnowledgeNode extends GraphNode {
	entityType: string;
	properties?: Record<string, unknown>;
}

export interface KnowledgeEdge extends GraphEdge {
	relationshipType: string;
	label?: string;
	properties?: Record<string, unknown>;
}

export interface KnowledgeData extends GraphData<KnowledgeNode, KnowledgeEdge> {
	entityTypes: string[];
	relationshipTypes: string[];
}
