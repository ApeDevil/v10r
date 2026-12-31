import { newPlaceholderAddress } from '../db/user/placeholder-address';

interface DiscordProfile {
	email?: string | null;
	verified?: boolean;
}

/**
 * An address that Discord has not verified may belong to somebody else, so it is dropped like a
 * missing one. The picture is dropped too: nothing here shows it, and it would stay on Discord's servers.
 */
export function discordPersonOf(profile: DiscordProfile): {
	email: string;
	emailVerified: boolean;
	image: undefined;
} {
	const email = profile.verified === true && profile.email ? profile.email : null;
	return { email: email ?? newPlaceholderAddress(), emailVerified: email !== null, image: undefined };
}
