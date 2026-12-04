import { glyphSpecimens } from '#lib/server/showcases/product-browser/index.ts';
import { HEAT_PUMP_GLYPHS } from '#lib/showcases/3d/product-browser/heat-pump-glyphs.ts';
import { HEAT_PUMP_CLASSES } from '#lib/showcases/3d/product-browser/heat-pump-taxonomy.ts';

// Glyph definitions and classes travel as data, not as code: they are content, a few hundred
// bytes a glyph, and the page's script holds only the kernel that draws whatever arrives.
export const load = () => ({
	glyphs: HEAT_PUMP_GLYPHS,
	classes: HEAT_PUMP_CLASSES,
	specimens: glyphSpecimens(HEAT_PUMP_GLYPHS, HEAT_PUMP_CLASSES),
});
