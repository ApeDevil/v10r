import type { LabelFn } from '#lib/nav/types.ts';
import * as m from '#lib/paraglide/messages.js';
import type { StudioAreaId, StudioModeSlug } from './catalog.ts';

export const studioAreaDescriptions: Record<StudioAreaId, LabelFn> = {
	architecture: m.studio_architecture_description,
};

export const studioModeDescriptions: Record<StudioModeSlug, LabelFn> = {
	explore: m.studio_mode_explore_description,
	design: m.studio_mode_design_description,
	engineer: m.studio_mode_engineer_description,
};
