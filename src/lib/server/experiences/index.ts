/**
 * Server side of portable experiences (`#lib/experiences/`): what only a server can do for them —
 * colours read from the stylesheet, the surface's off switch, its rate limits. The contracts,
 * addresses and pictures are framework-free and live in `#lib/experiences/`.
 */
export { pictureTokenColor } from './picture-palette.ts';
export {
	anonymousMcpGate,
	createMcpGate,
	createReadGate,
	EXPERIENCES_LIMITS,
	rejectionTally,
	type SurfaceGate,
} from './surface-limits.ts';
export { experiencesSurfaceOn } from './surface-switch.ts';
