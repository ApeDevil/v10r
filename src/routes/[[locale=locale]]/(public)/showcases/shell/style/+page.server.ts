import * as m from '#lib/paraglide/messages.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	const options = { locale: locals.locale };
	return {
		title: 'Style - Shell - Showcases',
		copy: {
			btn_dark: m.showcase_shell_style_btn_dark({}, options),
			btn_light: m.showcase_shell_style_btn_light({}, options),
			btn_roll: m.showcase_shell_style_btn_roll({}, options),
			btn_rolling: m.showcase_shell_style_btn_rolling({}, options),
			btn_shuffle: m.showcase_shell_style_btn_shuffle({}, options),
			btn_system: m.showcase_shell_style_btn_system({}, options),
			delete_palette_confirm: m.showcase_shell_style_delete_palette_confirm({}, options),
			section_cascade: m.showcase_shell_style_section_cascade({}, options),
			section_picker: m.showcase_shell_style_section_picker({}, options),
			section_randomizer: m.showcase_shell_style_section_randomizer({}, options),
			section_theme: m.showcase_shell_style_section_theme({}, options),
		},
	};
};
