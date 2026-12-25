import type { LocalPostgres } from '../infrastructure-footprint/local-postgres.ts';

const TAGS_PER_POST = 2;

const statements = (posts: number) => [
	`INSERT INTO blog.post (id, slug, author_id, domain_id, status, published_at)
	 SELECT 'walk_' || n, 'walk-post-' || n, (SELECT id FROM auth."user" LIMIT 1),
	        (SELECT id FROM blog.domain ORDER BY id OFFSET n % (SELECT count(*) FROM blog.domain) LIMIT 1),
	        'published', now() - n * interval '1 hour'
	 FROM generate_series(1, ${posts}) n`,
	`INSERT INTO blog.revision (id, post_id, revision_number, title, summary, markdown, rendered_html, locale, content_hash, author_id)
	 SELECT p.id || '_' || locale, p.id, 1, 'Post ' || p.slug, 'Synthetic', 'Synthetic', '<p>Synthetic</p>', locale, p.id, p.author_id
	 FROM blog.post p CROSS JOIN unnest(ARRAY['en', 'de', 'ru']) locale WHERE p.id LIKE 'walk\\_%'`,
	`INSERT INTO blog.published_revision (post_id, locale, revision_id)
	 SELECT post_id, locale, id FROM blog.revision WHERE post_id LIKE 'walk\\_%'`,
	`INSERT INTO blog.post_tag (post_id, tag_id)
	 SELECT 'walk_' || n, tag.id FROM generate_series(1, ${posts}) n
	 CROSS JOIN LATERAL (SELECT id, row_number() OVER (ORDER BY id) - 1 AS at, count(*) OVER () AS tags FROM blog.tag) tag
	 WHERE (tag.at - n % tag.tags + tag.tags) % tag.tags < ${TAGS_PER_POST}`,
];

export async function publishPosts(postgres: LocalPostgres, posts: number): Promise<void> {
	for (const query of statements(posts)) {
		const answer = await postgres.answer(
			new Request('http://postgres.local/sql', { method: 'POST', body: JSON.stringify({ query, params: [] }) }),
		);
		if (!answer.ok) throw new Error(`could not publish ${posts} posts: ${await answer.text()}`);
	}
}
