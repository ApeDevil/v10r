export interface InstalledPackage {
	name: string;
	path: string;
	needs: readonly string[];
}

export type PackageGraph = ReadonlyMap<string, InstalledPackage>;

export function resolvePackage(graph: PackageGraph, fromPath: string, name: string): string | null {
	let base = fromPath;
	while (base) {
		const nested = `${base}/node_modules/${name}`;
		if (graph.has(nested)) return nested;
		const parent = base.lastIndexOf('/node_modules/');
		base = parent === -1 ? '' : base.slice(0, parent);
	}
	const hoisted = `node_modules/${name}`;
	return graph.has(hoisted) ? hoisted : null;
}

export function reachablePackages(graph: PackageGraph, roots: Iterable<string>): Set<string> {
	const reached = new Set<string>();
	const pending: string[] = [];
	for (const name of roots) {
		const path = resolvePackage(graph, '', name);
		if (path) pending.push(path);
	}
	while (pending.length > 0) {
		const path = pending.pop() as string;
		if (reached.has(path)) continue;
		reached.add(path);
		for (const need of graph.get(path)?.needs ?? []) {
			const next = resolvePackage(graph, path, need);
			if (next) pending.push(next);
		}
	}
	return reached;
}

export function removablePackages(
	graph: PackageGraph,
	roots: readonly string[],
	candidates: readonly string[],
): Set<string> {
	const kept = reachablePackages(
		graph,
		roots.filter((root) => !candidates.includes(root)),
	);
	return new Set([...reachablePackages(graph, candidates)].filter((path) => !kept.has(path)));
}

export function packagePathOf(filePath: string): string | null {
	const start = filePath.indexOf('node_modules/');
	if (start === -1) return null;
	const inside = filePath.slice(start);
	const last = inside.lastIndexOf('node_modules/') + 'node_modules/'.length;
	const [scope, name] = inside.slice(last).split('/');
	return inside.slice(0, last) + (scope.startsWith('@') ? `${scope}/${name}` : scope);
}
