import { crossingsShowcase } from '#lib/server/showcases/crossings/index.ts';

export const load = ({ locals }) => ({ copy: crossingsShowcase(locals.locale) });
