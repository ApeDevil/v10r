-- After M2: every actor reference agrees with its attribution; nothing was attributed to the
-- system that was not an expiry (none existed); every constraint validated.
SELECT 'grants_without_attribution_rule', count(*)::text FROM auth."grant"
	WHERE (granted_by IS NOT NULL) <> (granted_by_attribution = 'known')
UNION ALL SELECT 'requests_attributed_to_system', count(*)::text FROM auth.grant_request WHERE resolved_by_attribution = 'system'
UNION ALL SELECT 'posts_not_known', count(*)::text FROM blog.post WHERE author_attribution <> 'known'
UNION ALL SELECT 'constraints_not_validated', count(*)::text FROM pg_constraint
	WHERE conname IN ('auth_grant_granted_by_attribution', 'auth_grant_revoked_by_attribution', 'auth_grant_request_resolution',
		'blog_post_author_attribution', 'blog_post_folder_needs_author', 'blog_revision_author_attribution',
		'grant_revoked_by_user_id_fk', 'grant_request_resolved_by_user_id_fk', 'revision_author_id_user_id_fk') AND NOT convalidated;
