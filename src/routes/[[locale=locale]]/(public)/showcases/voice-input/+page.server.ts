import { voiceInputShowcase } from '#lib/server/showcases/voice-input/index.ts';

export const load = ({ locals }) => ({ copy: voiceInputShowcase(locals.locale) });
