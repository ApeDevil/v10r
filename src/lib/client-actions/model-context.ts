/**
 * The WebMCP imperative API (`document.modelContext`, W3C Web Machine Learning CG draft): the
 * slice v10r uses, and its feature detection. Kept apart from the adapters that publish through
 * it, so a page that publishes its own site tools does not pull in the client-action catalogue.
 *
 * Detection, never a polyfill: a browser without WebMCP runs exactly the code it ran before.
 */

/** The slice of `document.modelContext` v10r calls. */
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

/** `document.modelContext` when this browser has WebMCP, else null. */
export function detectModelContext(): WebMcpModelContext | null {
	if (typeof document === 'undefined') return null;
	const context = (document as unknown as { modelContext?: WebMcpModelContext }).modelContext;
	return context && typeof context.registerTool === 'function' ? context : null;
}
