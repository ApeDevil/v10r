import { paymentWalkthrough } from '#lib/server/showcases/payment-walkthrough/index.ts';

export const load = ({ locals }) => ({
	title: 'Payment Walkthrough - Showcases',
	walkthrough: paymentWalkthrough(locals.locale),
});
