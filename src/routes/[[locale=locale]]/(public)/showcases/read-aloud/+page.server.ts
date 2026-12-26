import { readAloudShowcase } from '#lib/server/showcases/read-aloud/index.ts';

export const load = ({ locals }) => ({ readAloud: readAloudShowcase(locals.locale) });
