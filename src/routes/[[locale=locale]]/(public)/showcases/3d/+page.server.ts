import { spatialCopy } from './spatial-copy.ts';

// The hub stays a file: this runs in the build, once per locale, and reads nothing from a request.
export const load = ({ locals }) => ({ spatial: spatialCopy(locals.locale) });
