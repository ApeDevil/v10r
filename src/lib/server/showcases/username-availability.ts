const TAKEN_USERNAMES = new Set(['admin', 'test', 'user', 'root', 'moderator', 'system']);

export function isUsernameAvailable(username: string): boolean {
	return username.length >= 3 && !TAKEN_USERNAMES.has(username.toLowerCase());
}
