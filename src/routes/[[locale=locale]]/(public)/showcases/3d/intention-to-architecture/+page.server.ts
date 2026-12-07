import { narrativeProps } from './narrative-props.ts';

// The showcase stays a file: this runs in the build, once per locale, and reads nothing from a request.
export const load = ({ locals }) => ({ narrative: narrativeProps(locals.locale) });
