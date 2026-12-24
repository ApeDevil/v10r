import type { DagData } from './types';

export interface DagLayoutNode {
	id: string;
	label?: string;
	group?: string;
	x: number;
	y: number;
	layer: number;
}

export interface DagLayoutLink {
	sourceId: string;
	targetId: string;
	points: Array<{ x: number; y: number }>;
}

const MAX_EDGES_FOR_CROSSING_MINIMISATION = 150;

export function layoutDag(
	{ sugiyama, graphConnect, decrossDfs, coordGreedy }: typeof import('d3-dag'),
	data: DagData,
): { nodes: DagLayoutNode[]; links: DagLayoutLink[] } {
	if (data.nodes.length === 0) return { nodes: [], links: [] };

	const links = data.edges.filter((edge) => edge.source !== edge.target);
	const dag = graphConnect().single(true)([
		...links.map((edge): [string, string] => [edge.source, edge.target]),
		...data.nodes.map((node): [string, string] => [node.id, node.id]),
	]);

	const layered = sugiyama().nodeSize([80, 40]).gap([40, 80]);
	if (links.length > MAX_EDGES_FOR_CROSSING_MINIMISATION) {
		layered.decross(decrossDfs()).coord(coordGreedy())(dag);
	} else {
		layered(dag);
	}

	const nodeById = new Map(data.nodes.map((node) => [node.id, node]));
	const laidOut = [...dag.nodes()];
	const layers = [...new Set(laidOut.map((node) => node.y))].sort((a, b) => a - b);

	return {
		nodes: laidOut.map(({ data: id, x, y }) => ({
			id,
			label: nodeById.get(id)?.label ?? id,
			group: nodeById.get(id)?.group,
			x: y,
			y: x,
			layer: layers.indexOf(y),
		})),
		links: [...dag.links()].map((link) => ({
			sourceId: link.source.data,
			targetId: link.target.data,
			points: (link.points.length > 1 ? link.points : [link.source, link.target].map(({ x, y }) => [x, y])).map(
				([x, y]) => ({ x: y, y: x }),
			),
		})),
	};
}
