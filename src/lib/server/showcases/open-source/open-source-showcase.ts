import type { Locale } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';

export type ProjectPart = 'hardware' | 'firmware' | 'software';
type Words = (inputs: Record<string, never>, options: { locale: Locale }) => string;

interface PartLicence {
	part: ProjectPart;
	name: Words;
	example: Words;
	licence: string;
	officialText: string;
	why: Words;
	may: Words[];
	must: Words[];
	note: Words;
}

const PART_LICENCES: PartLicence[] = [
	{
		part: 'hardware',
		name: m.showcase_open_source_hardware,
		example: m.showcase_open_source_hardware_example,
		licence: 'CERN-OHL-S-2.0',
		officialText: 'https://spdx.org/licenses/CERN-OHL-S-2.0.html',
		why: m.showcase_open_source_hardware_why,
		may: [
			m.showcase_open_source_hardware_may_build,
			m.showcase_open_source_may_change,
			m.showcase_open_source_hardware_may_sell,
		],
		must: [
			m.showcase_open_source_must_notices,
			m.showcase_open_source_hardware_must_source,
			m.showcase_open_source_must_same_licence,
		],
		note: m.showcase_open_source_hardware_note,
	},
	{
		part: 'firmware',
		name: m.showcase_open_source_firmware,
		example: m.showcase_open_source_firmware_example,
		licence: 'GPL-3.0-or-later',
		officialText: 'https://www.gnu.org/licenses/gpl-3.0.html',
		why: m.showcase_open_source_firmware_why,
		may: [
			m.showcase_open_source_firmware_may_flash,
			m.showcase_open_source_may_change,
			m.showcase_open_source_firmware_may_sell,
		],
		must: [
			m.showcase_open_source_must_notices,
			m.showcase_open_source_firmware_must_source,
			m.showcase_open_source_must_same_licence,
		],
		note: m.showcase_open_source_firmware_note,
	},
	{
		part: 'software',
		name: m.showcase_open_source_software,
		example: m.showcase_open_source_software_example,
		licence: 'GPL-3.0-or-later',
		officialText: 'https://www.gnu.org/licenses/gpl-3.0.html',
		why: m.showcase_open_source_software_why,
		may: [
			m.showcase_open_source_software_may_run,
			m.showcase_open_source_may_change,
			m.showcase_open_source_software_may_sell,
		],
		must: [
			m.showcase_open_source_must_notices,
			m.showcase_open_source_software_must_source,
			m.showcase_open_source_must_same_licence,
		],
		note: m.showcase_open_source_software_note,
	},
];

export function openSourceShowcase(locale: Locale) {
	const say = (words: Words) => words({}, { locale });
	return {
		lede: say(m.showcase_open_source_lede),
		pick: say(m.showcase_open_source_pick),
		whyLabel: say(m.showcase_open_source_why),
		mayLabel: say(m.showcase_open_source_may),
		mustLabel: say(m.showcase_open_source_must),
		officialTextLabel: say(m.showcase_open_source_official_text),
		notLegalAdvice: say(m.showcase_open_source_not_legal_advice),
		parts: PART_LICENCES.map(({ part, licence, officialText, name, example, why, may, must, note }) => ({
			part,
			licence,
			officialText,
			name: say(name),
			example: say(example),
			why: say(why),
			may: may.map(say),
			must: must.map(say),
			note: say(note),
		})),
		rulesHeading: say(m.showcase_open_source_rules_heading),
		rules: [
			{
				id: 'history',
				name: say(m.showcase_open_source_rule_history),
				text: say(m.showcase_open_source_rule_history_text),
			},
			{
				id: 'licence',
				name: say(m.showcase_open_source_rule_licence),
				text: say(m.showcase_open_source_rule_licence_text),
			},
			{
				id: 'person',
				name: say(m.showcase_open_source_rule_person),
				text: say(m.showcase_open_source_rule_person_text),
			},
			{
				id: 'strangers',
				name: say(m.showcase_open_source_rule_strangers),
				text: say(m.showcase_open_source_rule_strangers_text),
			},
		] as const,
		status: say(m.showcase_open_source_status),
	};
}
