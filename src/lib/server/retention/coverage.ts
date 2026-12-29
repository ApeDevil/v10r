/**
 * RETENTION COVERAGE — how every table that the schedule does not age out ends (P-20).
 *
 * `retentionSchedule` lists what ages out. A table can also end with a parent: a row whose
 * foreign key cascades lives exactly as long as that parent (an account, a conversation, a
 * post). Everything else is listed here with how it ends, or with the plain statement that
 * nothing ends it and why that is accepted. `coverage.gate.test.ts` fails when a table is in
 * none of the three, so a new table cannot silently grow forever.
 */

export type TableEnding =
	/** A job outside the schedule removes rows (a token sweep, a range refresh). */
	| { kind: 'swept'; job: string; note: string }
	/** Operator configuration or reference data: a bounded set of rows, edited, never aged. */
	| { kind: 'bounded'; note: string }
	/** Content that lives until an editor deletes it (not personal telemetry). */
	| { kind: 'editorial'; note: string; finding?: string }
	/** Ends only with account erasure (`privacy/mutations.ts`). */
	| { kind: 'erasure'; note: string }
	/** Nothing ends it. Accepted for the stated reason, or tracked as an open finding. */
	| { kind: 'unbounded'; note: string; finding?: string };

/** `<pgSchema>.<table>` → how it ends. Only tables neither scheduled nor cascade-bound. */
export const tableEndings: Record<string, TableEnding> = {
	'auth.user': { kind: 'erasure', note: 'The account itself; erasure deletes it and everything that cascades.' },
	'auth.verification': {
		kind: 'unbounded',
		note: 'Better Auth owns the table; whether it sweeps expired rows itself is unverified.',
		finding: 'P-20',
	},
	'auth.jwks': { kind: 'bounded', note: 'Signing keys, rotated by Better Auth; a handful of rows.' },
	'auth.oauth_resource': { kind: 'bounded', note: 'Registered protected resources; operator configuration.' },
	'auth.oauth_client_assertion': {
		kind: 'unbounded',
		note: 'Replay ledger for client assertions; expired rows are not swept by the app.',
		finding: 'P-20',
	},
	'admin.announcements': { kind: 'editorial', note: 'Admin announcements, deleted by an admin.' },
	'ai.mcp_peer': { kind: 'bounded', note: 'Operator-configured MCP peers.' },
	'ai.provider_connection': { kind: 'bounded', note: 'One row per AI provider.' },
	'name_check.source_connection': { kind: 'bounded', note: 'One row per name-check vendor.' },
	'mcp.demo_state': { kind: 'bounded', note: 'A singleton row.' },
	'jobs.job_claim': {
		kind: 'bounded',
		note: 'At most one row per registered job, deleted when its run releases the claim.',
	},
	'retrieval.embedding_model': { kind: 'bounded', note: 'Registered embedding models.' },
	'analytics.bot_ip_ranges': {
		kind: 'swept',
		job: 'bot-ranges-refresh',
		note: 'Replaced wholesale by each refresh.',
	},
	'analytics.datacenter_ip_ranges': {
		kind: 'swept',
		job: 'bot-ranges-refresh',
		note: 'Replaced wholesale by each refresh.',
	},
	'dbops.operation': {
		kind: 'unbounded',
		note: 'Process ledger of database operations; the reaper fails stale rows but never deletes. Low volume (operator-triggered).',
		finding: 'P-20',
	},
	'blog.post': {
		kind: 'editorial',
		note: 'Published writing; survives its author’s erasure with an erased byline. Soft-deleted posts are never swept.',
		finding: 'P-20',
	},
	'blog.comment': {
		kind: 'erasure',
		note: 'A comment is deleted by its author, a moderator, or its author’s erasure; it also goes with its post.',
	},
	'tribe.tribe': {
		kind: 'bounded',
		note: 'At most one row per seed of a registered type, holding counts and no personal data once its people are erased.',
	},
	'blog.asset': {
		kind: 'editorial',
		note: 'Blog media; survives its uploader’s erasure. Unreferenced objects are reaped by blog-orphan-reaper.',
	},
	'blog.domain': { kind: 'bounded', note: 'Blog taxonomy.' },
	'blog.tag': { kind: 'bounded', note: 'Blog taxonomy.' },
	'image.tag': { kind: 'bounded', note: 'Image taxonomy.' },
	'showcase.collection_shelf': { kind: 'bounded', note: 'Showcase specimen data, seeded.' },
	'showcase.document_vault': { kind: 'bounded', note: 'Showcase specimen data, seeded.' },
	'showcase.network_registry': { kind: 'bounded', note: 'Showcase specimen data, seeded.' },
	'showcase.range_booking': { kind: 'bounded', note: 'Showcase specimen data, seeded.' },
	'showcase.temporal_record': { kind: 'bounded', note: 'Showcase specimen data, seeded.' },
	'showcase.type_specimen': { kind: 'bounded', note: 'Showcase specimen data, seeded.' },
	'showcase.cross_device_account': {
		kind: 'swept',
		job: 'session-cleanup',
		note: 'Cross-device demo accounts live two hours; the daily sweep (and each new demo account) deletes expired ones, and their sessions, passkeys and transfers cascade. Unclaimed sign-in challenges go in the same sweep.',
	},
	'showcase.audit_log': {
		kind: 'unbounded',
		note: 'A type specimen of an audit table, not an audit trail (P-24); written by the showcase only.',
	},
	'showcase.cycle_run': {
		kind: 'unbounded',
		note: 'Showcase run history, append-only; small, demo-triggered.',
		finding: 'P-20',
	},
};
