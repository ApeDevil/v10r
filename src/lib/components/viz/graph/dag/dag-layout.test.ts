import * as d3Dag from 'd3-dag';
import { describe, expect, it } from 'vitest';
import { layoutDag } from './dag-layout';
import type { DagData } from './types';

const graph = (ids: string[], edges: Array<[string, string]>): DagData => ({
	nodes: ids.map((id) => ({ id })),
	edges: edges.map(([source, target]) => ({ source, target })),
});
const idsOf = (data: DagData) =>
	layoutDag(d3Dag, data)
		.nodes.map((node) => node.id)
		.sort();
const finite = (data: DagData) =>
	layoutDag(d3Dag, data).nodes.every((node) => Number.isFinite(node.x) && Number.isFinite(node.y));

describe('DAG layout', () => {
	it('places every layer to the right of the one it depends on', () => {
		const { nodes, links } = layoutDag(
			d3Dag,
			graph(
				['a', 'b', 'c'],
				[
					['a', 'b'],
					['b', 'c'],
					['a', 'c'],
				],
			),
		);
		const x = Object.fromEntries(nodes.map((node) => [node.id, node.x]));
		expect(x.a).toBeLessThan(x.b);
		expect(x.b).toBeLessThan(x.c);
		expect(nodes.map((node) => node.layer).sort()).toEqual([0, 1, 2]);
		expect(links).toHaveLength(3);
	});

	it('draws a node no edge touches, with or without edges elsewhere', () => {
		expect(idsOf(graph(['a', 'b', 'alone'], [['a', 'b']]))).toEqual(['a', 'alone', 'b']);
		expect(idsOf(graph(['only'], []))).toEqual(['only']);
		expect(layoutDag(d3Dag, graph([], []))).toEqual({ nodes: [], links: [] });
	});

	it('keeps the other edges when a node points at itself', () => {
		const { links } = layoutDag(
			d3Dag,
			graph(
				['a', 'b'],
				[
					['a', 'b'],
					['b', 'b'],
				],
			),
		);
		expect(links.map((link) => `${link.sourceId}>${link.targetId}`)).toEqual(['a>b']);
	});

	it('terminates on a cycle with every node and edge placed', () => {
		const cycle = graph(
			['a', 'b', 'c'],
			[
				['a', 'b'],
				['b', 'c'],
				['c', 'a'],
			],
		);
		expect(layoutDag(d3Dag, cycle).links).toHaveLength(3);
		expect(finite(cycle)).toBe(true);
	});

	it('draws both edges of a pair that point at each other', () => {
		const { links } = layoutDag(d3Dag, {
			nodes: [{ id: 'a' }, { id: 'b' }],
			edges: [
				{ source: 'a', target: 'b' },
				{ source: 'b', target: 'a' },
			],
		});
		expect(links).toHaveLength(2);
		for (const link of links) expect(link.points.length).toBeGreaterThan(1);
	});

	it('gives the same data the same picture', () => {
		const data = graph(
			['a', 'b', 'c', 'd'],
			[
				['a', 'c'],
				['b', 'c'],
				['b', 'd'],
			],
		);
		expect(layoutDag(d3Dag, data)).toEqual(layoutDag(d3Dag, data));
	});

	it('lays out a graph past the crossing-minimisation limit without that pass', () => {
		const ids = Array.from({ length: 150 }, (_, i) => `n${i}`);
		const edges = ids.slice(1).flatMap(
			(id, i): Array<[string, string]> => [
				[ids[Math.floor(i / 2)], id],
				[ids[(i * 7) % (i + 1)], id],
			],
		);
		const decrossTwoLayer = () => {
			throw new Error('crossing minimisation ran');
		};
		const large = graph(ids, edges);
		expect(layoutDag({ ...d3Dag, decrossTwoLayer } as typeof d3Dag, large).nodes).toHaveLength(150);
		expect(finite(large)).toBe(true);
	});
});
