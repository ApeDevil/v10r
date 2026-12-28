import type { WorkspaceSession } from '#lib/workspace/workspace-session.ts';

/** A step of its own, so a page carries the button without the list of files behind it. */
export async function loadWorkspaceControls(loadSession: () => Promise<WorkspaceSession>) {
	const [{ default: Controls }, session] = await Promise.all([import('./WorkspaceControls.svelte'), loadSession()]);
	return { Controls, session };
}
