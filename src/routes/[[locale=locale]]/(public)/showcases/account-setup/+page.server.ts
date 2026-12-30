import { accountSetupShowcase } from '#lib/server/showcases/account-setup/index.ts';

export const load = ({ locals }) => ({ copy: accountSetupShowcase(locals.locale) });
