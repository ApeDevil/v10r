import * as m from '#lib/paraglide/messages.js';
import { retentionDays } from '#lib/server/retention/index.ts';
import type { PageServerLoad } from './$types';

const principles = [
	{
		title: 'Data minimization',
		body: 'We collect the smallest amount of data that lets the site work. No raw IPs, no third-party trackers, no fingerprinting.',
		icon: 'i-lucide-minimize-2',
		article: 'Art. 5(1)(c)',
	},
	{
		title: 'Purpose limitation',
		body: 'Each field has one stated purpose — operate the site, prevent abuse, or respond to your feedback. Nothing is repurposed silently.',
		icon: 'i-lucide-target',
		article: 'Art. 5(1)(b)',
	},
	{
		title: 'Storage limitation',
		body: 'Telemetry deletes itself on a daily cron. Consent records keep the legally-required proof window. Feedback you sent stays until you ask us to remove it.',
		icon: 'i-lucide-timer',
		article: 'Art. 5(1)(e)',
	},
	{
		title: 'Transparency',
		body: 'This page is the accountability surface. Every category we collect is documented with its lawful basis, in plain language, before you have to ask.',
		icon: 'i-lucide-eye',
		article: 'Art. 5(1)(a)',
	},
];

export const load: PageServerLoad = async () => {
	const retention = { events: retentionDays('analytics-events'), consent: retentionDays('consent-events') };
	const subPages = [
		{
			href: '/showcases/privacy/data',
			icon: 'i-lucide-database',
			title: 'What we collect',
			body: 'Every field on every category, with the lawful basis spelled out.',
		},
		{
			href: '/showcases/privacy/retention',
			icon: 'i-lucide-timer',
			title: 'How long we keep it',
			body: `Every window we enforce, straight from the schedule — events ${retention.events}d, consent ${retention.consent}d.`,
		},
		{
			href: '/showcases/privacy/rights',
			icon: 'i-lucide-scale',
			title: 'Your rights',
			body: 'Access, erasure, objection — and how to exercise them.',
		},
		{
			href: '/showcases/privacy/cookies',
			icon: 'i-lucide-cookie',
			title: 'Cookies',
			body: 'The full inventory: name, category, duration, purpose.',
		},
	];
	return {
		title: 'Privacy & Your Data',
		templateLabel: m.showcase_privacy_template_label(),
		principles,
		subPages,
	};
};
