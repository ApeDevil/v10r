import { mcp3dCopy } from './mcp-copy.ts';

// The page stays a file: this runs in the build, once per locale, and reads nothing from a request.
export const load = ({ locals }) => ({ mcp3d: mcp3dCopy(locals.locale) });
