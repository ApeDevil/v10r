import { supplyFindings } from '#lib/server/showcases/supply/index.ts';

export const load = ({ locals }) => ({
	findings: supplyFindings(locals.locale),
});
