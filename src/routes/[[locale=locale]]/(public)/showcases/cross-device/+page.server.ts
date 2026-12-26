import { crossDeviceCopy } from '#lib/server/showcases/cross-device/index.ts';

export const load = ({ locals }) => ({
	copy: crossDeviceCopy(locals.locale),
});
