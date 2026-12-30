import type { AgeLevel, VotableAgeLevel } from '#lib/tribe/age.ts';
import type { PublicTribePost, TribePostStatus } from '#lib/tribe/discussion.ts';
import type { TribeOpening } from '#lib/tribe/opening.ts';
import { votedAgeLevel } from '#lib/tribe/raise-rule.ts';
import type { CritiquePage, PublicCritique } from '#lib/tribe/rating.ts';
import { reasonToHide, TRUSTED_AFTER_DAYS, type TrustedReport } from '#lib/tribe/report-trust.ts';
import type { AuthorDecisionNotice, TribeReportReason, TribeReportTarget } from '#lib/tribe/reporting.ts';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export const INVENTED_MEMBERS = 12;
export const INVENTED_ADULT_VOTES = 9;
export const PROVEN_ADULT_LEVEL = 18;
const LEVEL_OPEN_TO_EVERYONE = 16;

export interface DemoCast {
	visitor: string;
	posts: { author: string; body: string; role?: 'reported' | 'own-hidden' }[];
	critiques: { author: string; stars: number; words: string }[];
	laterPosts: { author: string; body: string }[];
}

export interface DemoReader {
	isSignedIn: boolean;
	hasProvenAge: boolean;
}

export type FollowNotice = 'sent' | 'waiting' | 'not_following';

interface Reported {
	status: TribePostStatus;
	reports: TrustedReport[];
	isReportedByVisitor: boolean;
	decision: AuthorDecisionNotice | null;
}

type DemoPost = Omit<PublicTribePost, 'status'> & Reported;
type DemoCritique = Omit<PublicCritique, 'status'> & Reported;

interface DemoInput {
	body: string;
	stars: number;
	critique?: string;
	ageLevel: VotableAgeLevel;
	isFollowing: boolean;
	target: TribeReportTarget;
	reason: TribeReportReason;
	decisionId: string;
}

const trusted = (reason: TribeReportReason): TrustedReport => ({ reason, upheld: 0, dismissed: 0 });

const answered = (data: unknown, status = 200) => Response.json({ data }, { status });
const refused = (status: number, code: string) => Response.json({ error: { code, message: code } }, { status });
const done = () => new Response(null, { status: 204 });

export function createDemoTribe(cast: DemoCast, reader: () => DemoReader) {
	const startedAt = Date.now();
	let issued = 0;
	const nextId = (kind: string) => `demo-${kind}-${++issued}`;

	const unreported = (): Reported => ({
		status: 'visible',
		reports: [],
		isReportedByVisitor: false,
		decision: null,
	});

	const automaticHide = (reason: TribeReportReason): AuthorDecisionNotice => ({
		decisionId: nextId('decision'),
		type: 'hide',
		reason,
		explanation: null,
		isAutomatic: true,
		decidedAt: new Date().toISOString(),
		appeal: 'available',
	});

	let posts = cast.posts.map(
		({ author, body, role }, index): DemoPost => ({
			id: nextId('post'),
			authorName: role === 'own-hidden' ? cast.visitor : author,
			isOwn: role === 'own-hidden',
			body,
			createdAt: new Date(startedAt - (index + 1) * 5 * HOUR_MS).toISOString(),
			editedAt: null,
			...unreported(),
			...(role === 'reported' && { reports: [trusted('spam'), trusted('spam')] }),
			...(role === 'own-hidden' && { status: 'hidden', decision: automaticHide('spam') }),
		}),
	);
	let critiques = cast.critiques.map(
		({ author, stars, words }, index): DemoCritique => ({
			ratingId: nextId('rating'),
			authorName: author,
			isOwn: false,
			stars,
			critique: words,
			updatedAt: new Date(startedAt - (index + 1) * DAY_MS).toISOString(),
			...unreported(),
		}),
	);
	let visitorJoinedAt: number | null = startedAt - 30 * DAY_MS;
	let isFollowing = false;
	let isNoticeWaiting = false;
	let ownAgeVote: VotableAgeLevel | null = null;
	let communityAgeLevel: AgeLevel = 0;
	let isSeedReported = false;
	let laterPosts = 0;

	const isWithheld = () => communityAgeLevel > (reader().hasProvenAge ? PROVEN_ADULT_LEVEL : LEVEL_OPEN_TO_EVERYONE);

	const join = () => {
		visitorJoinedAt ??= Date.now();
	};

	function shownPost({ reports, isReportedByVisitor, decision, ...post }: DemoPost): PublicTribePost {
		const isOwn = post.isOwn && reader().isSignedIn;
		return { ...post, isOwn, body: post.status === 'visible' || isOwn ? post.body : null };
	}

	function opening(): TribeOpening {
		const stars = critiques.map((rating) => rating.stars);
		return {
			summary: {
				memberCount: INVENTED_MEMBERS + (visitorJoinedAt === null ? 0 : 1),
				postCount: posts.filter(({ status }) => status === 'visible').length,
				ratingCount: stars.length,
				averageStars: stars.length === 0 ? null : stars.reduce((sum, count) => sum + count, 0) / stars.length,
				communityAgeLevel,
				lastActivityAt: posts[0]?.createdAt ?? new Date(startedAt).toISOString(),
			},
			viewer: reader().isSignedIn
				? {
						isMember: visitorJoinedAt !== null,
						isFollowing,
						stars: critiques.find(({ isOwn }) => isOwn)?.stars ?? null,
						ageVote: ownAgeVote,
					}
				: null,
			discussion: { posts: posts.map(shownPost), nextCursor: null },
		};
	}

	function critiquePage(): CritiquePage {
		const shown = critiques.filter(({ critique, status }) => critique !== null && status === 'visible');
		return {
			critiques: shown
				.map(({ reports, isReportedByVisitor, decision, ...critique }) => ({
					...critique,
					isOwn: critique.isOwn && reader().isSignedIn,
				}))
				.sort((a, b) => Number(b.isOwn) - Number(a.isOwn)),
			nextCursor: null,
		};
	}

	function contentOf(target: { kind?: string; postId?: string; ratingId?: string }): Reported | undefined {
		return target.kind === 'post'
			? posts.find(({ id }) => id === target.postId)
			: critiques.find(({ ratingId }) => ratingId === target.ratingId);
	}

	function report({ target, reason }: DemoInput): Response {
		if (target.kind === 'seed') {
			const alreadyReported = isSeedReported;
			isSeedReported = true;
			return answered({ alreadyReported });
		}
		const content = contentOf(target);
		if (!content) return refused(404, 'content_not_found');
		if (content.isReportedByVisitor) return answered({ alreadyReported: true });
		content.isReportedByVisitor = true;
		if (visitorJoinedAt !== null && Date.now() - visitorJoinedAt >= TRUSTED_AFTER_DAYS * DAY_MS) {
			content.reports.push(trusted(reason));
			const reasonHidden = reasonToHide(content.reports);
			if (reasonHidden && content.status === 'visible') {
				content.status = 'hidden';
				content.decision = automaticHide(reasonHidden);
			}
		}
		return answered({ alreadyReported: false });
	}

	function writePost(author: { authorName: string; isOwn: boolean }, body: string): DemoPost {
		const post: DemoPost = {
			id: nextId('post'),
			...author,
			body,
			createdAt: new Date().toISOString(),
			editedAt: null,
			...unreported(),
		};
		posts = [post, ...posts];
		return post;
	}

	function rate({ stars, critique }: DemoInput): Response {
		join();
		const own: DemoCritique = {
			ratingId: critiques.find(({ isOwn }) => isOwn)?.ratingId ?? nextId('rating'),
			authorName: cast.visitor,
			isOwn: true,
			stars,
			critique: critique ?? null,
			updatedAt: new Date().toISOString(),
			...unreported(),
		};
		critiques = [own, ...critiques.filter(({ isOwn }) => !isOwn)];
		return done();
	}

	function voteOnAge(ageLevel: VotableAgeLevel): Response {
		join();
		ownAgeVote = ageLevel;
		const voted = votedAgeLevel([
			{ ageLevel: PROVEN_ADULT_LEVEL, establishedVotes: INVENTED_ADULT_VOTES, newAccountVotes: 0 },
			{ ageLevel, establishedVotes: 1, newAccountVotes: 0 },
		]);
		if (voted > communityAgeLevel) communityAgeLevel = voted;
		return answered({ communityAgeLevel });
	}

	function appeal(decisionId: string): Response {
		const content = [...posts, ...critiques].find(({ decision }) => decision?.decisionId === decisionId);
		if (!content?.decision) return refused(404, 'decision_not_found');
		if (content.decision.appeal !== 'available') return refused(409, 'already_appealed');
		content.decision = { ...content.decision, appeal: 'open' };
		return done();
	}

	function changeOwnPost(id: string, change: (post: DemoPost) => Response): Response {
		const post = posts.find((candidate) => candidate.id === id && candidate.isOwn);
		return post ? change(post) : refused(404, 'post_not_found');
	}

	function answerRead(route: string, query: URLSearchParams): Response {
		if (route === 'decisions') {
			const decision = contentOf(Object.fromEntries(query))?.decision;
			return decision ? answered(decision) : refused(404, 'decision_not_found');
		}
		if (isWithheld()) return refused(403, 'age_restricted');
		if (route === '') {
			if (reader().isSignedIn) isNoticeWaiting = false;
			return answered(opening());
		}
		if (route === 'posts') return answered(opening().discussion);
		return route === 'critiques' ? answered(critiquePage()) : refused(404, 'not_found');
	}

	function answerChange(method: string, route: string, input: DemoInput): Response {
		const [name, id] = route.split('/');
		switch (`${method} ${name}`) {
			case 'POST appeals':
				return appeal(input.decisionId);
			case 'POST reports':
				return report(input);
			case 'DELETE posts':
				return changeOwnPost(id, (removed) => {
					posts = posts.filter((post) => post !== removed);
					return done();
				});
			case 'DELETE rating':
				critiques = critiques.filter(({ isOwn }) => !isOwn);
				return done();
			case 'DELETE age-vote':
				ownAgeVote = null;
				return done();
			case 'DELETE membership':
				visitorJoinedAt = null;
				return done();
		}
		if (isWithheld()) return refused(403, 'age_restricted');
		switch (`${method} ${name}`) {
			case 'POST posts': {
				join();
				return answered(shownPost(writePost({ authorName: cast.visitor, isOwn: true }, input.body)), 201);
			}
			case 'PATCH posts':
				return changeOwnPost(id, (post) => {
					Object.assign(post, { body: input.body, editedAt: new Date().toISOString() });
					return answered(shownPost(post));
				});
			case 'POST membership':
				join();
				return done();
			case 'PUT follow':
				isFollowing = input.isFollowing;
				isNoticeWaiting = false;
				return answered({ isFollowing });
			case 'PUT rating':
				return rate(input);
			case 'PUT age-vote':
				return voteOnAge(input.ageLevel);
			default:
				return refused(404, 'not_found');
		}
	}

	return {
		async answer(url: string, init?: RequestInit): Promise<Response> {
			const { pathname, searchParams } = new URL(url, 'https://demo.invalid');
			const route = pathname.replace(/^\/api\/tribe\/?/, '');
			const method = init?.method ?? 'GET';
			if (method === 'GET' && route !== 'decisions') return answerRead(route, searchParams);
			if (!reader().isSignedIn) return refused(401, 'unauthorized');
			if (method === 'GET') return answerRead(route, searchParams);
			return answerChange(method, route, init?.body ? JSON.parse(String(init.body)) : {});
		},
		letMemberWrite(): FollowNotice {
			const { author, body } = cast.laterPosts[laterPosts++ % cast.laterPosts.length];
			writePost({ authorName: author, isOwn: false }, body);
			if (!isFollowing) return 'not_following';
			if (isNoticeWaiting) return 'waiting';
			isNoticeWaiting = true;
			return 'sent';
		},
	};
}
