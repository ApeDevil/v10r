import type { Lexicon, LexiconRegistryView } from './lexicon.ts';
import type { ResolutionStatus, SpanOutcome } from './lexicon-resolver.ts';

export const FIXTURE_REGISTRY: LexiconRegistryView = {
	categories: [{ id: 'identity' }, { id: 'messaging' }, { id: 'storage' }],
	patterns: [
		{ id: 'session-auth', title: 'Session authentication', category: 'identity', capabilities: ['signed session'] },
		{ id: 'access-token', title: 'Access token', category: 'identity', capabilities: [] },
		{ id: 'webhook-delivery', title: 'Webhook delivery', category: 'messaging', capabilities: ['signed webhook'] },
		{ id: 'delivery-token', title: 'Delivery token', category: 'messaging', capabilities: [] },
		{ id: 'blob-store', title: 'Blob store', category: 'storage', capabilities: [] },
	],
};

export const FIXTURE_LEXICON: Lexicon = {
	format: 1,
	entries: [
		{
			target: { kind: 'record', id: 'session-auth' },
			context: 'identity',
			status: 'reviewed',
			provenance: 'le-1',
			labels: [
				{ text: 'login session', lang: 'en', kind: 'equivalent' },
				{ text: 'Anmeldesitzung', lang: 'de', kind: 'equivalent' },
				{ text: 'сессия входа', lang: 'ru', kind: 'equivalent' },
				{ text: 'authentication', lang: 'en', kind: 'broader' },
			],
		},
		{
			target: { kind: 'record', id: 'access-token' },
			context: 'identity',
			status: 'reviewed',
			provenance: 'le-1',
			labels: [
				{ text: 'token', lang: 'en', kind: 'equivalent' },
				{ text: 'jwt', lang: 'en', kind: 'hidden' },
				{ text: 'Zugriffstoken', lang: 'de', kind: 'equivalent' },
				{ text: 'токен доступа', lang: 'ru', kind: 'equivalent' },
			],
		},
		{
			target: { kind: 'record', id: 'webhook-delivery' },
			context: 'messaging',
			status: 'reviewed',
			provenance: 'le-1',
			labels: [
				{ text: 'callback url', lang: 'en', kind: 'equivalent' },
				{ text: 'Rückruf', lang: 'de', kind: 'equivalent' },
				{ text: 'вебхук', lang: 'ru', kind: 'equivalent' },
				{ text: 'event push', lang: 'en', kind: 'related' },
			],
		},
		{
			target: { kind: 'record', id: 'delivery-token' },
			context: 'messaging',
			status: 'reviewed',
			provenance: 'le-1',
			labels: [{ text: 'token', lang: 'en', kind: 'equivalent' }],
		},
		{
			target: { kind: 'record', id: 'blob-store' },
			context: 'storage',
			status: 'reviewed',
			provenance: 'le-1',
			labels: [
				{ text: 'Größenlimit Speicher', lang: 'de', kind: 'equivalent' },
				{ text: 'object bucket', lang: 'en', kind: 'equivalent' },
			],
		},
	],
	ambiguities: [
		{
			text: 'token',
			lang: 'en',
			targets: [
				{ kind: 'record', id: 'access-token' },
				{ kind: 'record', id: 'delivery-token' },
			],
			note: 'An access token and a webhook delivery token are different concepts.',
		},
	],
	removed: [],
};

export interface ResolutionCase {
	name: string;
	request: string;
	status: ResolutionStatus;
	spans: { written: string; outcome: SpanOutcome; negated?: boolean; first?: string }[];
	contexts?: string[];
}

export const RESOLUTION_CASES: readonly ResolutionCase[] = [
	{
		name: 'a canonical id said exactly is exact',
		request: 'adopt session-auth now',
		status: 'resolved',
		spans: [{ written: 'session-auth', outcome: 'exact', first: 'record:session-auth' }],
	},
	{
		name: 'a title is the preferred label',
		request: 'Webhook Delivery please',
		status: 'resolved',
		spans: [{ written: 'Webhook Delivery', outcome: 'exact', first: 'record:webhook-delivery' }],
	},
	{
		name: 'an English equivalent resolves',
		request: 'keep the login session alive',
		status: 'resolved',
		spans: [{ written: 'login session', outcome: 'resolved', first: 'record:session-auth' }],
	},
	{
		name: 'a German equivalent resolves with folded marks',
		request: 'ein Rückruf bei Zahlung',
		status: 'resolved',
		spans: [{ written: 'Rückruf', outcome: 'resolved', first: 'record:webhook-delivery' }],
	},
	{
		name: 'German without umlaut and with ss meets the same label',
		request: 'Grossenlimit speicher',
		status: 'resolved',
		spans: [{ written: 'Grossenlimit speicher', outcome: 'resolved', first: 'record:blob-store' }],
	},
	{
		name: 'a Russian phrase resolves',
		request: 'нужна сессия входа',
		status: 'resolved',
		spans: [{ written: 'сессия входа', outcome: 'resolved', first: 'record:session-auth' }],
	},
	{
		name: 'an abbreviation is a hidden label',
		request: 'verify the JWT!',
		status: 'resolved',
		spans: [{ written: 'JWT', outcome: 'resolved', first: 'record:access-token' }],
	},
	{
		name: 'an English plural folds to its label',
		request: 'login sessions',
		status: 'resolved',
		spans: [{ written: 'login sessions', outcome: 'resolved', first: 'record:session-auth' }],
	},
	{
		name: 'a shared stand-in is ambiguous and never picked',
		request: 'rotate the token',
		status: 'ambiguous',
		spans: [{ written: 'token', outcome: 'ambiguous' }],
	},
	{
		name: 'context ranks an ambiguous candidate without resolving it',
		request: 'token for the login session',
		status: 'ambiguous',
		spans: [
			{ written: 'token', outcome: 'ambiguous', first: 'record:access-token' },
			{ written: 'login session', outcome: 'resolved' },
		],
	},
	{
		name: 'conflicting contexts leave the ambiguity in key order',
		request: 'token, login session, callback url',
		status: 'ambiguous',
		spans: [
			{ written: 'token', outcome: 'ambiguous', first: 'record:access-token' },
			{ written: 'login session', outcome: 'resolved' },
			{ written: 'callback url', outcome: 'resolved' },
		],
	},
	{
		name: 'a caller context ranks an ambiguous candidate',
		request: 'token',
		status: 'ambiguous',
		contexts: ['messaging'],
		spans: [{ written: 'token', outcome: 'ambiguous', first: 'record:delivery-token' }],
	},
	{
		name: 'a broader word is contextual, never equivalent',
		request: 'authentication',
		status: 'insufficient',
		spans: [{ written: 'authentication', outcome: 'contextual', first: 'record:session-auth' }],
	},
	{
		name: 'a related word is contextual',
		request: 'event push',
		status: 'insufficient',
		spans: [{ written: 'event push', outcome: 'contextual', first: 'record:webhook-delivery' }],
	},
	{
		name: 'negation marks the span and keeps it out of the targets',
		request: 'without a login session',
		status: 'insufficient',
		spans: [{ written: 'login session', outcome: 'resolved', negated: true }],
	},
	{
		name: 'negation carries over a coordinator',
		request: "don't use jwt or callback url",
		status: 'insufficient',
		spans: [
			{ written: 'jwt', outcome: 'resolved', negated: true },
			{ written: 'callback url', outcome: 'resolved', negated: true },
		],
	},
	{
		name: 'negation stops at a contrast',
		request: 'no jwt but a login session',
		status: 'resolved',
		spans: [
			{ written: 'jwt', outcome: 'resolved', negated: true },
			{ written: 'login session', outcome: 'resolved', negated: false },
		],
	},
	{
		name: 'German negation',
		request: 'ohne Zugriffstoken',
		status: 'insufficient',
		spans: [{ written: 'Zugriffstoken', outcome: 'resolved', negated: true }],
	},
	{
		name: 'Russian negation',
		request: 'без вебхук',
		status: 'insufficient',
		spans: [{ written: 'вебхук', outcome: 'resolved', negated: true }],
	},
	{
		name: 'a negated ambiguity is not ambiguous',
		request: 'no token at all',
		status: 'insufficient',
		spans: [{ written: 'token', outcome: 'ambiguous', negated: true }],
	},
	{
		name: 'a phrase never crosses punctuation',
		request: 'login, session',
		status: 'unmatched',
		spans: [],
	},
	{
		name: 'a phrase never matches inside a word',
		request: 'tokenizer and jwtish',
		status: 'unmatched',
		spans: [],
	},
	{
		name: 'an id never matches inside a longer hyphenated word',
		request: 'session-auth-v2',
		status: 'unmatched',
		spans: [],
	},
	{
		name: 'a hyphen is not a boundary for labels',
		request: 'login-session',
		status: 'resolved',
		spans: [{ written: 'login-session', outcome: 'resolved', first: 'record:session-auth' }],
	},
	{
		name: 'the longest phrase wins',
		request: 'object bucket token',
		status: 'ambiguous',
		spans: [
			{ written: 'object bucket', outcome: 'resolved', first: 'record:blob-store' },
			{ written: 'token', outcome: 'ambiguous' },
		],
	},
	{
		name: 'an unknown request is unmatched',
		request: 'quantum banana orchestration',
		status: 'unmatched',
		spans: [],
	},
	{
		name: 'a homoglyph does not resolve',
		request: 'jwт',
		status: 'unmatched',
		spans: [],
	},
	{
		name: 'zero-width characters split words',
		request: 'j​wt',
		status: 'unmatched',
		spans: [],
	},
	{
		name: 'compatibility forms normalize',
		request: 'ＪＷＴ',
		status: 'resolved',
		spans: [{ written: 'ＪＷＴ', outcome: 'resolved', first: 'record:access-token' }],
	},
	{
		name: 'prototype keys are plain words',
		request: '__proto__ constructor toString',
		status: 'unmatched',
		spans: [],
	},
];
