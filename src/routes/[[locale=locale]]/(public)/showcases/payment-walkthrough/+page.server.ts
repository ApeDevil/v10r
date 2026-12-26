import { paymentWalkthrough } from '#lib/server/showcases/payment-walkthrough/index.ts';

export const load = ({ locals }) => ({
	walkthrough: paymentWalkthrough(locals.locale),
});
