export const SECURITY_QUESTIONS = ['remove', 'identify', 'limit', 'protect', 'contain', 'replace', 'prove'] as const;

export type SecurityQuestion = (typeof SECURITY_QUESTIONS)[number];

/** `path/from/the/root.ts`, or `path/from/the/root.ts#name` for one named thing in that file. */
export type CodeReference = string;

/**
 * How one security question is answered. `decided` holds by a choice or by the other party, with
 * no code of ours behind it; `weak` holds in part and states the gap; `missing` does not hold.
 */
export type CrossingAnswer =
	| { standing: 'enforced'; answer: string; enforcedBy: readonly CodeReference[] }
	| { standing: 'decided'; answer: string }
	| { standing: 'weak'; answer: string; gap: string; enforcedBy: readonly CodeReference[] }
	| { standing: 'missing'; gap: string };

export type KeyExchange =
	| { standing: 'measured'; group: string; measuredOn: string; runtime: string }
	| { standing: 'stated by the provider'; statement: string; source: string; readOn: string }
	| { standing: 'unknown' };

export type CrossingKind =
	| 'browser'
	| 'store'
	| 'outside-service'
	| 'incoming-call'
	| 'agent'
	| 'own-service'
	| 'name-lookup';

export interface CrossingCode {
	/** Files that open the outgoing connection. */
	opens: readonly CodeReference[];
	/**
	 * Where a secret is accepted instead of a session. A reference with a name is a guard: every
	 * endpoint that calls it must be declared too.
	 */
	accepts: readonly CodeReference[];
	/** Endpoints of this crossing that ask for no secret. */
	serves: readonly CodeReference[];
	/** Hosts the browser may reach for this crossing, as the content security policy spells them. */
	browserHosts: readonly string[];
}

/** One point where data passes between two parties that do not automatically trust each other. */
export interface CrossingContract {
	id: string;
	label: string;
	kind: CrossingKind;
	from: string;
	to: string;
	carries: string;
	answers: Readonly<Record<SecurityQuestion, CrossingAnswer>>;
	keyExchange: KeyExchange;
	code: CrossingCode;
}
