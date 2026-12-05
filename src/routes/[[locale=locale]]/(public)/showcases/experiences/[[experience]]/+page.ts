import { referenceExperience } from '#lib/experiences/reference-experiences.ts';

export const load = ({ data }) => ({
	...data,
	title:
		data.view === 'lab'
			? 'Portable experiences lab'
			: `${referenceExperience(data.id)?.contract.title ?? 'Experience'} - Portable experiences`,
});
