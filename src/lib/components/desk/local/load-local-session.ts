/** For pages that show the workspace controls without the Desk: nothing of the session is loaded before it is asked for. */
export const loadLocalSession = async () =>
	(await import('./local-workspace-session.svelte.ts')).localWorkspaceSession();
