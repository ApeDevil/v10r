/**
 * The WebMCP imperative API (`document.modelContext`, W3C Web Machine Learning CG draft): the
 * slice v10r uses, and its feature detection. Kept apart from the adapters that publish through
 * it, so a page that publishes its own site tools does not pull in the client-action catalogue.
 *
 * Detection, never a polyfill: a browser without WebMCP runs exactly the code it ran before.
 */

export interface WebMcpModelContext {
	registerTool(
		tool: {
			name: string;
			title?: string;
			description: string;
			inputSchema: unknown;
			annotations?: { readOnlyHint?: boolean; untrustedContentHint?: boolean; consequentialHint?: boolean };
			execute: (input: unknown, options?: { signal?: AbortSignal }) => Promise<unknown>;
		},
		options?: { signal?: AbortSignal },
	): unknown;
}

/**
 * Register one tool. Chrome 151 made `registerTool` return a promise and older builds throw, so a
 * refused registration arrives either way; `onRefused` lets the publisher take its claim back.
 */
export function registerModelContextTool(
	context: WebMcpModelContext,
	tool: Parameters<WebMcpModelContext['registerTool']>[0],
	signal: AbortSignal,
	onRefused: () => void,
): void {
	(async () => context.registerTool(tool, { signal }))().catch(onRefused);
}

/** `document.modelContext` when this browser has WebMCP, else null. */
export function detectModelContext(): WebMcpModelContext | null {
	if (typeof document === 'undefined') return null;
	const context = (document as unknown as { modelContext?: WebMcpModelContext }).modelContext;
	return context && typeof context.registerTool === 'function' ? context : null;
}
