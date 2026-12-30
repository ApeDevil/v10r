import * as m from '#lib/paraglide/messages.js';
import { realAddress } from '#lib/server/db/user/placeholder-address.ts';

/** The address as a page may show it: an account without one says so instead of showing its placeholder. */
export function shownAddress(address: string): string {
	return realAddress(address) ?? m.account_no_address();
}

export function withShownAddress<Row extends { [key in Key]: string | null }, Key extends string>(
	rows: readonly Row[],
	key: Key,
): Row[] {
	return rows.map((row) => {
		const address = row[key];
		return address === null ? row : { ...row, [key]: shownAddress(address) };
	});
}

/** What a sentence such as "signed in as …" calls this person. */
export function shownIdentity(user: { name: string; email: string }): string {
	return realAddress(user.email) ?? (user.name || m.account_no_address());
}
