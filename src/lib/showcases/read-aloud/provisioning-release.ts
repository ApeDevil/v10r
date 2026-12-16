export type ProvisioningStage = 'tester' | 'public';

export const TESTER_COOKIE = 'v10r_voice_tester';

export function provisioningStageFor(nodeEnv: string | undefined): ProvisioningStage {
	return nodeEnv === 'production' ? 'tester' : 'public';
}

export function provisioningOpen(stage: ProvisioningStage, cookieHeader: string): boolean {
	if (stage === 'public') return true;
	return cookieHeader
		.split(';')
		.map((pair) => pair.trim())
		.some((pair) => pair.startsWith(`${TESTER_COOKIE}=`) && pair.length > TESTER_COOKIE.length + 1);
}
