/**
 * SOFT REFERENCES — every `*_id` column that carries no foreign key, and why (P-19).
 *
 * A column named like a reference but without a constraint is either a deliberate choice or a
 * missing rule. This register says which, per column; `soft-references.gate.test.ts` fails when a
 * new unconstrained `*_id` column appears without an entry, or an entry outlives its column.
 *
 * - `soft`     points at a row in this database, deliberately without FK: the referent has a
 *              shorter lifetime than the reference (or the reference is provenance that must
 *              outlive it). The note gives the referent and what a dangling value means.
 * - `discriminated` points at one of several referents, chosen by a sibling column.
 * - `catalog`  a key into a code-defined set (a built-in preset, a registry entry), or a row of
 *              ours, without a discriminator. Named as a gap where it mixes the two.
 * - `external` an identifier minted outside this database (a provider, a vendor, a client).
 * - `minted`   a correlation id this system mints and never resolves to a row.
 */

export type SoftReference =
	| { kind: 'soft'; referent: string; note: string }
	| { kind: 'discriminated'; by: string; note: string }
	| { kind: 'catalog'; note: string; finding?: string }
	| { kind: 'external'; note: string }
	| { kind: 'minted'; note: string };

const vendor = (note: string): SoftReference => ({
	kind: 'external',
	note: `Better Auth / OAuth vendor shape: ${note}`,
});

export const softReferences: Record<string, SoftReference> = {
	// Deliberate soft references: the referent's lifetime is shorter than the reference's.
	'desk.file.origin_tool_call_id': {
		kind: 'soft',
		referent: 'ai.tool_call.tool_call_id',
		note: 'Provenance of an AI-created file; tool calls are deleted after 180 days (ai-tool-calls), the file is not. Dangling = the trace aged out.',
	},
	'desk.file_revision.file_id': {
		kind: 'soft',
		referent: 'desk.file.id',
		note: 'A pre-image must outlive the file it restores (revision.ts).',
	},
	'ai.agent_proposal_step.created_file_id': {
		kind: 'soft',
		referent: 'desk.file.id',
		note: 'A receipt of what a step created; the file can be deleted, the receipt stays.',
	},
	'feedback.feedback.session_id': {
		kind: 'soft',
		referent: 'analytics.sessions.id',
		note: 'Analytics sessions age out after 60 days; feedback does not. Dangling = the session expired.',
	},
	'analytics.events.session_id': {
		kind: 'soft',
		referent: 'analytics.sessions.id',
		note: 'No FK by design: events are flushed before or without their session row (events.ts).',
	},
	'admin.audit_log.actor_id': {
		kind: 'soft',
		referent: 'auth.user.id',
		note: 'Audit actor with an email snapshot; the audit record must survive the actor (append-only).',
	},
	'admin.audit_log.target_id': {
		kind: 'discriminated',
		by: 'target_type',
		note: 'Polymorphic audit target; the record survives its target.',
	},
	'dbops.operation.actor_id': {
		kind: 'soft',
		referent: 'auth.user.id',
		note: 'Operator who ran a database operation, with an email snapshot; the ledger survives the operator.',
	},
	'showcase.audit_log.actor_id': { kind: 'minted', note: 'Showcase type specimen, not an identity (P-24).' },

	// Discriminated by a sibling column.
	'ai.agent_external_operation.peer_id': {
		kind: 'discriminated',
		by: 'protocol',
		note: 'mcp → an ai.mcp_peer row; a2a → a configured delegation peer (code/config). The operation keeps the id after a peer is revoked.',
	},

	// Code-defined catalogs, or a mix of catalog and own rows.
	'personalization.custom_palettes.base_palette_id': { kind: 'catalog', note: 'A built-in palette key (P0–P7).' },
	'personalization.user_preferences.palette_id': { kind: 'catalog', note: 'Style randomizer: a built-in palette key.' },
	'personalization.user_preferences.typography_id': {
		kind: 'catalog',
		note: 'Style randomizer: a built-in typography key.',
	},
	'personalization.user_preferences.radius_id': { kind: 'catalog', note: 'Style randomizer: a built-in radius key.' },
	'desk.theme.active_preset_id': {
		kind: 'catalog',
		note: 'Either a built-in preset key or a desk.theme_preset row, with no discriminator. Split with the Desk refactor (D-14).',
		finding: 'P-19',
	},
	'feedback.feedback.route_id': { kind: 'catalog', note: 'A SvelteKit route pattern, never a concrete URL.' },
	'ai.provider_connection.model_id': { kind: 'external', note: 'The provider’s model name.' },

	// Identifiers minted elsewhere.
	'image.ai_proposal.provider_id': {
		kind: 'external',
		note: 'AI provider that produced the proposal (P-12: free text).',
	},
	'image.ai_proposal.model_id': { kind: 'external', note: 'The provider’s model name.' },
	'ai.model_call.provider_id': {
		kind: 'external',
		note: 'AI provider of the call (P-12: free text beside the ai_provider enum).',
	},
	'ai.model_call.model_id': { kind: 'external', note: 'The provider’s model name.' },
	'notifications.notification_deliveries.provider_message_id': {
		kind: 'external',
		note: 'The channel provider’s message id.',
	},
	'notifications.user_discord_accounts.discord_user_id': { kind: 'external', note: 'Discord’s user id.' },
	'notifications.user_telegram_accounts.telegram_chat_id': { kind: 'external', note: 'Telegram’s chat id.' },
	'name_check.source_connection.client_id': { kind: 'external', note: 'The vendor’s API client id.' },
	'dbops.operation.dev_branch_id': { kind: 'external', note: 'A Neon branch id.' },
	'dbops.operation.parent_branch_id': { kind: 'external', note: 'A Neon branch id.' },
	'showcase.type_specimen.external_id': { kind: 'external', note: 'Showcase specimen of an external identifier.' },
	'auth.account.account_id': vendor('the provider’s account id.'),
	'auth.account.provider_id': vendor('the identity provider’s key.'),
	'auth.passkey.credential_id': vendor('the authenticator’s credential id.'),
	'auth.oauth_client.client_id': vendor('the public OAuth client id (unique).'),
	'auth.oauth_client.client_discovery_id': vendor('client metadata document id.'),
	'auth.oauth_client.software_id': vendor('RFC 7591 software id.'),
	'auth.oauth_client.reference_id': vendor('plugin reference.'),
	'auth.oauth_consent.reference_id': vendor('plugin reference.'),
	'auth.oauth_access_token.reference_id': vendor('plugin reference.'),
	'auth.oauth_access_token.authorization_code_id': vendor('the exchanged authorization code.'),
	'auth.oauth_refresh_token.reference_id': vendor('plugin reference.'),
	'auth.oauth_refresh_token.authorization_code_id': vendor('the exchanged authorization code.'),
	'auth.oauth_resource.signing_key_id': vendor('a JWKS key id.'),

	// Correlation ids minted here, never resolved to a row.
	'analytics.events.event_id': { kind: 'minted', note: 'Client-minted idempotency key (unique).' },
	'analytics.user_events.event_id': { kind: 'minted', note: 'Client-minted idempotency key (unique).' },
	'analytics.events.visitor_id': {
		kind: 'minted',
		note: 'Hashed pseudonymous visitor; deliberately joins to nothing.',
	},
	'analytics.sessions.visitor_id': { kind: 'minted', note: 'Hashed pseudonymous visitor.' },
	'analytics.consent_events.visitor_id': { kind: 'minted', note: 'Hashed pseudonymous visitor.' },
	'feedback.feedback.error_id': { kind: 'minted', note: 'The error id shown to the user on an error page.' },
	'mcp.call_log.trace_id': { kind: 'minted', note: 'Trace correlation id.' },
	'ai.turn.request_id': { kind: 'minted', note: 'Request correlation id.' },
	'ai.tool_call.tool_call_id': {
		kind: 'minted',
		note: 'The AI SDK’s tool call id; joins the row to its message part.',
	},
	'showcase.audit_log.correlation_id': { kind: 'minted', note: 'Showcase specimen correlation id.' },
};
