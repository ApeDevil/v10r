import { lexiconShowcase } from '#lib/server/showcases/lexicon/index.ts';

export const load = ({ locals }) => ({ title: 'Domain Lexicon - Showcases', lexicon: lexiconShowcase(locals.locale) });
