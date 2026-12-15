import { describe, expect, it } from 'vitest';
import { decideSimulatorAccess, defaultGatewaysOf, simulatorLocalPeers } from './simulator-access';

const ROUTE_TABLE = `Iface	Destination	Gateway 	Flags	RefCnt	Use	Metric	Mask		MTU	Window	IRTT
eth0	00000000	0158580A	0003	0	0	0	00000000	0	0	0
eth0	0058580A	00000000	0001	0	0	0	00FFFFFF	0	0	0
`;

const request = (hostname: string, peerAddress: string | null, headers: Record<string, string> = {}) => ({
	listener: true,
	hostname,
	peerAddress,
	headers: new Headers(headers),
});

describe('decideSimulatorAccess', () => {
	const peers = simulatorLocalPeers(ROUTE_TABLE, undefined);

	it('refuses a request that did not arrive on the simulator listener, however local it looks', () => {
		expect(decideSimulatorAccess({ ...request('localhost', '127.0.0.1'), listener: false }, peers)).toMatchObject({
			allowed: false,
			reason: 'not_simulator_listener',
		});
	});

	it.each([
		['localhost', '127.0.0.1'],
		['127.0.0.1', '::ffff:127.0.0.1'],
		['[::1]', '::1'],
		['localhost', '10.88.88.1'],
	])('admits host %s from peer %s', (hostname, peer) => {
		expect(decideSimulatorAccess(request(hostname, peer), peers)).toEqual({ allowed: true });
	});

	it.each([
		['192.168.1.20', '192.168.1.30'],
		['abc.trycloudflare.com', '127.0.0.1'],
		['maki.local', '127.0.0.1'],
		['localhost.attacker.example', '127.0.0.1'],
	])('refuses host %s even from peer %s', (hostname, peer) => {
		expect(decideSimulatorAccess(request(hostname, peer), peers)).toMatchObject({
			allowed: false,
			reason: 'nonlocal_host',
		});
	});

	it.each([
		'192.168.1.30',
		'10.88.0.7',
		'::ffff:192.168.1.30',
		'2001:db8::1',
	])('refuses a spoofed localhost Host from nonlocal peer %s', (peer) => {
		expect(decideSimulatorAccess(request('localhost', peer), peers)).toMatchObject({
			allowed: false,
			reason: 'nonlocal_peer',
			peerAddress: peer,
		});
	});

	it('refuses an unknown peer', () => {
		expect(decideSimulatorAccess(request('localhost', null), peers)).toMatchObject({ reason: 'nonlocal_peer' });
	});

	it.each([
		'x-forwarded-for',
		'forwarded',
		'cf-connecting-ip',
		'x-real-ip',
	])('refuses a request relayed by a proxy (%s), even from loopback', (header) => {
		const relayed = request('localhost', '127.0.0.1', { [header]: '203.0.113.9' });
		expect(decideSimulatorAccess(relayed, peers)).toMatchObject({ allowed: false, reason: 'forwarded' });
	});
});

describe('simulatorLocalPeers', () => {
	it('reads the default gateway of the network namespace', () => {
		expect(defaultGatewaysOf(ROUTE_TABLE)).toEqual(['10.88.88.1']);
	});

	it('adds configured peers and ignores anything that is not an address', () => {
		expect([...simulatorLocalPeers(null, ' 10.0.2.100, nonsense, ::ffff:10.0.2.2 ')]).toEqual([
			'10.0.2.100',
			'10.0.2.2',
		]);
	});

	it('is empty without a route table or configuration', () => {
		expect(simulatorLocalPeers(null, undefined).size).toBe(0);
	});
});
