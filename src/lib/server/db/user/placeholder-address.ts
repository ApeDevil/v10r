/** RFC 2606 reserves `.invalid`: no mail server can ever exist under it. */
export const PLACEHOLDER_ADDRESS_DOMAIN = 'no-address.invalid';

/**
 * Fills the account's mandatory address when the sign-in provider gives none. Random, so that no
 * provider answer and no person can ever name the same one and be taken for this account.
 */
export function newPlaceholderAddress(): string {
	return `${crypto.randomUUID()}@${PLACEHOLDER_ADDRESS_DOMAIN}`;
}

export function isPlaceholderAddress(address: string): boolean {
	return address.trim().toLowerCase().endsWith(`@${PLACEHOLDER_ADDRESS_DOMAIN}`);
}

export function realAddress(address: string): string | null {
	return isPlaceholderAddress(address) ? null : address;
}
