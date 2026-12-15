export const LOCAL_ACCEPTANCE = 'local-acceptance';

export function provisioningReleasedFor(nodeEnv: string | undefined, provisioning?: string): boolean {
	return nodeEnv !== 'production' || provisioning === LOCAL_ACCEPTANCE;
}
