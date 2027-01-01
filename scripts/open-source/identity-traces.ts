import type { FindingKind, GoingPublicFinding } from './going-public-finding.ts';

const HOME_PATH = /(?:\/(?:home|Users)\/|[A-Za-z]:(?:\\{1,2}|\/)Users(?:\\{1,2}|\/))(?<user>[\p{L}\p{N}_.-]+)/gu;
const SHARED_ACCOUNTS = new Set([
	'example',
	'me',
	'name',
	'node',
	'public',
	'runner',
	'shared',
	'user',
	'username',
	'you',
]);

const EMAIL_ADDRESS =
	/(?<![\p{L}\p{N}._%+-])(?<!:\/\/[^\s/@]{0,200})(?<local>[\p{L}\p{N}._%+-]{1,64})@(?<domain>(?:[\p{L}\p{N}-]+\.)+\p{L}{2,})/gu;
const RESERVED_DOMAIN = /(?:^|\.)(?:example(?:\.(?:com|net|org))?|test|invalid|localhost|local)$/i;
const UNATTENDED_MAILBOX = /^(?:git|no-?reply|donotreply)$/i;
const PRIVACY_DOMAIN = 'users.noreply.github.com';
const IMAGE_DENSITY = /^\d+x\./;

const OCTET_PAIRS =
	/(?<![0-9A-Fa-f:-])[0-9A-Fa-f]{2}(?<separator>[:-])(?:[0-9A-Fa-f]{2}\k<separator>){4}[0-9A-Fa-f]{2}(?![0-9A-Fa-f:-])/g;
const OCTET_ARRAY = /[{[(]\s*0x[0-9A-F]{2}(?:\s*,\s*0x[0-9A-F]{2}){5}\s*[}\])]/gi;
const ADDRESS_NAME = /mac|addr|peer|ble|bluetooth|bssid/i;
const DOCUMENTATION_ADDRESS = /^(?:0{12}|f{12}|00005e0053[0-9a-f]{2})$/i;

const isOwnHome = (user: string) => !SHARED_ACCOUNTS.has(user.toLowerCase()) && !/^\.+$/.test(user);

function isPersonalAddress(local: string, domain: string): boolean {
	return !(
		RESERVED_DOMAIN.test(domain) ||
		UNATTENDED_MAILBOX.test(local) ||
		domain.toLowerCase() === PRIVACY_DOMAIN ||
		IMAGE_DENSITY.test(domain)
	);
}

const isDeviceAddress = (address: string) =>
	!DOCUMENTATION_ADDRESS.test(address.replace(/0x/gi, '').replace(/[^0-9a-f]/gi, ''));

function homePathCount(content: string): number {
	return [...content.matchAll(HOME_PATH)].filter(({ groups }) => isOwnHome(groups?.user ?? '')).length;
}

function emailAddressCount(content: string): number {
	return [...content.matchAll(EMAIL_ADDRESS)].filter(({ groups }) =>
		isPersonalAddress(groups?.local ?? '', groups?.domain ?? ''),
	).length;
}

function deviceAddressCount(content: string): number {
	const arrays = ADDRESS_NAME.test(content) ? [...content.matchAll(OCTET_ARRAY)] : [];
	return [...content.matchAll(OCTET_PAIRS), ...arrays].filter(([address]) => isDeviceAddress(address)).length;
}

const LINE_TRACES: { kind: FindingKind; rule: string; count: (content: string) => number }[] = [
	{ kind: 'home-path', rule: 'home-directory', count: homePathCount },
	{ kind: 'email-address', rule: 'personal-mailbox', count: emailAddressCount },
	{ kind: 'device-address', rule: 'hardware-address', count: deviceAddressCount },
];

export function findIdentityTraces(path: string, text: string): GoingPublicFinding[] {
	return text
		.split('\n')
		.flatMap((content, index) =>
			LINE_TRACES.flatMap(({ kind, rule, count }) =>
				Array.from({ length: count(content) }, () => ({ kind, path, line: index + 1, rule })),
			),
		);
}

export function findTracesInBinary(path: string, text: string): GoingPublicFinding[] {
	return homePathCount(text) > 0 ? [{ kind: 'home-path', path, line: null, rule: 'inside-binary' }] : [];
}
