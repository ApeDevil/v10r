import { randomBytes, timingSafeEqual } from 'node:crypto';

export const SIMULATOR_LISTENER_HEADER = 'x-payments-simulator-listener';

const SECRET_SLOT = Symbol.for('v10r.paymentsSimulatorListenerSecret');
const DEFAULT_LISTEN = { host: '127.0.0.1', port: 5174 };

type SecretHolder = { [SECRET_SLOT]?: string };

export interface SimulatorListenAddress {
	host: string;
	port: number;
}

export function simulatorListenerSecret(): string {
	const holder = globalThis as SecretHolder;
	holder[SECRET_SLOT] ??= randomBytes(32).toString('base64url');
	return holder[SECRET_SLOT];
}

export function arrivedOnSimulatorListener(headers: Headers): boolean {
	const secret = (globalThis as SecretHolder)[SECRET_SLOT];
	const stamp = headers.get(SIMULATOR_LISTENER_HEADER);
	if (!secret || !stamp) return false;
	const expected = Buffer.from(secret);
	const given = Buffer.from(stamp);
	return expected.length === given.length && timingSafeEqual(expected, given);
}

export function simulatorListenAddress(configured: string | undefined): SimulatorListenAddress {
	const value = configured?.trim();
	if (!value) return DEFAULT_LISTEN;
	const separator = value.lastIndexOf(':');
	const host = value.slice(0, separator).replace(/^\[|\]$/g, '');
	const port = Number(value.slice(separator + 1));
	if (separator <= 0 || !host || !Number.isInteger(port) || port < 1 || port > 65_535) return DEFAULT_LISTEN;
	return { host, port };
}
