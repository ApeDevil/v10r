import { isIP } from 'node:net';
import { isLoopbackAddress } from '#lib/server/http/egress-address.ts';

export interface SimulatorAccessRequest {
	listener: boolean;
	hostname: string;
	peerAddress: string | null;
	headers: Headers;
}

export type SimulatorAccess =
	| { allowed: true }
	| {
			allowed: false;
			reason: 'not_simulator_listener' | 'nonlocal_host' | 'forwarded' | 'nonlocal_peer';
			peerAddress: string | null;
	  };

const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

const PROXY_HEADERS = [
	'forwarded',
	'x-forwarded-for',
	'x-forwarded-host',
	'x-real-ip',
	'cf-connecting-ip',
	'true-client-ip',
	'cdn-loop',
] as const;

function bareAddress(address: string): string {
	const host = address.replace(/^\[|\]$/g, '').toLowerCase();
	return host.startsWith('::ffff:') && isIP(host.slice(7)) === 4 ? host.slice(7) : host;
}

export function decideSimulatorAccess(
	request: SimulatorAccessRequest,
	localPeers: ReadonlySet<string>,
): SimulatorAccess {
	const peerAddress = request.peerAddress;
	if (!request.listener) return { allowed: false, reason: 'not_simulator_listener', peerAddress };
	if (!LOCAL_HOSTNAMES.has(request.hostname.toLowerCase())) {
		return { allowed: false, reason: 'nonlocal_host', peerAddress };
	}
	if (PROXY_HEADERS.some((name) => request.headers.has(name))) {
		return { allowed: false, reason: 'forwarded', peerAddress };
	}
	if (!peerAddress) return { allowed: false, reason: 'nonlocal_peer', peerAddress };
	const peer = bareAddress(peerAddress);
	if (isLoopbackAddress(peer) || localPeers.has(peer)) return { allowed: true };
	return { allowed: false, reason: 'nonlocal_peer', peerAddress };
}

export function defaultGatewaysOf(routeTable: string): string[] {
	const gateways = new Set<string>();
	for (const line of routeTable.split('\n').slice(1)) {
		const [, destination, gateway] = line.trim().split(/\s+/);
		if (destination !== '00000000' || !gateway || !/^[0-9A-Fa-f]{8}$/.test(gateway) || gateway === '00000000') continue;
		const octets = (gateway.match(/../g) ?? []).map((pair) => Number.parseInt(pair, 16)).reverse();
		gateways.add(octets.join('.'));
	}
	return [...gateways];
}

export function simulatorLocalPeers(routeTable: string | null, configured: string | undefined): Set<string> {
	const peers = new Set(routeTable ? defaultGatewaysOf(routeTable) : []);
	for (const entry of (configured ?? '').split(',')) {
		const address = bareAddress(entry.trim());
		if (isIP(address) !== 0) peers.add(address);
	}
	return peers;
}
