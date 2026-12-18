import { createHash, randomBytes, randomInt } from 'node:crypto';

const SECRET_BYTES = 32;
const SECRET_SHAPE = /^[A-Za-z0-9_-]{43}$/;

export function newSecret(): string {
	return randomBytes(SECRET_BYTES).toString('base64url');
}

export function isSecretShaped(value: unknown): value is string {
	return typeof value === 'string' && SECRET_SHAPE.test(value);
}

export function digestOf(value: string): string {
	return createHash('sha256').update(value).digest('hex');
}

export function newDemoId(prefix: 'xda' | 'xds' | 'xdc' | 'xdt'): string {
	return `${prefix}_${randomBytes(12).toString('hex')}`;
}

export function randomBelow(limit: number): number {
	return randomInt(0, limit);
}
