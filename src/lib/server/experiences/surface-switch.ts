/**
 * The experimental surface's off switch: `EXPERIENCES_SURFACE=off` withdraws the experiences MCP,
 * the state and picture routes, the discovery documents and every page's site tools and hints at
 * once, without touching anything else on the site (the Pattern MCP and MCP 3D are separate).
 * Anything other than `off` (or unset) leaves it on. Read per request, so an operator can flip it
 * in the deployment's environment without a code change.
 */
export function experiencesSurfaceOn(value: string | undefined): boolean {
	return value?.trim().toLowerCase() !== 'off';
}
