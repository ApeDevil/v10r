export const ACCEPTANCE_PREVIEW = 'acceptance-preview';

export function provisioningReleasedFor(nodeEnv: string | undefined, provisioning?: string): boolean {
	return nodeEnv !== 'production' || provisioning === ACCEPTANCE_PREVIEW;
}
