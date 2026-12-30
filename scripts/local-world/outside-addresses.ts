import { BlockList, isIP } from 'node:net';

const loopback = new BlockList();
loopback.addSubnet('127.0.0.0', 8);
loopback.addAddress('::1', 'ipv6');

const ADDRESS = /[a-z][a-z0-9+.-]*:\/\/[^\s"',]+/gi;
const NAMES_AN_ADDRESS = /_(URL|URI|HOST|ENDPOINT|ORIGIN|ORIGINS)$/;

export function isLoopback(host: string): boolean {
	const name = host
		.toLowerCase()
		.replace(/^\[(.*)\]$/, '$1')
		.replace(/^::ffff:(?=\d+\.)/, '');
	const family = isIP(name);
	if (family === 0) return name === 'localhost';
	return loopback.check(name, family === 6 ? 'ipv6' : 'ipv4');
}

function hostOf(address: string): string {
	try {
		return new URL(address).hostname;
	} catch {
		return address;
	}
}

export function outsideAddresses(variables: Readonly<Record<string, string | undefined>>): string[] {
	return Object.entries(variables)
		.filter(([name, value]) => {
			if (!value?.trim()) return false;
			const written = value.match(ADDRESS) ?? [];
			const bare = NAMES_AN_ADDRESS.test(name) && written.length === 0 ? value.split(/[\s,]+/) : [];
			return [...written, ...bare.map((host) => `tcp://${host}`)].some((address) => !isLoopback(hostOf(address)));
		})
		.map(([name]) => name);
}
