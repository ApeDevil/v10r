-- Read-only preflight for M2 (actor attribution). Counts only; no content, no identities.
-- Any non-zero `violation_*` row stops M2: the migration refuses rather than guess an actor.
SELECT 'already_applied' AS check, (to_regtype('auth.actor_attribution') IS NOT NULL)::text AS value
UNION ALL SELECT 'grants_total', count(*)::text FROM auth."grant"
UNION ALL SELECT 'grants_revoked_with_revoker', count(*)::text FROM auth."grant" WHERE revoked_at IS NOT NULL AND revoked_by IS NOT NULL
UNION ALL SELECT 'grants_revoked_revoker_unrecorded', count(*)::text FROM auth."grant" WHERE revoked_at IS NOT NULL AND revoked_by IS NULL
UNION ALL SELECT 'violation_grant_revoker_without_revocation', count(*)::text FROM auth."grant" WHERE revoked_at IS NULL AND revoked_by IS NOT NULL
UNION ALL SELECT 'requests_by_status', coalesce(string_agg(status::text || '=' || n, ',' ORDER BY status::text), '')
	FROM (SELECT status, count(*) AS n FROM auth.grant_request GROUP BY status) s
UNION ALL SELECT 'requests_resolved_resolver_unrecorded', count(*)::text FROM auth.grant_request WHERE status <> 'pending' AND resolved_by IS NULL
UNION ALL SELECT 'violation_request_pending_but_resolved', count(*)::text FROM auth.grant_request WHERE status = 'pending' AND (resolved_at IS NOT NULL OR resolved_by IS NOT NULL)
UNION ALL SELECT 'violation_request_resolved_without_time', count(*)::text FROM auth.grant_request WHERE status <> 'pending' AND resolved_at IS NULL
UNION ALL SELECT 'posts_total', count(*)::text FROM blog.post
UNION ALL SELECT 'revisions_author_unrecorded', count(*)::text FROM blog.revision WHERE author_id IS NULL;
