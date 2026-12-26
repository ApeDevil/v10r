import assurance from './assurance.json' with { type: 'json' };
import type { DoctrineCatalogue } from './catalogue.ts';
import codeGarden from './code-garden.json' with { type: 'json' };
import costEfficiency from './cost-efficiency.json' with { type: 'json' };
import ontologyVocabulary from './ontology-vocabulary.json' with { type: 'json' };
import scalability from './scalability.json' with { type: 'json' };
import scaleModel from './scale-model.json' with { type: 'json' };

/** The scale model's own words: the page's script shows them too, so they are kept apart from the doctrine. */
export const SCALE_MODEL_CATALOGUE: DoctrineCatalogue = scaleModel;

/** What the Atlas files, filters and names its perspectives by. */
export const ONTOLOGY_VOCABULARY: DoctrineCatalogue = ontologyVocabulary;

export const DOCTRINE_CATALOGUES = {
	'/assurance': assurance,
	'/cost-efficiency': costEfficiency,
	'/code-garden': codeGarden,
	'/scalability': { ...scalability, ...scaleModel },
} satisfies Record<string, DoctrineCatalogue>;

export { catalogueTerms, type DoctrineCatalogue } from './catalogue.ts';
export { translateDrawing } from './translate-drawing.ts';
