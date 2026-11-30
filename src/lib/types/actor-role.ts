/**
 * The canonical actor role (A-9): what a request's session may do, derived once per request by
 * `actorRole(locals)` (`#lib/server/http/guards.ts`). Every audience check, visibility ceiling
 * and revalidation reads this one type. A turn records it as its `authCeiling`.
 */
export type ActorRole = 'admin' | 'user';

/**
 * Who among signed-in users an operator lets reach a peer, for every protocol alike (A-4). Framework-free and import-free
 * so an adapter can apply it without loading the external-operations machinery:
 * `admin` (the default) or every `user`.
 */
export type ExternalPeerAudience = 'admin' | 'user';

/** Whether an actor with `role` may reach a peer serving `audience`. The one rule, both protocols. */
export function audienceAdmits(audience: ExternalPeerAudience, role: ActorRole): boolean {
	return audience === 'user' || role === 'admin';
}
