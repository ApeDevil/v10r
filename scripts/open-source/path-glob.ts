export function matchesPathGlob(glob: string, path: string): boolean {
	const pattern = glob.replace(/\\(.)|\*\*|\*|[.+?^${}()|[\]\\]/g, (token, escaped?: string) => {
		if (escaped !== undefined) return escaped.replace(/[^\w/]/, '\\$&');
		if (token === '**') return '.*';
		if (token === '*') return '[^/]*';
		return `\\${token}`;
	});
	return new RegExp(`^${pattern}$`, 's').test(path);
}
