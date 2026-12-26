/**
 * Lifting parts out of a canonical Markdown page so a public page can lay them out without writing
 * them a second time (`cost-discipline.ts`, `self-expressive-doctrine.ts`). The readers built on these
 * throw when the page no longer has the shape they expect, so a page that disagrees with its source
 * fails the build instead of shipping.
 */

/** The text of one `## ` section, without its heading; '' when the heading is not there. */
export function markdownSection(markdown: string, heading: string): string {
	const start = markdown.indexOf(`\n## ${heading}\n`);
	if (start < 0) return '';
	const body = markdown.slice(start + heading.length + 5);
	const end = body.search(/\n## /);
	return end < 0 ? body : body.slice(0, end);
}

/** Markdown links, inline code, strong and emphasis read as plain text; whitespace collapsed. */
export function plainText(text: string): string {
	return text
		.replace(/\[([^\]]+)\]\([^()\s]+\)/g, '$1')
		.replace(/`([^`]*)`/g, '$1')
		.replace(/\*\*([^*]*)\*\*/g, '$1')
		.replace(/\*([^*\s][^*]*)\*/g, '$1')
		.replace(/\s+/g, ' ')
		.trim();
}

/** The rows of the first table in `body` that starts with `header`, as raw trimmed cells (Markdown kept). */
export function markdownTable(body: string, header: string): string[][] {
	const start = body.indexOf(header);
	if (start < 0) return [];
	const lines = body.slice(start).split('\n');
	const end = lines.findIndex((line) => !line.startsWith('|'));
	return lines.slice(2, end < 0 ? undefined : end).map((line) =>
		line
			.slice(1, -1)
			.split('|')
			.map((cell) => cell.trim()),
	);
}
