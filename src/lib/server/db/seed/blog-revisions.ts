/**
 * Seed one demo blog post with all 3 locale revisions to prove the
 * row-per-locale pattern. Skips when no user exists yet to author it.
 * Only inserts what is missing: revisions are append-only, and an archived, trashed or
 * edited demo post is an administrator's decision a re-run must not undo.
 */
import { and, eq, isNull, or, sql } from 'drizzle-orm';
import { contentHash } from '../content-hash';
import { user } from '../schema/auth/_better-auth';
import { domain, post } from '../schema/blog/post';
import { publishedRevision } from '../schema/blog/published-revision';
import { revision } from '../schema/blog/revision';
import type { SeedDb } from './index';

const SEED_SLUG = 'i18n-stance-c-demo';
const SEED_POST_ID = 'pst_seed_i18n_demo';

export async function seedBlogRevisions(db: SeedDb) {
	const firstUser = await db.select({ id: user.id }).from(user).limit(1);
	if (firstUser.length === 0) {
		console.log('[seed] no users yet — skipping blog revisions');
		return;
	}
	const authorId = firstUser[0].id;

	const eng = await db.select({ id: domain.id }).from(domain).where(eq(domain.slug, 'engineering')).limit(1);
	const domainId = eng[0]?.id ?? null;

	const taken = await db
		.select({ id: post.id, deletedAt: post.deletedAt })
		.from(post)
		.where(or(eq(post.id, SEED_POST_ID), and(eq(post.slug, SEED_SLUG), isNull(post.deletedAt))));
	if (taken.some((row) => row.id !== SEED_POST_ID || row.deletedAt)) return;

	await db
		.insert(post)
		.values({
			id: SEED_POST_ID,
			slug: SEED_SLUG,
			authorId,
			domainId,
			status: 'published',
			publishedAt: sql`now()`,
		})
		.onConflictDoNothing();

	const revisions = [
		{
			locale: 'en',
			title: 'Stance C: full coverage end to end',
			summary: 'How v10r proves it translates content, not just chrome.',
			markdown:
				'# Stance C\n\nThis post exists in English, German, and Russian. The reader UI selects the right revision row by locale.',
		},
		{
			locale: 'de',
			title: 'Stance C: vollständige Abdeckung von Anfang bis Ende',
			summary: 'Wie v10r beweist, dass Inhalte übersetzt werden, nicht nur die Oberfläche.',
			markdown:
				'# Stance C\n\nDieser Beitrag existiert auf Englisch, Deutsch und Russisch. Die Lese-Oberfläche wählt die passende Revision anhand der Sprache.',
		},
		{
			locale: 'ru',
			title: 'Stance C: полное покрытие от начала до конца',
			summary: 'Как v10r показывает, что переводится контент, а не только интерфейс.',
			markdown:
				'# Stance C\n\nЭтот пост существует на английском, немецком и русском. Интерфейс читателя выбирает нужную ревизию по локали.',
		},
	];

	for (const r of revisions) {
		const revId = `rev_seed_i18n_demo_${r.locale}`;
		const markdownHash = await contentHash(r.markdown);
		await db
			.insert(revision)
			.values({
				id: revId,
				postId: SEED_POST_ID,
				revisionNumber: 1,
				title: r.title,
				summary: r.summary,
				markdown: r.markdown,
				locale: r.locale,
				contentHash: markdownHash,
				authorId,
			})
			.onConflictDoNothing();

		await db
			.insert(publishedRevision)
			.values({ postId: SEED_POST_ID, locale: r.locale, revisionId: revId })
			.onConflictDoNothing();
	}
}
