/**
 * The words of the hub's Adaptive Spatial Rendering section and its parcel route demonstration,
 * resolved in the build for the locale being written (as `/cost-efficiency`'s `page-copy.ts` does). Only
 * `+page.server.ts` imports this: the section's prose travels in the page's data in one language,
 * instead of in the lazily loaded script in all three. Components import only the type.
 *
 * Messages with a placeholder the browser fills keep it (`{step}`, `{triangles}`, `{drawCalls}`),
 * and the component replaces it.
 */
import type { Locale } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';

type Message = (inputs: Record<string, never>, options: { locale: Locale }) => string;

const SPATIAL = {
	cardTitle: m.showcase_3d_narrative_title,
	cardDescription: m.showcase_3d_card_narrative_desc,
	heading: m.showcase_3d_spatial_heading,
	lede: m.showcase_3d_spatial_lede,
	loading: m.showcase_3d_spatial_loading,
	stepLabel: m.showcase_3d_spatial_step_label,
	stepInbound: m.showcase_3d_spatial_step_inbound,
	stepScanned: m.showcase_3d_spatial_step_scanned,
	stepStored: m.showcase_3d_spatial_step_stored,
	svgHeading: m.showcase_3d_spatial_svg_heading,
	webglHeading: m.showcase_3d_spatial_webgl_heading,
	webglDrawing: (_: unknown, options: { locale: Locale }) =>
		m.showcase_3d_spatial_webgl_drawing({ triangles: '{triangles}', drawCalls: '{drawCalls}' }, options),
	webglUnavailable: m.showcase_3d_spatial_webgl_unavailable,
	webglLost: m.showcase_3d_spatial_webgl_lost,
	stageLabel: (_: unknown, options: { locale: Locale }) =>
		m.showcase_3d_spatial_stage_label({ step: '{step}' }, options),
	note: m.showcase_3d_spatial_note,
} satisfies Record<string, Message>;

export type SpatialCopy = { [Key in keyof typeof SPATIAL]: string };

export const spatialCopy = (locale: Locale): SpatialCopy =>
	Object.fromEntries(
		Object.entries(SPATIAL).map(([key, message]) => [key, (message as Message)({}, { locale })]),
	) as Record<keyof SpatialCopy, string>;
