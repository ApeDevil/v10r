import { getMyPendingRequest } from '#lib/server/auth/grant-requests.ts';
import { hasGrant, listPendingGrantNotifications } from '#lib/server/auth/grants.ts';
import { getDeskTheme, listDeskPresets } from '#lib/server/db/desk/theme-queries.ts';
import { getActiveWorkspaceId, listWorkspaces } from '#lib/server/db/desk/workspace-queries.ts';
import { renderedAccount } from '#lib/server/http/account-shell.ts';
import { requireAuth } from '#lib/server/http/guards.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ locals, url }) => {
	if (!locals.user || !locals.session) {
		return {
			...renderedAccount(locals),
			deskGuest: true,
			deskTheme: null,
			deskPresets: [],
			deskWorkspaces: [],
			deskActiveWorkspaceId: null,
			blogAuthor: { granted: false, pendingRequest: null },
			justGrantedKinds: [],
		};
	}
	const { user } = requireAuth(locals, url.pathname);

	const [theme, presets, workspaces, activeWorkspaceId, isBlogAuthor, pendingRequest, justGrantedKinds] =
		await Promise.all([
			getDeskTheme(user.id),
			listDeskPresets(user.id),
			listWorkspaces(user.id),
			getActiveWorkspaceId(user.id),
			hasGrant(user.id, 'blog-author'),
			getMyPendingRequest(user.id, 'blog-author'),
			// Read-only: this load also runs on link-hover preload. The client acknowledges
			// the notification once the Toast is actually shown (+layout.svelte).
			listPendingGrantNotifications(user.id),
		]);

	return {
		...renderedAccount(locals),
		deskGuest: false,
		deskTheme: theme
			? {
					workspace: theme.workspace,
					typeStyles: theme.typeStyles,
					activePresetId: theme.activePresetId,
				}
			: null,
		deskPresets: presets.map((p) => ({
			id: p.id,
			name: p.name,
			workspace: p.workspace,
			typeStyles: p.typeStyles,
		})),
		deskWorkspaces: workspaces.map((w) => ({
			id: w.id,
			name: w.name,
			layout: w.layout,
			sortOrder: w.sortOrder,
			createdAt: w.createdAt.toISOString(),
			updatedAt: w.updatedAt.toISOString(),
		})),
		deskActiveWorkspaceId: activeWorkspaceId,
		blogAuthor: {
			granted: isBlogAuthor,
			pendingRequest: pendingRequest ? { id: pendingRequest.id, requestedAt: pendingRequest.requestedAt } : null,
		},
		justGrantedKinds,
	};
};

export const prerender = false;
