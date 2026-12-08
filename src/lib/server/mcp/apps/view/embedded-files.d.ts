/**
 * Files a View embeds at build time (`scripts/mcp/build-app-views.ts`): `embed-text:<path>` is the
 * file's text, `embed-base64:<path>` its bytes in base64, the path relative to the repo root.
 */
declare module 'embed-text:*' {
	const text: string;
	export default text;
}
declare module 'embed-base64:*' {
	const base64: string;
	export default base64;
}
