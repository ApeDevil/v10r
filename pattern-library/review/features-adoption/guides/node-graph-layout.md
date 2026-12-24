# Node graphs: adoption guide

Read `blank-project.md` first. For a layered graph take one file, `src/lib/components/viz/graph/dag/dag-layout.ts`, and its type.
Package: `d3-dag`. (`network` and `knowledge` need `d3-force`, `sankey` `d3-sankey`, `tree` `d3-hierarchy`.)
`DagGraph.svelte` brings zoom, theme, icons and tokens along; draw the SVG yourself.

**Import it lazily, also on the server.** A static import fails `vite build` with "Cannot destructure property 'mod' of 'threads.workerData'":
the package's solver mistakes SvelteKit's build worker for its own.

```ts
export async function layout(ids: string[], edges: [string, string][]) {
	if (ids.length === 0) return { width: 0, height: 0, nodes: [], links: [] };
	const { graphConnect, sugiyama } = await import('d3-dag');
	const dag = graphConnect().single(true)([...edges, ...ids.map((id): [string, string] => [id, id])]); // pairs of itself keep lone nodes
	const { width, height } = sugiyama().nodeSize([BOX.width, BOX.height]).gap([24, 48])(dag);
	return {
		width, height,
		nodes: [...dag.nodes()].map(({ data: id, x, y }) => ({ id, x, y })), // x and y are the middle of the box
		links: [...dag.links()].map(({ source, target, points }) => ({ from: source.data, to: target.data, points })),
	};
}
```

Call it in `+page.server.ts`: the graph is then in the HTML and the browser loads no layout code. `viz.md` says D3 needs the browser; that is true for
zoom and force, not here.

**Must hold**

1. This runs top to bottom. v10r swaps `x` and `y` and runs left to right; do not copy the swap.
2. Cut each line at the border of the boxes, and check that it starts at the source: d3-dag may turn a line around in a circle.
3. `<svg viewBox="0 0 width height">` with `width: 100%` and a `max-width`. v10r's component does not fit the graph to its box.
4. The SVG has a name but is not `role="img"` when its nodes can be chosen: that role hides them. Use `role="group"` and `aria-label`.
5. A node is `role="button"` with `tabindex="0"`, a name, Enter and Space, and a visible focus.
6. d3-dag draws a circle without complaint. Find it yourself (a walk with three colors) and say it in words; the same for an empty graph.
7. More than about 150 lines: `.decross(decrossDfs()).coord(coordGreedy())`, or the layout takes very long.

**Added from the retest, not tried by a worker again**

- Tried with `d3-dag` 1.3.0 and 2.0.0, the same calls. `viz.md` names 1.1.
- The points of a line run from middle to middle, with a bend at the height of every layer passed. Leave at the bottom middle of the upper box,
  arrive at the top middle of the lower one, and go straight down through each layer passed.
- v10r's arrowhead is measured for its own boxes; draw your own.
