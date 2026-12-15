import { crossDeviceCopy } from '#lib/server/showcases/cross-device/index.ts';

export const load = ({ locals }) => ({
	title: 'Cross-device sign-in - Showcases',
	copy: crossDeviceCopy(locals.locale),
});
