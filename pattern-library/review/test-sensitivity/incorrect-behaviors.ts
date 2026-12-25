import { CONSEQUENCE_BEHAVIORS } from './consequence-behaviors.ts';
import { IDENTITY_BEHAVIORS } from './identity-behaviors.ts';

export interface IncorrectBehavior {
	id: string;
	/**
	 * `<record>#<invariant>` in the registry; its cited evidence decides which tests must notice. `<record>` alone
	 * takes every test the record cites, `unrecorded:<area>` none: no record owns the behavior.
	 */
	guarantee: string;
	/** What the broken code does, as its user or attacker would meet it. */
	behavior: string;
	file: string;
	from: string;
	to: string;
	/** Tests that notice it although the registry does not cite them for this guarantee yet. */
	uncitedTests?: readonly string[];
	/** Why no test has to notice it. */
	tolerated?: string;
}

const RESOURCE_ACCESS = 'src/lib/server/auth/resource-access.ts';
const AUTHORIZATIONS = 'src/lib/server/auth/application-authorizations.ts';
const CALLER = 'src/lib/server/entitlement/caller.ts';
const TIMING_HOOK = 'src/lib/server/http/request-timing.hook.ts';
const EGRESS_ADDRESS = 'src/lib/server/http/egress-address.ts';
const PEER_EGRESS = 'src/lib/server/http/peer-egress.ts';
const PINNED_FETCH = 'src/lib/server/http/pinned-fetch.ts';
const AES_GCM = 'src/lib/server/security/aes-gcm.ts';
const PROVIDER_KEYS = 'src/lib/server/db/ai/provider-connections.ts';
const NAME_SOURCES = 'src/lib/server/db/name-check/source-connections.ts';
const FORM_DRAFT = 'src/lib/state/form-draft.ts';
const DESK_MUTATIONS = 'src/lib/server/db/desk/mutations.ts';
const AUTOSAVE = 'src/lib/state/document-autosave.ts';
const OUTBOX = 'src/lib/server/notifications/outbox.ts';
const PROPOSALS = 'src/lib/server/db/ai/proposals.ts';
const CONTEXTUAL = 'src/lib/server/retrieval/tiers/contextual.ts';
const PARENT_CHILD = 'src/lib/server/retrieval/tiers/parent-child.ts';
const GRAPH_TIER = 'src/lib/server/retrieval/tiers/graph.ts';
const MARKDOWN = 'src/lib/utils/markdown.ts';
const UNTRUSTED = 'src/lib/server/ai/untrusted-content.ts';
const COALESCING = 'src/lib/server/resilience/work-coalescing.ts';
const RENDER_BUDGET = 'src/lib/server/http/render-budget.ts';
const TIERED = 'src/lib/server/cache/tiered.ts';

export const INCORRECT_BEHAVIORS: readonly IncorrectBehavior[] = [
	{
		id: 'access-foreign-audience',
		guarantee: 'mcp-authorization#bearer-challenge',
		behavior: 'A token issued for another service opens this one.',
		file: RESOURCE_ACCESS,
		from: 'verifyOptions: { audience: resource, issuer: OAUTH_ISSUER },',
		to: 'verifyOptions: { issuer: OAUTH_ISSUER } as never,',
	},
	{
		id: 'access-no-token-served',
		guarantee: 'mcp-authorization#bearer-challenge',
		behavior: 'A request without a token is served as a user.',
		file: RESOURCE_ACCESS,
		from: "if (!request.headers.get('authorization')) return { ok: false, response: challenge(service, request) };",
		to: "if (!request.headers.get('authorization')) return { ok: true, caller: { userId: 'nobody', clientId: 'none', scopes: [service.scope] } };",
	},
	{
		id: 'access-scope-not-required',
		guarantee: 'mcp-authorization#insufficient-scope',
		behavior: 'A token without the scope of the service passes the token check.',
		file: RESOURCE_ACCESS,
		from: 'requiredScopes: [service.scope],',
		to: 'requiredScopes: [],',
	},
	{
		id: 'access-revoked-still-live',
		guarantee: 'mcp-authorization#revocation-next-request',
		behavior: 'A revoked application keeps access until its token expires.',
		file: AUTHORIZATIONS,
		from: "return row.consentId ? 'live' : 'revoked';",
		to: "return 'live';",
	},
	{
		id: 'access-banned-still-live',
		guarantee: 'mcp-authorization#revocation-next-request',
		behavior: 'A suspended account keeps access through its applications.',
		file: AUTHORIZATIONS,
		from: 'if (!row || row.banned)',
		to: 'if (!row)',
	},
	{
		id: 'access-refresh-survives-revocation',
		guarantee: 'mcp-authorization#revocation-next-request',
		behavior: 'Revoking leaves the refresh token in the database.',
		file: AUTHORIZATIONS,
		from: `		await tx
			.delete(oauthRefreshToken)
			.where(and(eq(oauthRefreshToken.userId, userId), eq(oauthRefreshToken.clientId, removed.clientId)));
`,
		to: '',
	},
	{
		id: 'access-other-client-consent',
		guarantee: 'mcp-authorization#revocation-next-request',
		behavior: 'A revoked application stays allowed while the user has any other application connected.',
		file: AUTHORIZATIONS,
		from: `				eq(oauthConsent.clientId, query.clientId),
				arrayContains(oauthConsent.scopes, [query.scope]),`,
		to: '				arrayContains(oauthConsent.scopes, [query.scope]),',
		uncitedTests: ['src/lib/server/mcp/pattern-read/pattern-read.pglite.test.ts'],
	},
	{
		id: 'access-liveness-fails-open',
		guarantee: 'mcp-authorization#revocation-next-request',
		behavior: 'When the revocation check cannot run, the request is served.',
		file: RESOURCE_ACCESS,
		from: `	} catch {
		return { ok: false, response: refusal(503, { error: 'temporarily_unavailable' }, { 'Retry-After': '5' }) };
	}
	if (liveness`,
		to: `	} catch {
		liveness = 'live';
	}
	if (liveness`,
		uncitedTests: ['src/lib/server/mcp/pattern-read/pattern-read.pglite.test.ts'],
	},
	{
		id: 'caller-session-of-another-user',
		guarantee: 'resource-entitlement#validated-class',
		behavior: 'A session that names another user still counts as signed in.',
		file: CALLER,
		from: 'session !== null && session.userId === user.id',
		to: 'session !== null',
	},
	{
		id: 'caller-suspended-as-registered',
		guarantee: 'resource-entitlement#validated-class',
		behavior: 'A suspended account keeps the allowance of a registered one.',
		file: CALLER,
		from: "if (validated && user.banned) return { callerClass: 'suspended', accountId: user.id, addressKey };",
		to: '',
	},
	{
		id: 'timing-detail-to-everyone',
		guarantee: 'latency-tracing#detail-only-insiders',
		behavior: 'Every visitor reads the internal span names and durations.',
		file: TIMING_HOOK,
		from: 'const detail = seesInternals(event.locals, isAdmin) && !storedForEveryone(response);',
		to: 'const detail = !storedForEveryone(response);',
	},
	{
		id: 'timing-detail-in-shared-cache',
		guarantee: 'latency-tracing#detail-only-insiders',
		behavior: 'An admin visit leaves internal span detail in a shared cache for every later visitor.',
		file: TIMING_HOOK,
		from: 'seesInternals(event.locals, isAdmin) && !storedForEveryone(response);',
		to: 'seesInternals(event.locals, isAdmin);',
	},
	{
		id: 'egress-first-answer-only',
		guarantee: 'mcp-client#egress-pinned',
		behavior: 'Only the first DNS answer is checked, so a private second answer passes.',
		file: EGRESS_ADDRESS,
		from: 'const blocked = addresses.find(',
		to: 'const blocked = addresses.slice(0, 1).find(',
	},
	{
		id: 'egress-carrier-nat',
		guarantee: 'mcp-client#egress-pinned',
		behavior: 'A peer may resolve into carrier-grade NAT space.',
		file: EGRESS_ADDRESS,
		from: '(a === 100 && b >= 64 && b <= 127) ||',
		to: '',
	},
	{
		id: 'egress-mapped-address',
		guarantee: 'mcp-client#egress-pinned',
		behavior: 'A private IPv4 address written as IPv6 (::ffff:10.0.0.1) passes as public.',
		file: EGRESS_ADDRESS,
		from: 'if (leadingZero && (g5 === 0xffff || g5 === 0)) return isNonPublicIpv4(embeddedIpv4(g6, g7));',
		to: '',
	},
	{
		id: 'egress-listed-any-port',
		guarantee: 'mcp-client#egress-pinned',
		behavior: 'A private destination listed for one port is reachable on every port.',
		file: EGRESS_ADDRESS,
		from: 'if (destination.port !== port || privateDestinationProblems',
		to: 'if (privateDestinationProblems',
	},
	{
		id: 'egress-metadata-listable',
		guarantee: 'mcp-client#egress-pinned',
		behavior: 'The cloud metadata address can be reached once an operator lists it.',
		file: EGRESS_ADDRESS,
		from: `	if (bits.family === 4) return bits.value >> 16n === 0xa9fen;`,
		to: `	if (bits.family === 4) return false;`,
	},
	{
		id: 'egress-second-lookup',
		guarantee: 'mcp-client#egress-pinned',
		behavior: 'The socket opens by name, so a second DNS answer decides where the request goes.',
		file: PINNED_FETCH,
		from: "host: address.replace(/^\\[|\\]$/g, ''),",
		to: 'host: hostname,',
	},
	{
		id: 'egress-certificate-name',
		guarantee: 'mcp-client#egress-pinned',
		behavior: 'The certificate is no longer checked against the name of the peer.',
		file: PINNED_FETCH,
		from: 'servername: isIP(hostname) === 0 ? hostname : undefined, ca: options.ca',
		to: 'servername: isIP(hostname) === 0 ? hostname : undefined, ca: options.ca, checkServerIdentity: () => undefined',
		uncitedTests: ['src/lib/server/http/peer-egress.test.ts', 'src/lib/server/http/pinned-fetch.test.ts'],
	},
	{
		id: 'egress-redirect-returned',
		guarantee: 'mcp-client#egress-pinned',
		behavior: 'A redirect is handed to the protocol client instead of refused.',
		file: PEER_EGRESS,
		from: 'if (response.status >= 300 && response.status < 400) {',
		to: 'if (response.status === 304) {',
	},
	{
		id: 'keys-sealed-under-previous',
		guarantee: 'encryption-key-ring#sealed-under-current-key',
		behavior: 'After a rotation, new secrets are still sealed under the old key.',
		file: AES_GCM,
		from: `	const key = await importKey(ring.current);
	const nonce`,
		to: `	const key = await importKey(ring.previous[0] ?? ring.current);
	const nonce`,
	},
	{
		id: 'keys-stale-not-reported',
		guarantee: 'encryption-key-ring#sealed-under-current-key',
		behavior: 'A secret under an old key is reported as current, so the rotation never finishes.',
		file: AES_GCM,
		from: 'stale: !envelope.bound || keyHex !== ring.current',
		to: 'stale: !envelope.bound',
	},
	{
		id: 'keys-reseal-overwrites-provider-key',
		guarantee: 'encryption-key-ring#reseal-preserves-secret',
		behavior: 'The re-seal overwrites a provider key somebody changed while it ran.',
		file: PROVIDER_KEYS,
		from: 'and(eq(providerConnection.provider, input.provider), eq(providerConnection.apiKeyCiphertext, input.from))',
		to: 'eq(providerConnection.provider, input.provider)',
	},
	{
		id: 'keys-reseal-overwrites-source-secret',
		guarantee: 'encryption-key-ring#reseal-preserves-secret',
		behavior: 'The re-seal overwrites a vendor secret somebody changed while it ran.',
		file: NAME_SOURCES,
		from: 'and(eq(sourceConnection.vendor, input.vendor), eq(sourceConnection.secretCiphertext, input.from))',
		to: 'eq(sourceConnection.vendor, input.vendor)',
	},
	{
		id: 'keys-undecryptable-as-none',
		guarantee: 'encryption-key-ring#undecryptable-reported-kept',
		behavior: 'A secret no key opens is reported as not set, inviting the operator to overwrite it.',
		file: AES_GCM,
		from: `	} catch {
		return { plaintext: null, status: 'undecryptable', stale: false };`,
		to: `	} catch {
		return { plaintext: null, status: 'none', stale: false };`,
	},
	{
		id: 'draft-shared-between-accounts',
		guarantee: 'form-draft-recovery#per-account-keys',
		behavior: 'A second account in the same browser is offered the first one’s draft.',
		file: FORM_DRAFT,
		from: "userId: options.owner ?? 'anon',",
		to: "userId: 'anon',",
	},
	{
		id: 'draft-camel-case-credential',
		guarantee: 'form-draft-recovery#no-credentials-stored',
		behavior: 'Fields such as pinCode and cardNumber are written to browser storage.',
		file: FORM_DRAFT,
		from: "		.replace(/([a-z0-9])([A-Z])/g, '$1 $2')\n",
		to: '',
	},
	{
		id: 'draft-joined-credential',
		guarantee: 'form-draft-recovery#no-credentials-stored',
		behavior: 'Fields such as newpassword are written to browser storage.',
		file: FORM_DRAFT,
		from: 'SENSITIVE_WORDS.has(w) || SENSITIVE_INFIX.test(w)',
		to: 'SENSITIVE_WORDS.has(w)',
	},
	{
		id: 'draft-credential-in-base',
		guarantee: 'form-draft-recovery#no-credentials-stored',
		behavior: 'The loaded values are stored whole beside the draft, credentials included.',
		file: FORM_DRAFT,
		from: 'base: sanitize(base, options.template, names) }',
		to: 'base }',
	},
	{
		id: 'save-stale-sheet',
		guarantee: 'versioned-document-session#base-version-cas',
		behavior: 'A stale spreadsheet save overwrites newer work.',
		file: DESK_MUTATIONS,
		from: `		if (current.version !== data.expectedVersion) return { status: 'conflict' as const };

		const sheetUpdate`,
		to: `
		const sheetUpdate`,
	},
	{
		id: 'save-stale-note',
		guarantee: 'versioned-document-session#base-version-cas',
		behavior: 'A stale note save overwrites newer work.',
		file: DESK_MUTATIONS,
		from: `		if (current.version !== data.expectedVersion) return { status: 'conflict' as const };

		const revisionId`,
		to: `
		const revisionId`,
	},
	{
		id: 'save-version-not-raised',
		guarantee: 'versioned-document-session#base-version-cas',
		behavior: 'A spreadsheet save keeps the version, so the next stale save looks current.',
		file: DESK_MUTATIONS,
		from: 'sheetUpdate.version = current.version + 1;',
		to: 'sheetUpdate.version = current.version;',
	},
	{
		id: 'save-sheet-unlocked',
		guarantee: 'versioned-document-session#base-version-cas',
		behavior: 'A spreadsheet save locks the file but no longer the sheet.',
		file: DESK_MUTATIONS,
		from: `			.where(and(eq(spreadsheet.fileId, fileId), isNull(spreadsheet.deletedAt)))
			.limit(1)
			.for('update');`,
		to: `			.where(and(eq(spreadsheet.fileId, fileId), isNull(spreadsheet.deletedAt)))
			.limit(1);`,
		tolerated: 'The file row is locked first, so the second save still waits for the first.',
	},
	{
		id: 'save-file-and-sheet-unlocked',
		guarantee: 'versioned-document-session#base-version-cas',
		behavior: 'Two spreadsheet saves at the same moment both read the old version and both win.',
		file: DESK_MUTATIONS,
		from: `			.for('update');
		if (!fileRow) return null;

		const [current] = await tx
			.select()
			.from(spreadsheet)
			.where(and(eq(spreadsheet.fileId, fileId), isNull(spreadsheet.deletedAt)))
			.limit(1)
			.for('update');`,
		to: `;
		if (!fileRow) return null;

		const [current] = await tx
			.select()
			.from(spreadsheet)
			.where(and(eq(spreadsheet.fileId, fileId), isNull(spreadsheet.deletedAt)))
			.limit(1);`,
		uncitedTests: ['src/routes/api/desk/files/[id]/two-editors.pglite.test.ts'],
	},
	{
		id: 'save-conflict-as-saved',
		guarantee: 'versioned-document-session#conflict-user-resolved',
		behavior: 'The editor treats a refused save as done and forgets the user’s work.',
		file: AUTOSAVE,
		from: `							conflict = true;
							break;`,
		to: `							pending = null;
							break;`,
	},
	{
		id: 'outbox-late-success',
		guarantee: 'durable-step-execution#lease-paired-fence',
		behavior: 'A worker whose claim lapsed marks a delivery as sent that another worker now owns.',
		file: OUTBOX,
		from: `				eq(notificationDeliveries.id, claim.id),
				eq(notificationDeliveries.attempts, claim.attempts),
				inArray(notificationDeliveries.status, [...FENCEABLE]),
			),
		)
		.returning({ id: notificationDeliveries.id });

	return Boolean(row);`,
		to: `				eq(notificationDeliveries.id, claim.id),
				inArray(notificationDeliveries.status, [...FENCEABLE]),
			),
		)
		.returning({ id: notificationDeliveries.id });

	return Boolean(row);`,
	},
	{
		id: 'outbox-late-failure',
		guarantee: 'durable-step-execution#lease-paired-fence',
		behavior: 'A worker whose claim lapsed fails a delivery that another worker now owns.',
		file: OUTBOX,
		from: `				eq(notificationDeliveries.id, claim.id),
				eq(notificationDeliveries.attempts, claim.attempts),
				inArray(notificationDeliveries.status, [...FENCEABLE]),
			),
		)
		.returning({ id: notificationDeliveries.id });

	return row ? decision : null;`,
		to: `				eq(notificationDeliveries.id, claim.id),
				inArray(notificationDeliveries.status, [...FENCEABLE]),
			),
		)
		.returning({ id: notificationDeliveries.id });

	return row ? decision : null;`,
	},
	{
		id: 'outbox-reclaims-running',
		guarantee: 'durable-step-execution#lease-paired-fence',
		behavior: 'Deliveries still being sent are taken back at once and sent twice.',
		file: OUTBOX,
		from: "			sql`${notificationDeliveries.status} = 'processing'\n			    AND ${notificationDeliveries.attemptedAt} < now() - make_interval(secs => ${leaseSecs})`,",
		to: "			sql`${notificationDeliveries.status} = 'processing'`,",
	},
	{
		id: 'outbox-claims-locked-rows',
		guarantee: 'durable-step-execution#conditional-transitions',
		behavior: 'Concurrent workers wait for each other’s rows instead of skipping them.',
		file: OUTBOX,
		from: 'FOR UPDATE SKIP LOCKED\n		) AS c',
		to: 'FOR UPDATE\n		) AS c',
		tolerated: 'The claim is one statement, so the wait lasts as long as another claim; no delivery is claimed twice.',
	},
	{
		id: 'proposal-approve-after-reject',
		guarantee: 'durable-step-execution#conditional-transitions',
		behavior: 'A change the user rejected can still be approved.',
		file: PROPOSALS,
		from: "eq(agentProposal.status, 'pending'), notExpired()",
		to: 'notExpired()',
	},
	{
		id: 'proposal-commits-behind-failure',
		guarantee: 'durable-step-execution#lease-paired-fence',
		behavior: 'A stalled run goes on writing after it was declared interrupted.',
		file: PROPOSALS,
		from: `		.where(and(eq(agentProposal.id, id), eq(agentProposal.status, 'executing')))
		.for('update');`,
		to: `		.where(eq(agentProposal.id, id))
		.for('update');`,
	},
	{
		id: 'rag-vector-search-every-owner',
		guarantee: 'layered-rag#single-tenant-filter',
		behavior: 'The meaning search ranks every user’s text, so foreign text pushes out the user’s own.',
		file: CONTEXTUAL,
		from: `			WHERE c.user_id = \${userId}
			  AND c.embedding IS NOT NULL
			  \${sourceScope(userId, source)}
			ORDER BY distance`,
		to: `			WHERE c.embedding IS NOT NULL
			  \${sourceScope(userId, source)}
			ORDER BY distance`,
	},
	{
		id: 'rag-final-read-every-owner',
		guarantee: 'layered-rag#single-tenant-filter',
		behavior: 'The last read no longer checks the owner; the two searches before it still do.',
		file: CONTEXTUAL,
		from: 'JOIN retrieval.chunk c ON c.id = f.id AND c.user_id = ${userId}',
		to: 'JOIN retrieval.chunk c ON c.id = f.id',
		tolerated: 'Both searches before it filter by owner, so no other owner’s id reaches this read.',
	},
	{
		id: 'rag-parent-search-every-owner',
		guarantee: 'layered-rag#single-tenant-filter',
		behavior: 'The search over paragraphs starts from every user’s text.',
		file: PARENT_CHILD,
		from: `			WHERE c.user_id = \${userId}
			  AND c.embedding IS NOT NULL
			  AND c.level = 'paragraph'`,
		to: `			WHERE c.embedding IS NOT NULL
			  AND c.level = 'paragraph'`,
	},
	{
		id: 'rag-graph-seeds-every-owner',
		guarantee: 'layered-rag#single-tenant-filter',
		behavior: 'The graph search starts from every user’s text.',
		file: GRAPH_TIER,
		from: `		WHERE c.user_id = \${userId}
		  AND c.embedding IS NOT NULL`,
		to: `		WHERE c.embedding IS NOT NULL`,
	},
	{
		id: 'answer-link-any-host',
		guarantee: 'untrusted-content-boundary#no-image-unlisted-link',
		behavior: 'A link the assistant wrote can carry data to any site.',
		file: MARKDOWN,
		from: 'if (untrusted && url && !TRUSTED_LINK_HOSTS.has(url.hostname)) {',
		to: 'if (untrusted && !url) {',
	},
	{
		id: 'answer-link-host-suffix',
		guarantee: 'untrusted-content-boundary#no-image-unlisted-link',
		behavior: 'A host that only ends in a trusted name (evilgithub.com) counts as trusted.',
		file: MARKDOWN,
		from: '!TRUSTED_LINK_HOSTS.has(url.hostname)',
		to: '![...TRUSTED_LINK_HOSTS].some((host) => url.hostname.endsWith(host))',
	},
	{
		id: 'answer-image',
		guarantee: 'untrusted-content-boundary#no-image-unlisted-link',
		behavior: 'An image in an answer loads by itself and reports the reader to its host.',
		file: MARKDOWN,
		from: "	'span',\n	'div',\n];",
		to: "	'span',\n	'div',\n	'img',\n];",
	},
	{
		id: 'result-closes-its-frame',
		guarantee: 'untrusted-content-boundary#user-results-escaped',
		behavior: 'Text in a tool result can close its frame and speak as the application.',
		file: UNTRUSTED,
		from: '${escapeXmlText(text)}',
		to: '${text}',
	},
	{
		id: 'result-undeclared-trusted',
		guarantee: 'untrusted-content-boundary#origin-reach-declared',
		behavior: 'The result of a tool nobody declared is trusted.',
		file: UNTRUSTED,
		from: "?? INFRA_RESULT_ORIGIN[toolName] ?? 'user'",
		to: "?? INFRA_RESULT_ORIGIN[toolName] ?? 'system'",
	},
	{
		id: 'work-shared-across-owners',
		guarantee: 'bounded-work-coalescing#exact-identity-joins',
		behavior: 'Two users asking for the same work receive one shared result.',
		file: COALESCING,
		from: 'JSON.stringify([identity.scope, identity.work])',
		to: 'JSON.stringify([identity.work])',
	},
	{
		id: 'work-key-ambiguous',
		guarantee: 'bounded-work-coalescing#exact-identity-joins',
		behavior: 'Owner and work are glued together, so two different pairs can read as one.',
		file: COALESCING,
		from: 'JSON.stringify([identity.scope, identity.work])',
		to: '`${identity.scope}${identity.work}`',
	},
	{
		id: 'work-starts-for-nobody',
		guarantee: 'bounded-work-coalescing#leave-without-cancelling',
		behavior: 'A caller that already gave up still starts the expensive work.',
		file: COALESCING,
		from: '			if (signal?.aborted) return Promise.reject(signal.reason);\n',
		to: '',
	},
	{
		id: 'work-gone-caller-counted',
		guarantee: 'bounded-work-coalescing#leave-without-cancelling',
		behavior: 'A caller that already gave up counts as waiting, so the run is not stopped when the others leave.',
		file: COALESCING,
		from: '		if (signal.aborted) {',
		to: '		if (false as boolean) {',
	},
	{
		id: 'work-failure-not-told',
		guarantee: 'bounded-work-coalescing#shared-outcome-not-memoized',
		behavior: 'When the work fails, a caller that may still give up waits for ever.',
		file: COALESCING,
		from: '					reject(error);',
		to: '					void error;',
	},
	{
		id: 'work-one-over-budget',
		guarantee: 'bounded-work-coalescing#admission-atomic',
		behavior: 'One run more than declared is admitted.',
		file: COALESCING,
		from: 'if (slotsHeld >= maxConcurrent) {',
		to: 'if (slotsHeld > maxConcurrent) {',
	},
	{
		id: 'work-slot-freed-early',
		guarantee: 'bounded-work-coalescing#leave-without-cancelling',
		behavior: 'An abandoned run gives its slot away while its work still runs.',
		file: COALESCING,
		from: 'if (slotsHeld >= maxConcurrent) {',
		to: 'if (runs.size >= maxConcurrent) {',
	},
	{
		id: 'work-cancelled-for-everyone',
		guarantee: 'bounded-work-coalescing#leave-without-cancelling',
		behavior: 'One participant leaving cancels the work of all others.',
		file: COALESCING,
		from: 'if (entry.participants > 0 || runs.get(key) !== entry) return;',
		to: 'if (runs.get(key) !== entry) return;',
	},
	{
		id: 'render-budget-shared-with-accounts',
		guarantee: 'static-delivery#request-state-budgeted',
		behavior: 'Signed-in readers spend the budget of all visitors.',
		file: RENDER_BUDGET,
		from: "const counted = account ? budgets.accounts.limit(account) : budgets.visitors.limit('instance');",
		to: "const counted = budgets.visitors.limit('instance');",
	},
	{
		id: 'render-budget-suspended-account',
		guarantee: 'static-delivery#request-state-budgeted',
		behavior: 'A suspended account gets a render budget of its own.',
		file: RENDER_BUDGET,
		from: 'return reader && !reader.banned ?',
		to: 'return reader ?',
	},
	{
		id: 'render-budget-never-refuses',
		guarantee: 'static-delivery#request-state-budgeted',
		behavior: 'Past the budget every page is still rendered.',
		file: RENDER_BUDGET,
		from: "if ((await counted).success) return 'render';",
		to: "if (await counted) return 'render';",
	},
	{
		id: 'cache-personal-without-owner',
		guarantee: 'hierarchical-cache#declared-owner-scope',
		behavior: 'A personal value may be stored without an owner.',
		file: TIERED,
		from: "policy.scope === 'per-user' && !parts.owner",
		to: "policy.scope === 'per-user' && parts.owner === null",
	},
	{
		id: 'cache-personal-in-shared',
		guarantee: 'hierarchical-cache#declared-owner-scope',
		behavior: 'A personal value may be stored under a policy everyone reads.',
		file: TIERED,
		from: "if (policy.scope === 'shared' && parts.owner) {",
		to: "if (policy.scope === 'shared' && parts.owner === null) {",
	},
	{
		id: 'cache-owner-not-encoded',
		guarantee: 'hierarchical-cache#declared-owner-scope',
		behavior: 'An owner id with a colon can spell another owner’s key.',
		file: TIERED,
		from: 'encodeURIComponent(parts.owner)',
		to: 'parts.owner',
	},
	...IDENTITY_BEHAVIORS,
	...CONSEQUENCE_BEHAVIORS,
];
