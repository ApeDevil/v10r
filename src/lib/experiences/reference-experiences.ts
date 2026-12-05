/**
 * The reference experiences of the portable-experience architecture, E1 to E6: each the smallest
 * meaningful case of one capability, together a progression from a picture to a navigable 3D
 * product hierarchy. Every one is an `ExperienceContract`; five are parameter experiences
 * (`parameter-experience.ts`), the product browser is written by hand — which is the evidence
 * that the contract carries both kinds without either bending it.
 *
 * `rendering` says what draws it, `picture` whether a standalone image exists, `view` which MCP
 * Apps View shows it in a host.
 */
import type { AnyExperienceContract } from './experience-address.ts';
import { GLYPH_TURNTABLE_EXPERIENCE } from './glyph-turntable-experience.ts';
import { HEAT_FLOW_CALCULATOR_EXPERIENCE } from './heat-flow-calculator-experience.ts';
import { LIT_CUBE_EXPERIENCE } from './lit-cube-experience.ts';
import { PIPE_SPECIFICATION_EXPERIENCE } from './pipe-specification-experience.ts';
import { PRODUCT_BROWSER_EXPERIENCE } from './product-browser-experience.ts';
import { STATIC_IMAGE_EXPERIENCE } from './static-image-experience.ts';

export type ExperienceRendering = 'image' | 'form' | 'calculator' | 'svg' | 'webgl' | 'glyph-browser';

export interface ReferenceExperience {
	code: 'E1' | 'E2' | 'E3' | 'E4' | 'E5' | 'E6';
	contract: AnyExperienceContract;
	rendering: ExperienceRendering;
	/** The capability it is the smallest demonstration of. */
	demonstrates: string;
	picture: boolean;
	view: 'experience' | 'product-browser';
}

export const REFERENCE_EXPERIENCES: readonly ReferenceExperience[] = [
	{
		code: 'E1',
		contract: STATIC_IMAGE_EXPERIENCE,
		rendering: 'image',
		demonstrates: 'A fixed picture with a text alternative: discovery and description without interaction.',
		picture: true,
		view: 'experience',
	},
	{
		code: 'E2',
		contract: PIPE_SPECIFICATION_EXPERIENCE,
		rendering: 'form',
		demonstrates: 'Structured input, validation per field and across fields, a submit step and a deterministic result.',
		picture: false,
		view: 'experience',
	},
	{
		code: 'E3',
		contract: HEAT_FLOW_CALCULATOR_EXPERIENCE,
		rendering: 'calculator',
		demonstrates: 'Local deterministic computation driven by parameters, by a person or an agent.',
		picture: false,
		view: 'experience',
	},
	{
		code: 'E4',
		contract: GLYPH_TURNTABLE_EXPERIENCE,
		rendering: 'svg',
		demonstrates: 'A procedural SVG picture changed by parameters, drawn identically everywhere.',
		picture: true,
		view: 'experience',
	},
	{
		code: 'E5',
		contract: LIT_CUBE_EXPERIENCE,
		rendering: 'webgl',
		demonstrates: 'A WebGL picture with capability detection and an identical SVG fallback.',
		picture: true,
		view: 'experience',
	},
	{
		code: 'E6',
		contract: PRODUCT_BROWSER_EXPERIENCE,
		rendering: 'glyph-browser',
		demonstrates:
			'A navigable hierarchy with animated transitions: the complex reference (Functional Glyph Visual Standard v1.0).',
		picture: true,
		view: 'product-browser',
	},
];

export const EXPERIENCE_CONTRACTS: readonly AnyExperienceContract[] = REFERENCE_EXPERIENCES.map(
	(entry) => entry.contract,
);

export const referenceExperience = (id: string): ReferenceExperience | undefined =>
	REFERENCE_EXPERIENCES.find((entry) => entry.contract.id === id);
