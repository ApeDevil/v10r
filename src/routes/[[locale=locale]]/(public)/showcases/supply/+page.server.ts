import { supplyFindings } from '#lib/server/showcases/supply/index.ts';

export const load = ({ locals }) => ({
	title: 'Adaptive Feature Supply - Showcases',
	findings: supplyFindings(locals.locale),
});
