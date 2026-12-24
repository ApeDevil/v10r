/** Documents the site gives no page, in the /docs routes or the retrieval corpus. */
export const UNPUBLISHED_DOCS: ReadonlySet<string> = new Set(['docs/blueprint/blog.md', 'docs/stack/vendors.md']);

/** Path prefixes without pages (process notes, guides). */
export const UNPUBLISHED_PREFIXES: readonly string[] = ['docs/guides/', 'docs/blueprint/desk/'];

export function isUnpublishedDoc(sourcePath: string): boolean {
	return UNPUBLISHED_DOCS.has(sourcePath) || UNPUBLISHED_PREFIXES.some((prefix) => sourcePath.startsWith(prefix));
}
