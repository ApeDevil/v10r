import { mount } from 'svelte';
import type { FolderConnection } from '#lib/workspace/folder-connection.ts';
import WorkspaceSetupDialog from './WorkspaceSetupDialog.svelte';

/** Puts the dialog on any page of the dev server, until the Desk offers it. */
export function openSetupDialog(locale: string, onconnected: (connection: FolderConnection) => void) {
	const target = document.body.appendChild(document.createElement('div'));
	mount(WorkspaceSetupDialog, { target, props: { open: true, locale, onconnected } });
}
