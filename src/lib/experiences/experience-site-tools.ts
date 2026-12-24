/**
 * WebMCP site tools for a portable experience: the experience's actions, registered on the page
 * that shows it, for an agent working in the same browser tab as the person (ChatGPT's desktop
 * browser, Chrome's origin trial, Edge, Brave Leo). The agent and the person drive one interface:
 * a tool moves the page exactly as a click would (the page's own navigation), and the page's next
 * state is what the tool answers with.
 *
 * Why no consent switch here, unlike `#lib/client-actions/webmcp.ts`: those tools act on a
 * person's own workspace; these only read public content and move between public addresses,
 * the same as following a link. The host gates every call anyway (ChatGPT reviews each call and
 * lists the page's tools under "Site tools"), and a budget bounds a looping agent.
 *
 * Every registration is withdrawn through one `AbortSignal` when the page leaves.
 */
import {
	detectModelContext,
	registerModelContextTool,
	type WebMcpModelContext,
} from '#lib/client-actions/model-context.ts';
import type { ExperienceContract } from './experience-contract.ts';
import { runExperienceAction } from './experience-contract.ts';

/** Calls an agent may make per minute across all of an experience's site tools. */
export const SITE_TOOL_CALLS_PER_MINUTE = 60;

export interface SiteToolHost<S> {
	/** The state the page shows now. */
	current(): S;
	/** Move the page to `state` the way a person's click would; resolves once it is shown. */
	go(state: S): Promise<void>;
	/** Where the state can be opened by anyone: the page's canonical URL for it. */
	addressOf(state: S): string;
	/** What an agent needs to continue elsewhere (an MCP endpoint, a prompt); attached to `handoff`. */
	handoff?(state: S): Record<string, unknown>;
	/** What the page found out about its environment (the rendering path it got); in every answer. */
	runtime?(): Record<string, unknown>;
}

export interface SiteToolPublication {
	/** Tool names registered; empty without WebMCP, and a name the browser refuses is taken out. */
	published: string[];
	dispose(): void;
}

/** Tool name for an action: `<experience id>_<action>`, snake_case, as WebMCP names allow. */
export const siteToolName = (experienceId: string, action: string): string =>
	`${experienceId.replace(/-/g, '_')}_${action}`;

export function publishSiteTools<S, Snapshot>(
	contract: ExperienceContract<S, Snapshot>,
	host: SiteToolHost<S>,
	options: { modelContext?: WebMcpModelContext | null; now?: () => number } = {},
): SiteToolPublication {
	const context = options.modelContext === undefined ? detectModelContext() : options.modelContext;
	const lifetime = new AbortController();
	const now = options.now ?? Date.now;
	const calls: number[] = [];
	const published: string[] = [];
	const publication = { published, dispose: () => lifetime.abort() };
	if (!context) return publication;

	const overBudget = () => {
		const cutoff = now() - 60_000;
		while (calls.length > 0 && calls[0] < cutoff) calls.shift();
		if (calls.length >= SITE_TOOL_CALLS_PER_MINUTE) return true;
		calls.push(now());
		return false;
	};

	const answer = (state: S, extra: Record<string, unknown> = {}) => {
		const snapshot = contract.snapshot(state);
		return {
			ok: true,
			address: host.addressOf(state),
			summary: contract.describe(snapshot),
			snapshot,
			...(host.runtime ? { runtime: host.runtime() } : {}),
			...extra,
		};
	};

	const register = (
		name: string,
		description: string,
		inputSchema: unknown,
		readOnly: boolean,
		run: (input: unknown) => Promise<unknown>,
	) => {
		registerModelContextTool(
			context,
			{
				name,
				description,
				inputSchema,
				annotations: { readOnlyHint: readOnly, untrustedContentHint: false, consequentialHint: false },
				async execute(input, callOptions) {
					if (lifetime.signal.aborted)
						return { ok: false, refusal: 'unpublished', message: 'This page no longer offers the tool.' };
					if (callOptions?.signal?.aborted)
						return { ok: false, refusal: 'cancelled', message: 'Cancelled before it ran.' };
					if (overBudget()) {
						return { ok: false, refusal: 'budget', message: `At most ${SITE_TOOL_CALLS_PER_MINUTE} calls per minute.` };
					}
					return run(input);
				},
			},
			lifetime.signal,
			() => published.splice(published.indexOf(name), 1),
		);
		published.push(name);
	};

	for (const action of contract.actions) {
		register(
			siteToolName(contract.id, action.name),
			`${contract.title}: ${action.description}${action.readOnly ? '' : ' Moves this page.'}`,
			action.inputSchema,
			action.readOnly,
			async (input) => {
				const outcome = runExperienceAction(contract, host.current(), action.name, input);
				if (!outcome.ok) return outcome;
				if (!action.readOnly) await host.go(outcome.state);
				return answer(
					action.readOnly ? host.current() : outcome.state,
					outcome.answer ? { answer: outcome.answer } : {},
				);
			},
		);
	}

	register(
		siteToolName(contract.id, 'handoff'),
		`${contract.title}: how to continue from what is on show now somewhere else — the shareable address that reconstructs it, and how an AI host with MCP can open the same state. Changes nothing.`,
		{ type: 'object', properties: {}, additionalProperties: false },
		true,
		async () => {
			const state = host.current();
			return answer(state, host.handoff ? { handoff: host.handoff(state) } : {});
		},
	);

	return publication;
}
