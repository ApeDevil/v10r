export const PROVIDERS = [
	{ id: 'google', name: 'Google', icon: 'i-lucide-globe' },
	{ id: 'github', name: 'GitHub', icon: 'i-lucide-github' },
] as const;

export type ProviderId = (typeof PROVIDERS)[number]['id'];

export const providerName = (id: string): string => PROVIDERS.find((provider) => provider.id === id)?.name ?? id;
