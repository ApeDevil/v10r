import { digestOf } from './demo-secret.ts';

function expandIpv6(address: string): string[] | null {
	const [head, tail, ...rest] = address.split('::');
	if (rest.length > 0) return null;
	const left = head ? head.split(':') : [];
	const right = tail ? tail.split(':') : [];
	const missing = tail === undefined ? 0 : 8 - left.length - right.length;
	if (missing < 0) return null;
	const groups = [...left, ...Array<string>(missing).fill('0'), ...right];
	if (groups.length !== 8 || !groups.every((group) => /^[0-9a-f]{1,4}$/i.test(group))) return null;
	return groups.map((group) => group.toLowerCase().replace(/^0+(?=.)/, ''));
}

export function networkPrefix(address: string | null | undefined): string {
	if (!address) return 'unknown';
	const mapped = address.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
	const candidate = mapped ? mapped[1] : address;
	const v4 = candidate.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.\d{1,3}$/);
	if (v4) return `v4:${v4[1]}.${v4[2]}.${v4[3]}`;
	const v6 = expandIpv6(candidate);
	return v6 ? `v6:${v6.slice(0, 3).join(':')}` : 'unknown';
}

export function networkDigest(address: string | null | undefined, handleDigest: string): string {
	return digestOf(`${networkPrefix(address)}|${handleDigest}`);
}
