import { readAloudShowcase } from '#lib/server/showcases/read-aloud/index.ts';

export const load = ({ locals }) => ({ title: 'Read Aloud - Showcases', readAloud: readAloudShowcase(locals.locale) });
