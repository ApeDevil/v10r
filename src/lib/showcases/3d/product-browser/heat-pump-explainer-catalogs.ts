/**
 * The heat pump explainers' words in other languages, one catalog per language
 * (`#lib/explainers/explainer-translation.ts`). The explainers themselves are stated once, in
 * English, in `heat-pump-explainers.ts`; a language that has no catalog, or a text a catalog
 * lacks, is shown in English. The translations were drafted for review by a native speaker.
 */
import type { ExplainerCatalog } from '#lib/explainers/explainer-translation.ts';
import de from './heat-pump-explainers.de.json';
import ru from './heat-pump-explainers.ru.json';

/** By locale; English is the source and has none. */
export const HEAT_PUMP_EXPLAINER_CATALOGS: Readonly<Record<string, ExplainerCatalog>> = { de, ru };
