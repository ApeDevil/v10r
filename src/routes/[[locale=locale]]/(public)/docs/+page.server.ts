import * as m from '#lib/paraglide/messages.js';

/** The map's questions are resolved here so the page's script does not carry them in every language. */
export const load = ({ locals }) => {
	const options = { locale: locals.locale };
	return {
		title: 'Docs',
		questions: {
			'pattern-library': m.docs_map_pattern_library({}, options),
			foundation: m.docs_map_foundation({}, options),
			stack: m.docs_map_stack({}, options),
			blueprint: m.docs_map_blueprint({}, options),
		} as Record<string, string>,
	};
};
