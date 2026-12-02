/**
 * Stage 8B persistence constraints, exercised at the database: every composite owner FK, every
 * actor-attribution CHECK and every vocabulary CHECK refuses an invalid insert AND an invalid
 * update, and accepts the valid shape. Raw SQL on purpose: these are the rules a writer that
 * bypasses the domain functions (a script, a console, a future tool) still meets.
 *
 * The rules and their rationale: docs/blueprint/architecture/pattern-ontology-engineering/stage-8b.md.
 */
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestDb } from '#lib/server/test/db.ts';

let client: PGlite;

beforeAll(async () => {
	({ client } = await createTestDb());
});

afterAll(async () => {
	await client?.close();
});

/** Run a statement in a savepoint-free transaction and report the constraint it violated. */
async function refused(statement: string): Promise<string | null> {
	try {
		await client.exec(`BEGIN; ${statement}; COMMIT;`);
		return null;
	} catch (err) {
		await client.exec('ROLLBACK');
		return (err as { constraint?: string }).constraint ?? String((err as { message?: unknown }).message ?? err);
	}
}

/**
 * The same, with user triggers off (`session_replication_role = replica`): the CHECK constraints
 * alone. The attribution trigger refuses most of these shapes first; this proves the CHECK is a
 * rule of its own, not an accident of trigger order. FK triggers are off too: use only for CHECKs.
 */
async function refusedByCheck(statement: string): Promise<string | null> {
	return refused(`SET LOCAL session_replication_role = replica; ${statement}`);
}

async function ok(statement: string) {
	await client.exec(statement);
}

beforeEach(async () => {
	await client.exec(`
		TRUNCATE auth."user", ai.conversation, retrieval.document, retrieval.collection, blog.domain CASCADE;
		INSERT INTO auth."user" (id, name, email) VALUES ('u_a', 'A', 'a@example.com'), ('u_b', 'B', 'b@example.com');
	`);
});

describe('P-4 — placements stay inside their owner’s tree', () => {
	beforeEach(async () => {
		await ok(`
			INSERT INTO desk.folder (id, user_id, name) VALUES ('fa', 'u_a', 'a'), ('fb', 'u_b', 'b');
			INSERT INTO blog.post_folder (id, user_id, name) VALUES ('pfa', 'u_a', 'a'), ('pfb', 'u_b', 'b');
			INSERT INTO blog.asset_folder (id, user_id, name) VALUES ('afa', 'u_a', 'a'), ('afb', 'u_b', 'b');
			INSERT INTO desk.workspace (id, user_id, name, layout, sort_order) VALUES ('wa', 'u_a', 'a', '{}', 0), ('wb', 'u_b', 'b', '{}', 0);
		`);
	});

	it.each([
		[
			'desk file in another user’s folder',
			`INSERT INTO desk.file (id, user_id, type, folder_id) VALUES ('x', 'u_a', 'markdown', 'fb')`,
			'desk_file_folder_owner_fk',
		],
		[
			'desk folder under another user’s folder',
			`INSERT INTO desk.folder (id, user_id, parent_id, name) VALUES ('x', 'u_a', 'fb', 'x')`,
			'desk_folder_parent_owner_fk',
		],
		[
			'post folder under another user’s folder',
			`INSERT INTO blog.post_folder (id, user_id, parent_id, name) VALUES ('x', 'u_a', 'pfb', 'x')`,
			'blog_post_folder_parent_owner_fk',
		],
		[
			'asset folder under another user’s folder',
			`INSERT INTO blog.asset_folder (id, user_id, parent_id, name) VALUES ('x', 'u_a', 'afb', 'x')`,
			'blog_asset_folder_parent_owner_fk',
		],
		[
			'post in another user’s folder',
			`INSERT INTO blog.post (id, slug, author_id, folder_id) VALUES ('x', 'x', 'u_a', 'pfb')`,
			'blog_post_folder_owner_fk',
		],
		[
			'asset in another user’s folder',
			`INSERT INTO blog.asset (id, uploader_id, file_name, mime_type, file_size, storage_key, folder_id) VALUES ('x', 'u_a', 'f', 'image/png', 1, 'k', 'afb')`,
			'blog_asset_folder_owner_fk',
		],
		[
			'active workspace of another user',
			`INSERT INTO desk.workspace_active (user_id, workspace_id) VALUES ('u_a', 'wb')`,
			'desk_workspace_active_workspace_owner_fk',
		],
		[
			'post without author in a folder',
			`INSERT INTO blog.post (id, slug, author_id, author_attribution, folder_id) VALUES ('x', 'x', NULL, 'erased', 'pfa')`,
			'blog_post_folder_needs_author',
		],
	])('refuses an insert: %s', async (_label, statement, constraint) => {
		expect(await (constraint.endsWith('_needs_author') ? refusedByCheck : refused)(statement)).toBe(constraint);
	});

	it('refuses the same placements as updates, and accepts the owner’s own', async () => {
		await ok(`
			INSERT INTO desk.file (id, user_id, type, folder_id) VALUES ('fi', 'u_a', 'markdown', 'fa');
			INSERT INTO blog.post (id, slug, author_id, folder_id) VALUES ('po', 'po', 'u_a', 'pfa');
			INSERT INTO desk.workspace_active (user_id, workspace_id) VALUES ('u_a', 'wa');
		`);
		expect(await refused(`UPDATE desk.file SET folder_id = 'fb' WHERE id = 'fi'`)).toBe('desk_file_folder_owner_fk');
		expect(await refused(`UPDATE desk.file SET user_id = 'u_b' WHERE id = 'fi'`)).toBe('desk_file_folder_owner_fk');
		expect(await refused(`UPDATE blog.post SET folder_id = 'pfb' WHERE id = 'po'`)).toBe('blog_post_folder_owner_fk');
		expect(await refused(`UPDATE desk.folder SET parent_id = 'fb' WHERE id = 'fa'`)).toBe(
			'desk_folder_parent_owner_fk',
		);
		expect(await refused(`UPDATE desk.workspace_active SET workspace_id = 'wb' WHERE user_id = 'u_a'`)).toBe(
			'desk_workspace_active_workspace_owner_fk',
		);
	});

	it('a folder that still holds a placement cannot be deleted (NO ACTION); an empty one can', async () => {
		await ok(
			`INSERT INTO desk.file (id, user_id, type, folder_id, deleted_at) VALUES ('fi', 'u_a', 'markdown', 'fa', now())`,
		);
		expect(await refused(`DELETE FROM desk.folder WHERE id = 'fa'`)).toBe('desk_file_folder_owner_fk');
		await ok(`UPDATE desk.file SET folder_id = NULL WHERE id = 'fi'; DELETE FROM desk.folder WHERE id = 'fa'`);
	});

	it('a folder subtree still cascades with its parent', async () => {
		await ok(`
			INSERT INTO desk.folder (id, user_id, parent_id, name) VALUES ('fa2', 'u_a', 'fa', 'child');
			DELETE FROM desk.folder WHERE id = 'fa';
		`);
		expect((await client.query(`SELECT count(*)::int AS n FROM desk.folder WHERE id = 'fa2'`)).rows).toEqual([
			{ n: 0 },
		]);
	});
});

describe('P-5 — a child names a parent of its own parent', () => {
	beforeEach(async () => {
		await ok(`
			INSERT INTO ai.conversation (id, user_id, title) VALUES ('c1', 'u_a', 't'), ('c2', 'u_a', 't');
			INSERT INTO ai.message (id, conversation_id, role, content) VALUES ('m1', 'c1', 'assistant', 'x'), ('m2', 'c2', 'assistant', 'x');
			INSERT INTO blog.post (id, slug, author_id) VALUES ('p1', 'p1', 'u_a'), ('p2', 'p2', 'u_a');
			INSERT INTO blog.revision (id, post_id, revision_number, title, markdown, locale, content_hash, author_id)
				VALUES ('r1', 'p1', 1, 't', 'm', 'en', 'h', 'u_a'), ('r2', 'p2', 1, 't', 'm', 'en', 'h', 'u_a'), ('r1de', 'p1', 1, 't', 'm', 'de', 'h', 'u_a');
		`);
	});

	it.each([
		[
			'a proposal citing another conversation’s message',
			`INSERT INTO ai.agent_proposal (id, conversation_id, user_id, message_id, payload, expires_at) VALUES ('x', 'c1', 'u_a', 'm2', '[]', now())`,
			'agent_proposal_message_conversation_fk',
		],
		[
			'a turn for another conversation’s message',
			`INSERT INTO ai.turn (message_id, conversation_id, user_id, surface, request_id, profile_version, outcome, timings, awareness, activations, grounding, attempts, citations) VALUES ('m2', 'c1', 'u_a', 'chatbot', 'r', 'p', 'ok', '{}', '{}', '[]', '[]', '[]', '[]')`,
			'turn_message_conversation_fk',
		],
		[
			'a model call for another conversation’s message',
			`INSERT INTO ai.model_call (id, conversation_id, message_id, step_index) VALUES ('x', 'c1', 'm2', 0)`,
			'model_call_message_conversation_fk',
		],
		[
			'another post’s revision published',
			`INSERT INTO blog.published_revision (post_id, locale, revision_id) VALUES ('p1', 'en', 'r2')`,
			'blog_published_revision_revision_fk',
		],
		[
			'another locale’s revision published',
			`INSERT INTO blog.published_revision (post_id, locale, revision_id) VALUES ('p1', 'en', 'r1de')`,
			'blog_published_revision_revision_fk',
		],
	])('refuses %s', async (_label, statement, constraint) => {
		expect(await refused(statement)).toBe(constraint);
	});

	it('refuses repointing a published revision, accepts its own', async () => {
		await ok(`INSERT INTO blog.published_revision (post_id, locale, revision_id) VALUES ('p1', 'en', 'r1')`);
		expect(await refused(`UPDATE blog.published_revision SET revision_id = 'r2' WHERE post_id = 'p1'`)).toBe(
			'blog_published_revision_revision_fk',
		);
	});
});

describe('P-6 / P-7 — denormalized owners equal the parent’s owner', () => {
	beforeEach(async () => {
		await ok(`
			INSERT INTO ai.conversation (id, user_id, title) VALUES ('c1', 'u_a', 't');
			INSERT INTO ai.message (id, conversation_id, role, content) VALUES ('m1', 'c1', 'assistant', 'x');
			INSERT INTO retrieval.embedding_model (id, provider, model_name, dimensions) VALUES ('e', 'google', 'm', 1536) ON CONFLICT DO NOTHING;
			INSERT INTO retrieval.document (id, user_id, title, source, content_hash, graph_mirror) VALUES ('d1', 'u_a', 't', 'upload', 'h', 'skipped');
			INSERT INTO retrieval.collection (id, user_id, name) VALUES ('col1', 'u_a', 'n');
		`);
	});

	it.each([
		[
			'a chunk owned by someone other than its document’s owner',
			`INSERT INTO retrieval.chunk (id, document_id, user_id, level, position, content, token_count, content_hash) VALUES ('x', 'd1', 'u_b', 'paragraph', 0, 'c', 1, 'h')`,
			'chunk_document_owner_fk',
		],
		[
			'a corpus map owned by someone other than its collection’s owner',
			`INSERT INTO retrieval.corpus_map (id, user_id, collection_id, title, body) VALUES ('x', 'u_b', 'col1', 't', 'b')`,
			'corpus_map_collection_owner_fk',
		],
		[
			'a turn owned by someone other than its conversation’s owner',
			`INSERT INTO ai.turn (message_id, conversation_id, user_id, surface, request_id, profile_version, outcome, timings, awareness, activations, grounding, attempts, citations) VALUES ('m1', 'c1', 'u_b', 'chatbot', 'r', 'p', 'ok', '{}', '{}', '[]', '[]', '[]', '[]')`,
			'turn_conversation_owner_fk',
		],
		[
			'a proposal owned by someone other than its conversation’s owner',
			`INSERT INTO ai.agent_proposal (id, conversation_id, user_id, message_id, payload, expires_at) VALUES ('x', 'c1', 'u_b', 'm1', '[]', now())`,
			'agent_proposal_conversation_owner_fk',
		],
		[
			'a proposal approved by someone other than its owner',
			`INSERT INTO ai.agent_proposal (id, conversation_id, user_id, message_id, payload, expires_at, status, approved_by, approved_at) VALUES ('x', 'c1', 'u_a', 'm1', '[]', now(), 'approved', 'u_b', now())`,
			'agent_proposal_owner_acts',
		],
	])('refuses %s', async (_label, statement, constraint) => {
		expect(await refused(statement)).toBe(constraint);
	});

	it('refuses an external operation for another user’s proposal, and the update that would make one', async () => {
		await ok(
			`INSERT INTO ai.agent_proposal (id, conversation_id, user_id, message_id, payload, expires_at) VALUES ('prp', 'c1', 'u_a', 'm1', '[]', now())`,
		);
		const op = (userId: string) =>
			`INSERT INTO ai.agent_external_operation (proposal_id, user_id, protocol, peer_id, operation, tool_name, endpoint, contract_digest, policy_digest, arguments_digest, arguments, disclosure, expires_at) VALUES ('prp', '${userId}', 'mcp', 'peer', 'op', 't', 'e', 'c', 'p', 'a', '{}', '{}', now())`;
		expect(await refused(op('u_b'))).toBe('agent_external_operation_proposal_owner_fk');
		await ok(op('u_a'));
		expect(await refused(`UPDATE ai.agent_external_operation SET user_id = 'u_b'`)).toBe(
			'agent_external_operation_proposal_owner_fk',
		);
		expect(await refused(`UPDATE ai.agent_proposal SET approved_by = 'u_b'`)).toBe('agent_proposal_owner_acts');
	});

	it('refuses moving a chunk’s owner away from its document’s', async () => {
		await ok(
			`INSERT INTO retrieval.chunk (id, document_id, user_id, level, position, content, token_count, content_hash) VALUES ('k', 'd1', 'u_a', 'paragraph', 0, 'c', 1, 'h')`,
		);
		expect(await refused(`UPDATE retrieval.chunk SET user_id = 'u_b' WHERE id = 'k'`)).toBe('chunk_document_owner_fk');
	});
});

describe('P-17 — a proposal and its external operation carry only the facts their state implies', () => {
	const proposal = (columns: string, values: string) =>
		`INSERT INTO ai.agent_proposal (id, conversation_id, user_id, message_id, payload, expires_at${columns}) VALUES ('x', 'c1', 'u_a', 'm1', '[]', now()${values})`;
	const operation = (columns: string, values: string) =>
		`INSERT INTO ai.agent_external_operation (proposal_id, user_id, protocol, peer_id, operation, tool_name, endpoint, contract_digest, policy_digest, arguments_digest, arguments, disclosure, expires_at${columns}) VALUES ('prp', 'u_a', 'mcp', 'peer', 'op', 't', 'e', 'c', 'p', 'a', '{}', '{}', now()${values})`;

	beforeEach(async () => {
		await ok(`
			INSERT INTO ai.conversation (id, user_id, title) VALUES ('c1', 'u_a', 't');
			INSERT INTO ai.message (id, conversation_id, role, content) VALUES ('m1', 'c1', 'assistant', 'x');
			INSERT INTO ai.agent_proposal (id, conversation_id, user_id, message_id, payload, expires_at) VALUES ('prp', 'c1', 'u_a', 'm1', '[]', now());
		`);
	});

	it.each([
		['pending', '', ''],
		['approved', ', status, approved_at, approved_by', ", 'approved', now(), 'u_a'"],
		['approved, approver erased', ', status, approved_at', ", 'approved', now()"],
		['executing', ', status, approved_at', ", 'executing', now()"],
		['executed', ', status, approved_at, executed_at', ", 'executed', now(), now()"],
		['failed', ', status, approved_at, failure_message', ", 'failed', now(), 'interrupted'"],
		['rejected', ', status, rejected_reason', ", 'rejected', 'user_rejected'"],
		['expired', ', status', ", 'expired'"],
		[
			'reverting',
			', status, approved_at, executed_at, revert_status, reverted_by',
			", 'executed', now(), now(), 'reverting', 'u_a'",
		],
		[
			'reverted',
			', status, approved_at, failure_message, revert_status, reverted_at',
			", 'failed', now(), 'x', 'reverted', now()",
		],
	])('accepts a coherent %s proposal', async (_label, columns, values) => {
		await ok(proposal(columns, values));
	});

	it.each([
		['an approved proposal with no approval time', ', status', ", 'approved'", 'agent_proposal_approval_coherent'],
		['a pending proposal carrying an approval time', ', approved_at', ', now()', 'agent_proposal_approval_coherent'],
		[
			'an expired proposal that was approved',
			', status, approved_at',
			", 'expired', now()",
			'agent_proposal_approval_coherent',
		],
		[
			'an executed proposal with no execution time',
			', status, approved_at',
			", 'executed', now()",
			'agent_proposal_execution_coherent',
		],
		[
			'a failed proposal with no reason',
			', status, approved_at',
			", 'failed', now()",
			'agent_proposal_failure_coherent',
		],
		[
			'a failure reason on an executed proposal',
			', status, approved_at, executed_at, failure_message',
			", 'executed', now(), now(), 'x'",
			'agent_proposal_failure_coherent',
		],
		[
			'a denial reason on an expired proposal',
			', status, rejected_reason',
			", 'expired', 'x'",
			'agent_proposal_rejection_coherent',
		],
		['a revert of a plan that never ran', ', revert_status', ", 'reverting'", 'agent_proposal_revert_coherent'],
		[
			'a finished revert with no time',
			', status, approved_at, executed_at, revert_status',
			", 'executed', now(), now(), 'reverted'",
			'agent_proposal_revert_coherent',
		],
		[
			'a revert time with no revert',
			', status, approved_at, executed_at, reverted_at',
			", 'executed', now(), now(), now()",
			'agent_proposal_revert_coherent',
		],
	])('refuses %s', async (_label, columns, values, constraint) => {
		expect(await refused(proposal(columns, values))).toBe(constraint);
	});

	it.each([
		['pending', '', ''],
		['claimed', ', status, claim_token, claimed_at', ", 'claimed', 't', now()"],
		['dispatched', ', status, claim_token, claimed_at, dispatched_at', ", 'dispatched', 't', now(), now()"],
		[
			'succeeded',
			', status, claim_token, claimed_at, dispatched_at, settled_at, delivery',
			", 'succeeded', 't', now(), now(), now(), 'sent'",
		],
		[
			'unknown',
			', status, claim_token, claimed_at, dispatched_at, settled_at, delivery',
			", 'unknown', 't', now(), now(), now(), 'possibly_sent'",
		],
		[
			'failed before dispatch',
			', status, claim_token, claimed_at, settled_at, delivery',
			", 'failed', 't', now(), now(), 'not_sent'",
		],
		['refused while pending', ', status, settled_at, delivery', ", 'refused', now(), 'not_sent'"],
		[
			'refused after its claim',
			', status, claim_token, claimed_at, settled_at, delivery',
			", 'refused', 't', now(), now(), 'not_sent'",
		],
	])('accepts a coherent %s operation', async (_label, columns, values) => {
		await ok(operation(columns, values));
	});

	it.each([
		['a claim with no token', ', status, claimed_at', ", 'claimed', now()", 'agent_external_operation_claim_coherent'],
		[
			'a pending operation carrying a claim',
			', claim_token, claimed_at',
			", 't', now()",
			'agent_external_operation_claim_coherent',
		],
		[
			'a dispatch with no claim',
			', status, dispatched_at',
			", 'dispatched', now()",
			'agent_external_operation_claim_coherent',
		],
		[
			'a dispatched operation with no dispatch time',
			', status, claim_token, claimed_at',
			", 'dispatched', 't', now()",
			'agent_external_operation_claim_coherent',
		],
		[
			'an unsettled terminal operation',
			', status, claim_token, claimed_at, delivery',
			", 'failed', 't', now(), 'not_sent'",
			'agent_external_operation_settlement_coherent',
		],
		[
			'a settled operation with no delivery',
			', status, settled_at',
			", 'refused', now()",
			'agent_external_operation_settlement_coherent',
		],
		[
			'a success that was never dispatched',
			', status, claim_token, claimed_at, settled_at, delivery',
			", 'succeeded', 't', now(), now(), 'sent'",
			'agent_external_operation_settlement_coherent',
		],
		[
			'a success that was not sent',
			', status, claim_token, claimed_at, dispatched_at, settled_at, delivery',
			", 'succeeded', 't', now(), now(), now(), 'possibly_sent'",
			'agent_external_operation_settlement_coherent',
		],
		[
			'a refusal that was sent',
			', status, settled_at, delivery',
			", 'refused', now(), 'sent'",
			'agent_external_operation_settlement_coherent',
		],
	])('refuses %s', async (_label, columns, values, constraint) => {
		expect(await refused(operation(columns, values))).toBe(constraint);
	});
});

describe('Actor attribution — NULL never means two things', () => {
	beforeEach(async () => {
		await ok(`INSERT INTO blog.post (id, slug, author_id) VALUES ('p1', 'p1', 'u_a')`);
	});

	it.each([
		[
			'a grant with no grantor that claims a known one',
			`INSERT INTO auth."grant" (id, user_id, kind, granted_by) VALUES ('x', 'u_a', 'blog-author', NULL)`,
			'auth_grant_granted_by_attribution',
		],
		[
			'a grant naming a grantor but attributed as erased',
			`INSERT INTO auth."grant" (id, user_id, kind, granted_by, granted_by_attribution) VALUES ('x', 'u_a', 'blog-author', 'u_b', 'erased')`,
			'auth_grant_granted_by_attribution',
		],
		[
			'a grant attributed to the system (grants are always a person’s act)',
			`INSERT INTO auth."grant" (id, user_id, kind, granted_by, granted_by_attribution) VALUES ('x', 'u_a', 'blog-author', NULL, 'system')`,
			'auth_grant_granted_by_attribution',
		],
		[
			'a revocation with no revocation time',
			`INSERT INTO auth."grant" (id, user_id, kind, granted_by, revoked_by, revoked_by_attribution) VALUES ('x', 'u_a', 'blog-author', 'u_b', 'u_b', 'known')`,
			'auth_grant_revoked_by_attribution',
		],
		[
			'a revoked grant without a revoker attribution',
			`INSERT INTO auth."grant" (id, user_id, kind, granted_by, revoked_at) VALUES ('x', 'u_a', 'blog-author', 'u_b', now())`,
			'auth_grant_revoked_by_attribution',
		],
		[
			'a pending request with a resolver',
			`INSERT INTO auth.grant_request (id, user_id, kind, status, resolved_by, resolved_by_attribution, resolved_at) VALUES ('x', 'u_a', 'blog-author', 'pending', 'u_b', 'known', now())`,
			'auth_grant_request_resolution',
		],
		[
			'a denial with no resolver attribution',
			`INSERT INTO auth.grant_request (id, user_id, kind, status, resolved_at) VALUES ('x', 'u_a', 'blog-author', 'denied', now())`,
			'auth_grant_request_resolution',
		],
		[
			'an expiry attributed to a person',
			`INSERT INTO auth.grant_request (id, user_id, kind, status, resolved_at, resolved_by, resolved_by_attribution) VALUES ('x', 'u_a', 'blog-author', 'expired', now(), 'u_b', 'known')`,
			'auth_grant_request_resolution',
		],
		[
			'a denial attributed to the system',
			`INSERT INTO auth.grant_request (id, user_id, kind, status, resolved_at, resolved_by_attribution) VALUES ('x', 'u_a', 'blog-author', 'denied', now(), 'system')`,
			'auth_grant_request_resolution',
		],
		[
			'a post without author that claims a known one',
			`INSERT INTO blog.post (id, slug, author_id) VALUES ('x', 'x', NULL)`,
			'blog_post_author_attribution',
		],
		[
			'a revision naming an author but attributed as erased',
			`INSERT INTO blog.revision (id, post_id, revision_number, title, markdown, content_hash, author_id, author_attribution) VALUES ('x', 'p1', 1, 't', 'm', 'h', 'u_a', 'erased')`,
			'blog_revision_author_attribution',
		],
	])('refuses %s', async (_label, statement, constraint) => {
		expect(await refusedByCheck(statement)).toBe(constraint);
	});

	it('accepts every legal shape: known, erased, system expiry, unknown legacy', async () => {
		await ok(`SET session_replication_role = replica;
			
			INSERT INTO auth."grant" (id, user_id, kind, granted_by) VALUES ('g1', 'u_a', 'blog-author', 'u_b');
			UPDATE auth."grant" SET granted_by = NULL, granted_by_attribution = 'erased' WHERE id = 'g1';
			INSERT INTO auth.grant_request (id, user_id, kind, status, resolved_at, resolved_by_attribution) VALUES
				('q1', 'u_a', 'blog-author', 'expired', now(), 'system'),
				('q2', 'u_b', 'blog-author', 'denied', now(), 'unknown');
			UPDATE blog.post SET author_id = NULL, author_attribution = 'erased' WHERE id = 'p1';
			SET session_replication_role = origin;
		`);
	});

	it('an actor reference is RESTRICT: deleting the user without erasing the attribution fails', async () => {
		await ok(`INSERT INTO auth."grant" (id, user_id, kind, granted_by) VALUES ('g1', 'u_a', 'blog-author', 'u_b')`);
		expect(await refused(`DELETE FROM auth."user" WHERE id = 'u_b'`)).toMatch(/grant_granted_by/);
	});
});

describe('Actor attribution transitions (schema supplements) — recorded once, erased after, never rewritten', () => {
	beforeEach(async () => {
		await ok(`
			INSERT INTO auth."user" (id, name, email) VALUES ('u_c', 'C', 'c@example.com');
			INSERT INTO auth."grant" (id, user_id, kind, granted_by) VALUES ('g1', 'u_a', 'blog-author', 'u_b');
			INSERT INTO auth.grant_request (id, user_id, kind) VALUES ('q1', 'u_a', 'blog-author'), ('q2', 'u_c', 'blog-author');
			INSERT INTO blog.post (id, slug, author_id) VALUES ('p1', 'p1', 'u_a');
			INSERT INTO blog.revision (id, post_id, revision_number, title, markdown, content_hash, author_id) VALUES ('r1', 'p1', 1, 't', 'm', 'h', 'u_a');
		`);
	});

	it('permits the legitimate acts: creation, revocation, resolution, expiry, erasure', async () => {
		await ok(`
			UPDATE auth."grant" SET revoked_at = now(), revoked_by = 'u_c', revoked_by_attribution = 'known' WHERE id = 'g1';
			UPDATE auth.grant_request SET status = 'approved', resolved_at = now(), resolved_by = 'u_b', resolved_by_attribution = 'known' WHERE id = 'q1';
			UPDATE auth.grant_request SET status = 'expired', resolved_at = now(), resolved_by_attribution = 'system' WHERE id = 'q2';
			UPDATE auth."grant" SET granted_by = NULL, granted_by_attribution = 'erased' WHERE id = 'g1';
			UPDATE auth."grant" SET revoked_by = NULL, revoked_by_attribution = 'erased' WHERE id = 'g1';
			UPDATE blog.post SET author_id = NULL, author_attribution = 'erased' WHERE id = 'p1';
			UPDATE blog.revision SET author_id = NULL, author_attribution = 'erased' WHERE id = 'r1';
			UPDATE blog.post SET slug = 'p1-renamed' WHERE id = 'p1';
		`);
	});

	it.each([
		['reassigning a grantor', `UPDATE auth."grant" SET granted_by = 'u_c' WHERE id = 'g1'`],
		['reassigning a post author', `UPDATE blog.post SET author_id = 'u_b' WHERE id = 'p1'`],
		['reassigning a revision author', `UPDATE blog.revision SET author_id = 'u_b' WHERE id = 'r1'`],
		[
			'un-recording a revocation (back to active)',
			`UPDATE auth."grant" SET revoked_at = now(), revoked_by = 'u_c', revoked_by_attribution = 'known' WHERE id = 'g1';
			 UPDATE auth."grant" SET revoked_at = NULL, revoked_by = NULL, revoked_by_attribution = NULL WHERE id = 'g1'`,
		],
		[
			'reopening a resolved request',
			`UPDATE auth.grant_request SET status = 'denied', resolved_at = now(), resolved_by = 'u_b', resolved_by_attribution = 'known' WHERE id = 'q1';
			 UPDATE auth.grant_request SET status = 'pending', resolved_at = NULL, resolved_by = NULL, resolved_by_attribution = NULL WHERE id = 'q1'`,
		],
		[
			'turning an erased actor into unknown',
			`UPDATE blog.post SET author_id = NULL, author_attribution = 'erased' WHERE id = 'p1';
			 UPDATE blog.post SET author_attribution = 'unknown' WHERE id = 'p1'`,
		],
		[
			'turning an erased resolver into the system',
			`UPDATE auth.grant_request SET status = 'denied', resolved_at = now(), resolved_by = 'u_b', resolved_by_attribution = 'known' WHERE id = 'q1';
			 UPDATE auth.grant_request SET resolved_by = NULL, resolved_by_attribution = 'erased' WHERE id = 'q1';
			 UPDATE auth.grant_request SET status = 'expired', resolved_by_attribution = 'system' WHERE id = 'q1'`,
		],
		[
			'turning a system expiry into an unknown denial',
			`UPDATE auth.grant_request SET status = 'expired', resolved_at = now(), resolved_by_attribution = 'system' WHERE id = 'q2';
			 UPDATE auth.grant_request SET status = 'denied', resolved_by_attribution = 'unknown' WHERE id = 'q2'`,
		],
		[
			'attributing a system expiry to a person afterwards',
			`UPDATE auth.grant_request SET status = 'expired', resolved_at = now(), resolved_by_attribution = 'system' WHERE id = 'q2';
			 UPDATE auth.grant_request SET status = 'denied', resolved_by = 'u_b', resolved_by_attribution = 'known' WHERE id = 'q2'`,
		],
		[
			'restoring an erased author',
			`UPDATE blog.post SET author_id = NULL, author_attribution = 'erased' WHERE id = 'p1';
			 UPDATE blog.post SET author_id = 'u_a', author_attribution = 'known' WHERE id = 'p1'`,
		],
		[
			'erasing straight from unrecorded (no act happened)',
			`UPDATE auth."grant" SET revoked_at = now(), revoked_by_attribution = 'erased' WHERE id = 'g1'`,
		],
	])('refuses %s', async (_label, statement) => {
		expect(await refused(statement)).toMatch(/may not change/);
	});

	it.each([
		['erased', `INSERT INTO blog.post (id, slug, author_id, author_attribution) VALUES ('x', 'x', NULL, 'erased')`],
		[
			'unknown',
			`INSERT INTO blog.revision (id, post_id, revision_number, title, markdown, content_hash, author_id, author_attribution) VALUES ('x', 'p1', 2, 't', 'm', 'h', NULL, 'unknown')`,
		],
		[
			'system',
			`INSERT INTO auth.grant_request (id, user_id, kind, status, resolved_at, resolved_by_attribution) VALUES ('x', 'u_b', 'blog-author', 'expired', now(), 'system')`,
		],
	])('refuses a new row that claims history (%s)', async (_label, statement) => {
		expect(await refused(statement)).toMatch(/cannot be recorded/);
	});
});

describe('Vocabulary CHECKs on text outcomes', () => {
	beforeEach(async () => {
		await ok(`
			INSERT INTO ai.conversation (id, user_id, title) VALUES ('c1', 'u_a', 't');
			INSERT INTO ai.message (id, conversation_id, role, content) VALUES ('m1', 'c1', 'assistant', 'x');
		`);
	});

	it('refuses an outcome outside the declared set, on insert and on update', async () => {
		expect(
			await refused(
				`INSERT INTO ai.model_call (id, conversation_id, message_id, step_index, outcome) VALUES ('x', 'c1', 'm1', 0, 'canceled')`,
			),
		).toBe('model_call_outcome_known');
		await ok(
			`INSERT INTO ai.model_call (id, conversation_id, message_id, step_index, outcome) VALUES ('x', 'c1', 'm1', 0, 'cancelled')`,
		);
		expect(await refused(`UPDATE ai.model_call SET outcome = 'failed' WHERE id = 'x'`)).toBe(
			'model_call_outcome_known',
		);
		const turn = (outcome: string) =>
			`INSERT INTO ai.turn (message_id, conversation_id, user_id, surface, request_id, profile_version, outcome, timings, awareness, activations, grounding, attempts, citations) VALUES ('m1', 'c1', 'u_a', 'chatbot', 'r', 'p', '${outcome}', '{}', '{}', '[]', '[]', '[]', '[]')`;
		expect(await refused(turn('done'))).toBe('turn_outcome_known');
		await ok(turn('awaiting_decision'));
	});
});

describe('Append-only provenance (schema supplements)', () => {
	it('refuses any change to an audit or job record, and still lets retention delete it', async () => {
		await ok(`
			INSERT INTO admin.audit_log (action, actor_id, actor_email) VALUES ('grant.blog-author.grant', 'u_a', 'a@example.com');
			INSERT INTO jobs.job_execution (job_slug, status, trigger, started_at, duration_ms) VALUES ('j', 'success', 'cron', now(), 1);
		`);
		expect(await refused(`UPDATE admin.audit_log SET action = 'forged'`)).toMatch(/append-only/);
		expect(await refused(`UPDATE admin.audit_log SET actor_email = 'someone@else'`)).toMatch(/append-only/);
		expect(await refused(`UPDATE jobs.job_execution SET status = 'failure'`)).toMatch(/append-only/);
		await ok(`DELETE FROM admin.audit_log; DELETE FROM jobs.job_execution`);
	});

	it('a revision’s content is fixed; only its actor’s erasure and its derived search vector may change', async () => {
		await ok(`
			INSERT INTO blog.post (id, slug, author_id) VALUES ('p1', 'p1', 'u_a');
			INSERT INTO blog.revision (id, post_id, revision_number, title, markdown, content_hash, author_id) VALUES ('r1', 'p1', 1, 't', 'm', 'h', 'u_a');
		`);
		expect(await refused(`UPDATE blog.revision SET markdown = 'rewritten'`)).toMatch(/append-only/);
		expect(await refused(`UPDATE blog.revision SET author_id = 'u_b'`)).toMatch(/only be erased|may not change/);
		await ok(`UPDATE blog.revision SET search_vector = to_tsvector('simple', 'm')`);
		await ok(`UPDATE blog.revision SET author_id = NULL, author_attribution = 'erased'`);
	});
});
