import { lexiconShowcase } from '#lib/server/showcases/lexicon/index.ts';

export const load = ({ locals }) => ({ lexicon: lexiconShowcase(locals.locale) });
