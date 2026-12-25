import type { IncorrectBehavior } from './incorrect-behaviors.ts';

const PROPOSALS = 'src/lib/server/db/ai/proposals.ts';
const LIFECYCLE = 'src/lib/server/ai/proposals/lifecycle.ts';
const DESK_EXECUTE = 'src/lib/server/ai/tools/desk-execute.ts';
const EXECUTE = 'src/lib/server/ai/proposals/execute-proposal.ts';
const REVERT = 'src/lib/server/ai/proposals/revert-proposal.ts';
const BOUNDARY = 'src/lib/server/ai/proposals/approval-boundary.ts';
const EXTERNAL = 'src/lib/server/external-operations/execution.ts';
const EXTERNAL_ROWS = 'src/lib/server/db/ai/external-operations.ts';
const ERASURE = 'src/lib/server/privacy/mutations.ts';
const REPORT = 'src/lib/server/privacy/report.ts';
const CONSENT = 'src/lib/server/analytics/consent.ts';
const COLLECTOR = 'src/lib/server/analytics/collector.hook.ts';
const DESK_RETENTION = 'src/lib/server/jobs/desk-retention.ts';
const RETRIEVAL_RETENTION = 'src/lib/server/jobs/retrieval-retention.ts';
const ANALYTICS_CLEANUP = 'src/lib/server/jobs/analytics-cleanup.ts';

export const CONSEQUENCE_BEHAVIORS: readonly IncorrectBehavior[] = [
	{
		id: 'approval-by-a-stranger',
		guarantee: 'deskbot-approval-gate#approval-single-use',
		behavior: "Another account approves, denies or reads someone's plan.",
		file: LIFECYCLE,
		from: 'return proposal && proposal.userId === userId ? proposal : null;',
		to: 'return proposal;',
	},
	{
		id: 'approval-after-its-window',
		guarantee: 'deskbot-approval-gate#approval-single-use',
		behavior: 'A plan is approved after its 15 minutes are over.',
		file: PROPOSALS,
		from: "eq(agentProposal.status, 'pending'), notExpired()",
		to: "eq(agentProposal.status, 'pending')",
	},
	{
		id: 'approval-run-after-its-window',
		guarantee: 'deskbot-approval-gate#approval-single-use',
		behavior: 'A plan approved in time runs long after its window closed.',
		file: PROPOSALS,
		from: "eq(agentProposal.status, 'approved'), notExpired()",
		to: "eq(agentProposal.status, 'approved')",
	},
	{
		id: 'approval-claimed-in-any-state',
		guarantee: 'deskbot-approval-gate#approval-single-use',
		behavior: 'A plan that already ran, or was denied, can be claimed for another run.',
		file: PROPOSALS,
		from: "eq(agentProposal.status, 'approved'), notExpired()",
		to: 'notExpired()',
		uncitedTests: ['src/lib/server/db/ai/proposals.pglite.test.ts'],
	},
	{
		id: 'approval-widens-scopes',
		guarantee: 'deskbot-approval-gate#approval-binds-execution',
		behavior: 'An approved plan runs with every permission instead of those the user saw.',
		file: EXECUTE,
		from: 'const scopes = (proposal.consentScopes ?? []) as DeskToolScope[];',
		to: "const scopes = ['desk:read', 'desk:write', 'desk:create', 'desk:delete'] as DeskToolScope[];",
	},
	{
		id: 'approval-ignores-moved-file',
		guarantee: 'deskbot-approval-gate#approval-binds-execution',
		behavior: 'An approved plan overwrites a file that changed after the user reviewed it.',
		file: DESK_EXECUTE,
		from: '{ cells: merged.cells, expectedVersion: target.version }',
		to: '{ cells: merged.cells, expectedVersion: sheet.spreadsheet.version }',
	},
	{
		id: 'approval-renames-moved-file',
		guarantee: 'deskbot-approval-gate#approval-binds-execution',
		behavior: 'An approved rename replaces the name that the user gave the file after the review.',
		file: DESK_EXECUTE,
		from: "					if (lock.status === 'changed') return conflict();\n					const result = await renameFile",
		to: '					const result = await renameFile',
	},
	{
		id: 'approval-deletes-moved-file',
		guarantee: 'deskbot-approval-gate#approval-binds-execution',
		behavior: 'An approved deletion removes a file that the user changed after the review.',
		file: DESK_EXECUTE,
		from: "					if (lock.status === 'changed') return conflict();\n					const result = await deleteFile",
		to: '					const result = await deleteFile',
	},
	{
		id: 'approval-request-of-another-user',
		guarantee: 'deskbot-approval-gate#tool-layer-sentinel',
		behavior: "An approval request issued for one user is accepted in another user's turn.",
		file: BOUNDARY,
		from: '	if (actorId !== undefined && issue.actorId !== actorId) return null;\n',
		to: '',
	},
	{
		id: 'approval-request-of-another-tool',
		guarantee: 'deskbot-approval-gate#tool-layer-sentinel',
		behavior: 'A request issued to one tool is accepted as the request of another.',
		file: BOUNDARY,
		from: '	if (issue.toolName !== invocation.toolName) return null;\n',
		to: '',
	},
	{
		id: 'approval-request-outside-policy',
		guarantee: 'deskbot-approval-gate#tool-layer-sentinel',
		behavior: 'A tool raises an approval that its policy does not allow.',
		file: BOUNDARY,
		from: 'return policyAllows(issue, invocation.toolName, output) ? output : null;',
		to: 'return output;',
	},
	{
		id: 'undo-by-a-stranger',
		guarantee: 'deskbot-approval-gate#undo-owner-only',
		behavior: "Another account spends the one undo of someone's plan.",
		file: PROPOSALS,
		from: ' and ${conversation.userId} = ${userId})`',
		to: ')`',
	},
	{
		id: 'undo-twice',
		guarantee: 'deskbot-approval-gate#undo-is-compensation',
		behavior: 'A plan that was undone can be undone again.',
		file: PROPOSALS,
		from: '				isNull(agentProposal.revertStatus),\n',
		to: '',
		uncitedTests: [
			'src/lib/server/ai/proposals/approval-model.pglite.test.ts',
			'src/lib/server/ai/proposals/lifecycle.pglite.test.ts',
		],
	},
	{
		id: 'undo-overwrites-later-work',
		guarantee: 'deskbot-approval-gate#undo-is-compensation',
		behavior: 'Undoing a rename overwrites the name the user gave the file afterwards.',
		file: REVERT,
		from: `			if (lock.status === 'changed') return changed();
			const renamed`,
		to: '			const renamed',
	},
	{
		id: 'undo-deletes-later-work',
		guarantee: 'deskbot-approval-gate#undo-is-compensation',
		behavior: 'Undoing a created file deletes what the user wrote into it afterwards.',
		file: REVERT,
		from: `			if (lock.status === 'changed') return changed();
			const deleted`,
		to: '			const deleted',
	},
	{
		id: 'external-by-a-stranger',
		guarantee: 'mcp-client',
		behavior: "Another account sends someone's approved call to an outside service.",
		file: EXTERNAL,
		from: "			if (row.userId !== actor.userId) return { kind: 'refused', reason: 'not_owner' };\n",
		to: '',
	},
	{
		id: 'external-changed-arguments',
		guarantee: 'mcp-client',
		behavior: 'The outside service receives other arguments than the user approved.',
		file: EXTERNAL,
		from: 'if (externalArgumentsDigest(row.arguments) !== row.argumentsDigest) {',
		to: 'if (row.argumentsDigest === null) {',
	},
	{
		id: 'external-quoted-content-unasked',
		guarantee: 'mcp-client',
		behavior: 'Text quoted from the user’s documents leaves without the extra confirmation.',
		file: EXTERNAL,
		from: "disclosure.contentClass === 'quotes_read_content' && approveOptions.authorizeQuotedContent !== true",
		to: "disclosure.contentClass === 'quotes_read_content' && approveOptions.authorizeQuotedContent === false",
	},
	{
		id: 'external-policy-not-rechecked',
		guarantee: 'mcp-client',
		behavior: 'A call runs although the service or the policy changed after the approval.',
		file: EXTERNAL,
		from: 'if (!verified.ok) return settle(refusedBeforeSending(verified.reason));',
		to: '',
	},
	{
		id: 'external-check-failure-passes',
		guarantee: 'mcp-client',
		behavior: 'When the check before sending fails, the call is sent anyway.',
		file: EXTERNAL,
		from: "verified = { ok: false, reason: 'verification_failed' };",
		to: 'verified = { ok: true } as never;',
	},
	{
		id: 'external-lost-answer-as-unsent',
		guarantee: 'mcp-client',
		behavior: 'A call that may have arrived is reported as never sent, so the user repeats it.',
		file: EXTERNAL,
		from: "result = { outcome: 'unknown', delivery: 'possibly_sent', reason: 'adapter_error' };",
		to: "result = { outcome: 'failed', delivery: 'not_sent', reason: 'adapter_error' };",
	},
	{
		id: 'external-crash-as-unsent',
		guarantee: 'mcp-client',
		behavior: 'After a crash during a call, the call is reported as never sent.',
		file: EXTERNAL_ROWS,
		from: "status: 'unknown', delivery: 'possibly_sent', reason: 'interrupted'",
		to: "status: 'failed', delivery: 'not_sent', reason: 'interrupted'",
	},
	{
		id: 'external-sent-without-marker',
		guarantee: 'mcp-client',
		behavior: 'A run that lost its claim still sends the call.',
		file: EXTERNAL,
		from: '		if (!(await markExternalDispatched(row.proposalId, claimToken))) return null;\n',
		to: '		await markExternalDispatched(row.proposalId, claimToken);\n',
	},
	{
		id: 'external-claimed-twice',
		guarantee: 'mcp-client',
		behavior: 'One approval is claimed twice, so the call can be sent twice.',
		file: EXTERNAL_ROWS,
		from: `						eq(agentProposal.status, 'approved'),
						sql\`\${agentProposal.expiresAt} > now()\`,
					),
				)
				.returning({ id: agentProposal.id });
			if (!proposal) return null;
			const [row] = await tx
				.update(agentExternalOperation)
				.set({ status: 'claimed', claimToken, claimedAt: sql\`now()\` })
				.where(
					and(
						eq(agentExternalOperation.proposalId, proposalId),
						eq(agentExternalOperation.status, 'pending'),
`,
		to: `						sql\`\${agentProposal.expiresAt} > now()\`,
					),
				)
				.returning({ id: agentProposal.id });
			if (!proposal) return null;
			const [row] = await tx
				.update(agentExternalOperation)
				.set({ status: 'claimed', claimToken, claimedAt: sql\`now()\` })
				.where(
					and(
						eq(agentExternalOperation.proposalId, proposalId),
`,
	},
	{
		id: 'external-claim-skips-proposal',
		guarantee: 'mcp-client',
		behavior: 'The claim no longer looks at the state of the proposal, only at the state of the call.',
		file: EXTERNAL_ROWS,
		from: `						eq(agentProposal.id, proposalId),
						eq(agentProposal.status, 'approved'),
`,
		to: '						eq(agentProposal.id, proposalId),\n',
		tolerated:
			'The call has its own state in the same transaction, and only a pending one can be claimed. The proposal was approved one statement earlier, and an approved proposal cannot be denied.',
	},
	{
		id: 'erasure-forgets-graph',
		guarantee: 'gdpr-data-rights',
		behavior: 'The account is deleted while its knowledge graph stays, and nobody knows whose it was.',
		file: ERASURE,
		from: "			throw new ErasureIncompleteError('graph_unreachable');\n",
		to: '',
	},
	{
		id: 'erasure-forgets-unconfigured-graph',
		guarantee: 'gdpr-data-rights',
		behavior: 'Without graph settings, the deletion ends as complete although graph data may exist.',
		file: ERASURE,
		from: "		throw new ErasureIncompleteError('graph_unconfigured');\n",
		to: '',
	},
	{
		id: 'erasure-forgets-files',
		guarantee: 'gdpr-data-rights',
		behavior: 'A profile picture that could not be deleted stays for good after the account is gone.',
		file: ERASURE,
		from: "	if (objects.failed > 0) throw new ErasureIncompleteError('objects');\n",
		to: '',
	},
	{
		id: 'erasure-misses-late-upload',
		guarantee: 'gdpr-data-rights',
		behavior: 'An image uploaded during the deletion stays in storage without an owner.',
		file: ERASURE,
		from: "		if (stored.some(({ storageKey }) => !objects.swept.has(storageKey))) throw new ErasureIncompleteError('objects');\n",
		to: '',
	},
	{
		id: 'erasure-misses-late-document',
		guarantee: 'gdpr-data-rights',
		behavior: 'A document added during the deletion leaves graph data behind.',
		file: ERASURE,
		from: "		if (since.liveMirrored > 0 || since.writesInFlight > 0) throw new ErasureIncompleteError('write_in_flight');\n",
		to: '',
	},
	{
		id: 'export-comments-of-everyone',
		guarantee: 'gdpr-data-rights',
		behavior: 'The data export contains the comments of all users.',
		file: REPORT,
		from: `				.where(eq(comment.authorId, userId))
				.orderBy(comment.createdAt);`,
		to: '				.orderBy(comment.createdAt);',
		uncitedTests: ['src/lib/server/privacy/report-ownership.pglite.test.ts'],
	},
	{
		id: 'export-applications-of-everyone',
		guarantee: 'gdpr-data-rights',
		behavior: 'The data export lists the connected applications of all users.',
		file: REPORT,
		from: `				.innerJoin(oauthClient, eq(oauthClient.clientId, oauthConsent.clientId))
				.where(eq(oauthConsent.userId, userId));`,
		to: '				.innerJoin(oauthClient, eq(oauthClient.clientId, oauthConsent.clientId));',
		uncitedTests: ['src/lib/server/privacy/report-ownership.pglite.test.ts'],
	},
	{
		id: 'export-earlier-address-unmasked',
		guarantee: 'gdpr-data-rights',
		behavior: 'The data export shows the full address of earlier sessions.',
		file: REPORT,
		from: '(isCurrent ? s.ipAddress : maskIp(s.ipAddress))',
		to: 's.ipAddress',
	},
	{
		id: 'consent-retired-choice-counts',
		guarantee: 'consent-cookies',
		behavior: 'An old or made-up cookie value counts as consent to analytics.',
		file: CONSENT,
		from: "	if (raw === 'necessary' || raw === 'analytics') return raw;\n	return 'necessary';",
		to: "	return !raw || raw === 'necessary' ? 'necessary' : 'analytics';",
	},
	{
		id: 'consent-session-cookie-unasked',
		guarantee: 'consent-gated-sessions',
		behavior: 'A visitor who declined still gets the analytics session cookie.',
		file: COLLECTOR,
		from: `		if (analyticsConsent) {
			const sessionCookie`,
		to: `		if (consentTier) {
			const sessionCookie`,
	},
	{
		id: 'consent-withdrawn-cookie-stays',
		guarantee: 'consent-gated-sessions',
		behavior: 'After consent is withdrawn, the analytics session cookie stays.',
		file: COLLECTOR,
		from: "			event.cookies.delete(SESSION_COOKIE, { path: '/' });\n",
		to: '',
	},
	{
		id: 'consent-account-tracked-anyway',
		guarantee: 'consent-gated-sessions',
		behavior: 'The page views of signed-in people are stored although they declined.',
		file: COLLECTOR,
		from: `		analyticsConsent &&
		event.request.method === 'GET' &&
		userSurface &&`,
		to: `		event.request.method === 'GET' &&
		userSurface &&`,
	},
	{
		id: 'retention-deletes-live-files',
		guarantee: 'data-retention',
		behavior: 'The daily clean-up deletes files that are old but were never put in the trash.',
		file: DESK_RETENTION,
		from: 'and(isNotNull(file.deletedAt), lt(file.deletedAt, fileCutoff))',
		to: 'lt(file.updatedAt, fileCutoff)',
	},
	{
		id: 'retention-forgets-graph-duty',
		guarantee: 'data-retention',
		behavior: 'A document whose graph data still has to be removed is deleted, and the duty with it.',
		file: RETRIEVAL_RETENTION,
		from: "				or(isNull(document.graphMirror), ne(document.graphMirror, 'pending_removal')),\n",
		to: '',
		uncitedTests: ['src/lib/server/retrieval/retirement.pglite.test.ts'],
	},
	{
		id: 'retention-keeps-visitor-salts',
		guarantee: 'data-retention',
		behavior: 'The daily salts are never deleted, so old visits can still be matched to a person.',
		file: ANALYTICS_CLEANUP,
		from: "	await sweepVisitorDaySalts(retentionCutoff('visitor-day-salts').toISOString().slice(0, 10));\n",
		to: '',
	},
	{
		id: 'retention-keeps-account-events',
		guarantee: 'data-retention',
		behavior: 'The page views of signed-in people are kept for good.',
		file: ANALYTICS_CLEANUP,
		from: '	await db.delete(userEvents).where(lt(userEvents.timestamp, userEventCutoff));\n',
		to: '',
	},
];
