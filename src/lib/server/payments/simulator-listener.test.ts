import { describe, expect, it } from 'vitest';
import {
	arrivedOnSimulatorListener,
	SIMULATOR_LISTENER_HEADER,
	simulatorListenAddress,
	simulatorListenerSecret,
} from './simulator-listener';

describe('simulatorListenAddress', () => {
	it.each([
		[undefined, { host: '127.0.0.1', port: 5174 }],
		['', { host: '127.0.0.1', port: 5174 }],
		['0.0.0.0:5174', { host: '0.0.0.0', port: 5174 }],
		['[::1]:6000', { host: '::1', port: 6000 }],
		['5174', { host: '127.0.0.1', port: 5174 }],
		['localhost:0', { host: '127.0.0.1', port: 5174 }],
		['localhost:http', { host: '127.0.0.1', port: 5174 }],
	])('reads %s as %o', (configured, expected) => {
		expect(simulatorListenAddress(configured)).toEqual(expected);
	});
});

describe('arrivedOnSimulatorListener', () => {
	it('accepts only the stamp this process issued', () => {
		const secret = simulatorListenerSecret();
		expect(simulatorListenerSecret()).toBe(secret);
		expect(arrivedOnSimulatorListener(new Headers({ [SIMULATOR_LISTENER_HEADER]: secret }))).toBe(true);
		expect(arrivedOnSimulatorListener(new Headers({ [SIMULATOR_LISTENER_HEADER]: `${secret}x` }))).toBe(false);
		expect(arrivedOnSimulatorListener(new Headers({ [SIMULATOR_LISTENER_HEADER]: 'a'.repeat(secret.length) }))).toBe(
			false,
		);
		expect(arrivedOnSimulatorListener(new Headers())).toBe(false);
	});
});
