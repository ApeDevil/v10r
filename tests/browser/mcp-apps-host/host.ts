/**
 * A minimal MCP Apps host for browser specs: the parts of a real host (ChatGPT, Claude, the
 * Inspector) that a View can observe, built on the official packages only.
 *
 * - an MCP `Client` (Streamable HTTP) connects to a v10r MCP endpoint, calls the tool, reads the
 *   tool's `ui://` resource;
 * - the View document is rendered in a sandboxed iframe (`allow-scripts`, no same-origin), as
 *   hosts do;
 * - an `AppBridge` speaks the MCP Apps protocol to it: tool input, tool result, host context, and
 *   it records what the View asks of the host (`ui/update-model-context`, `ui/message`,
 *   `ui/open-link`) on `window.mcpAppsHost` for the spec to read.
 *
 * Bundled for the browser by the spec (`bun build`); never part of the app.
 */

import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { AppBridge, PostMessageTransport } from '@modelcontextprotocol/ext-apps/app-bridge';

export interface HostLog {
	ready: boolean;
	error?: string;
	toolResult?: unknown;
	resourceMimeType?: string;
	modelContext: unknown[];
	messages: unknown[];
	links: string[];
}

declare global {
	interface Window {
		mcpAppsHost: HostLog;
		openInMcpAppsHost(options: {
			endpoint: string;
			tool: string;
			arguments: Record<string, unknown>;
			theme?: 'light' | 'dark';
			width?: number;
		}): Promise<void>;
	}
}

window.mcpAppsHost = { ready: false, modelContext: [], messages: [], links: [] };

window.openInMcpAppsHost = async ({ endpoint, tool, arguments: args, theme = 'light', width = 720 }) => {
	const log = window.mcpAppsHost;
	try {
		const client = new Client({ name: 'v10r-spec-host', version: '1.0.0' });
		await client.connect(new StreamableHTTPClientTransport(new URL(endpoint)));
		const tools = await client.listTools();
		const definition = tools.tools.find((candidate) => candidate.name === tool);
		const uri = (definition?._meta as { ui?: { resourceUri?: string } } | undefined)?.ui?.resourceUri;
		if (!uri) throw new Error(`${tool} names no ui:// resource`);
		const resource = await client.readResource({ uri });
		const content = resource.contents[0] as { text?: string; mimeType?: string };
		log.resourceMimeType = content.mimeType;

		const frame = document.createElement('iframe');
		frame.setAttribute('sandbox', 'allow-scripts');
		frame.style.cssText = `width:${width}px;height:900px;border:1px solid #ccc;display:block`;
		frame.title = 'MCP App';
		frame.srcdoc = content.text ?? '';
		document.body.append(frame);
		await new Promise((resolve) => frame.addEventListener('load', resolve, { once: true }));

		const bridge = new AppBridge(
			null,
			{ name: 'v10r-spec-host', version: '1.0.0' },
			{ openLinks: {}, updateModelContext: { text: {} }, message: { text: {} } },
			{ hostContext: { theme, displayMode: 'inline', containerDimensions: { maxHeight: 900, width } } },
		);
		bridge.onupdatemodelcontext = async (params) => {
			log.modelContext.push(params);
			return {};
		};
		bridge.onmessage = async (params) => {
			log.messages.push(params);
			return {};
		};
		bridge.onopenlink = async ({ url }) => {
			log.links.push(url);
			return {};
		};
		const initialized = new Promise<void>((resolve) => {
			bridge.oninitialized = () => resolve();
		});
		const contentWindow = frame.contentWindow;
		if (!contentWindow) throw new Error('the frame has no window');
		await bridge.connect(new PostMessageTransport(contentWindow, contentWindow));
		await initialized;
		await bridge.sendToolInput({ arguments: args });
		const result = await client.callTool({ name: tool, arguments: args });
		log.toolResult = result;
		await bridge.sendToolResult(result as Parameters<typeof bridge.sendToolResult>[0]);
		log.ready = true;
	} catch (cause) {
		log.error = cause instanceof Error ? cause.message : String(cause);
	}
};
