/**
 * The canonical actor role (A-9): what a request's session may do, derived once per request by
 * `actorRole(locals)` (`#lib/server/http/guards.ts`). Every audience check, visibility ceiling
 * and revalidation reads this one type. A turn records it as its `authCeiling`.
 */
export type ActorRole = 'admin' | 'user';
