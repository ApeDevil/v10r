/**
 * The one constant-time comparison of a presented secret against a configured one.
 *
 * Both sides are reduced to a SHA-256 digest first, so `timingSafeEqual` always compares two
 * equal-length buffers: there is no early length return to leak whether a guess has the right
 * size, and no throw on a length mismatch. The digests never leave this function.
 */
import { createHash, timingSafeEqual } from 'node:crypto';

export function secretsEqual(presented: string, configured: string): boolean {
	const a = createHash('sha256').update(presented, 'utf8').digest();
	const b = createHash('sha256').update(configured, 'utf8').digest();
	return timingSafeEqual(a, b);
}
