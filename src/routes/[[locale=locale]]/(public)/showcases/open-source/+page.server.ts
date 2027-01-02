import { openSourceShowcase } from '#lib/server/showcases/open-source/index.ts';

export const load = ({ locals }) => ({ copy: openSourceShowcase(locals.locale) });
