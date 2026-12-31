export const SIGN_IN_PROVIDERS = [
	{ id: 'google', name: 'Google', icon: 'i-lucide-globe' },
	{ id: 'github', name: 'GitHub', icon: 'i-lucide-github' },
	{ id: 'discord', name: 'Discord', icon: 'i-lucide-message-circle' },
	{ id: 'telegram', name: 'Telegram', icon: 'i-lucide-send' },
] as const;

export type SignInProviderId = (typeof SIGN_IN_PROVIDERS)[number]['id'];

export const signInProviderName = (id: string): string =>
	SIGN_IN_PROVIDERS.find((provider) => provider.id === id)?.name ?? id;
