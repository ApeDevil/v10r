/** One logical request: every attempt sends this key with these bytes, whatever was edited since. */
export interface BoundRequest {
	readonly idempotencyKey: string;
	readonly body: string;
}

export function bindRequest(payload: object): BoundRequest {
	return Object.freeze({ idempotencyKey: crypto.randomUUID(), body: JSON.stringify(payload) });
}
