import { tribeShowcase } from '#lib/server/showcases/tribe/index.ts';

export const load = ({ locals }) => ({ copy: tribeShowcase(locals.locale) });
