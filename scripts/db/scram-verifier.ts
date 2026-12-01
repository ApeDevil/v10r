/**
 * scram-verifier — turn a password from the environment into a PostgreSQL SCRAM-SHA-256
 * verifier, so `CREATE/ALTER ROLE … PASSWORD '<verifier>'` never carries the plaintext (not in
 * the statement, the server log or a shell history). Prints the verifier only; capture it:
 *
 *   export V10R_RUNTIME_PASSWORD_VERIFIER=$(V10R_RUNTIME_PASSWORD=… bun run scripts/db/scram-verifier.ts)
 *
 * RFC 5802 / 7677, as PostgreSQL stores it: SCRAM-SHA-256$<iterations>:<salt>$<StoredKey>:<ServerKey>.
 * ASCII passwords only (no SASLprep): the generated passwords these scripts use are hex.
 */
import { createHash, createHmac, pbkdf2Sync, randomBytes } from 'node:crypto';

export function scramVerifier(password: string, salt = randomBytes(16), iterations = 4096): string {
	if (!/^[\x21-\x7e]+$/.test(password)) throw new Error('ASCII passwords only');
	const salted = pbkdf2Sync(password, salt, iterations, 32, 'sha256');
	const clientKey = createHmac('sha256', salted).update('Client Key').digest();
	const storedKey = createHash('sha256').update(clientKey).digest();
	const serverKey = createHmac('sha256', salted).update('Server Key').digest();
	return `SCRAM-SHA-256$${iterations}:${salt.toString('base64')}$${storedKey.toString('base64')}:${serverKey.toString('base64')}`;
}

if (import.meta.main) {
	const password = process.env.V10R_RUNTIME_PASSWORD;
	if (!password) {
		console.error('[scram-verifier] set V10R_RUNTIME_PASSWORD');
		process.exit(2);
	}
	console.log(scramVerifier(password));
}
