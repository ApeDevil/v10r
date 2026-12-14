export function provisioningReleasedFor(nodeEnv: string | undefined): boolean {
	return nodeEnv !== 'production';
}
